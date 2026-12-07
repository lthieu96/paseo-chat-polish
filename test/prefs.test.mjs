import assert from "node:assert/strict";
import { test } from "node:test";
import { bindPrefsSaving, changes, currentPrefs, currentSaveState, savePrefs, setPrefs } from "../client/prefs.ts";
import { prefsSchema } from "../shared/timeline.ts";

// A settings store with a revision, like Paseo's: writes on an old revision conflict. `script` overrides the next writes.
function server(values) {
  const store = { values: prefsSchema.parse(values), revision: 0, writes: [], script: [] };
  const unbind = bindPrefsSaving(async (contract, input) => {
    if (contract.name.endsWith("read")) return { status: "ready", revision: `r${store.revision}`, values: store.values };
    store.writes.push(input.values);
    const scripted = store.script.shift();
    if (scripted) return scripted();
    if (input.revision !== `r${store.revision}`) return { status: "conflict", error: "stale" };
    store.values = input.values;
    return { status: "saved", revision: `r${++store.revision}`, values: input.values };
  });
  return { store, unbind };
}

test("changes: only differing leaves, nested objects per field, arrays whole", () => {
  const prev = prefsSchema.parse({});
  assert.deepEqual(changes(prev, { ...prev, density: "compact", rowIcons: { ...prev.rowIcons, tool: "hide" }, hidden: ["read"] }), { density: "compact", rowIcons: { tool: "hide" }, hidden: ["read"] });
  assert.deepEqual(changes(prev, { ...prev }), {});
});

test("a save keeps what another client saved since this one loaded (#84)", async () => {
  setPrefs(prefsSchema.parse({}));
  const { store, unbind } = server({ merge: "off", rowIcons: { steps: "hide" } });
  assert.equal(await savePrefs({ ...currentPrefs(), density: "compact", rowIcons: { ...currentPrefs().rowIcons, tool: "hide" } }), true);
  assert.equal(store.values.merge, "off");
  assert.equal(store.values.density, "compact");
  assert.deepEqual(store.values.rowIcons, { steps: "hide", tool: "hide", thought: "show" });
  // The local document catches up with the server's.
  assert.equal(currentPrefs().merge, "off");
  unbind();
});

test("a write conflict reads again and reapplies the change", async () => {
  setPrefs(prefsSchema.parse({}));
  const { store, unbind } = server({});
  store.script.push(() => ((store.values = prefsSchema.parse({ diffWrap: "on" })), store.revision++, { status: "conflict", error: "stale" }));
  assert.equal(await savePrefs({ ...currentPrefs(), density: "spacious" }), true);
  assert.equal(store.writes.length, 2);
  assert.equal(store.values.diffWrap, "on");
  assert.equal(store.values.density, "spacious");
  unbind();
});

test("a failed save resolves false and drops only its own edit, keeping a later queued one", async () => {
  setPrefs(prefsSchema.parse({}));
  const { store, unbind } = server({});
  store.script.push(() => ({ status: "invalid", error: "nope" }));
  const first = savePrefs({ ...currentPrefs(), density: "compact" });
  const second = savePrefs({ ...currentPrefs(), merge: "off" });
  assert.equal(currentPrefs().density, "compact");
  assert.equal(currentSaveState().saving, true);
  assert.equal(await first, false);
  // The dashboard shows the failure while the later edit still saves; the next save that lands clears it.
  assert.deepEqual(currentSaveState(), { saving: true, error: "nope" });
  assert.equal(currentPrefs().density, "normal");
  assert.equal(currentPrefs().merge, "off");
  assert.equal(await second, true);
  assert.deepEqual(currentSaveState(), { saving: false, error: undefined });
  assert.equal(store.values.density, "normal");
  assert.equal(store.values.merge, "off");
  unbind();
});

test("a read that fails or is invalid fails the save instead of writing over the document", async () => {
  setPrefs(prefsSchema.parse({}));
  const unbind = bindPrefsSaving(async (contract) => {
    if (contract.name.endsWith("read")) return { status: "invalid", revision: "r0", error: "bad document" };
    throw new Error("no write expected");
  });
  assert.equal(await savePrefs({ ...currentPrefs(), density: "compact" }), false);
  assert.equal(currentPrefs().density, "normal");
  unbind();
});
