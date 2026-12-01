import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

const providers = { entries: [{ provider: "claude", label: "Claude", models: [{ id: "opus", label: "Opus 5.5" }, { id: "sonnet", label: "Sonnet 5.5" }, { id: "old", label: "Old", isSelectable: false }] }, { provider: "codex", label: "Codex", enabled: false, models: [{ id: "gpt", label: "GPT" }] }] };
const agent = (id, title, extra = {}) => ({ agent: { id, title, provider: "claude", model: "opus", cwd: "/work/app", status: "idle", ...extra } });
const paseo = { providers: { snapshot: async () => providers }, agents: { list: async () => ({ entries: [agent("a1aaaaaaaa", "Fix login"), agent("b2bbbbbbbb", null), agent("c3cccccccc", "Write docs"), agent("d4dddddddd", "Docs cleanup")] }) } };

test("composer: agents match every query word, untitled agents get a name, the reference carries the id", async () => {
  const { searchAgentItems } = await import("../server/composer.ts");
  assert.deepEqual((await searchAgentItems({ query: "" }, { paseo })).items.map((i) => i.title), ["Fix login", "Untitled agent", "Write docs", "Docs cleanup"]);
  // A title that starts with the query beats a more recent one where it only starts a later word.
  assert.deepEqual((await searchAgentItems({ query: "docs" }, { paseo })).items.map((i) => i.title), ["Docs cleanup", "Write docs"]);
  const [hit] = (await searchAgentItems({ query: "login claude" }, { paseo })).items;
  assert.equal(hit.id, "a1aaaaaaaa");
  assert.equal(hit.identifier, "@a1aaaaaa");
  assert.match(hit.text, /Agent id: a1aaaaaaaa/);
  assert.equal(hit.subtitle, "Claude · app · idle");
});

test("composer: models carry their provider, skip disabled providers and unselectable ones, best match first", async () => {
  const { searchModelItems } = await import("../server/composer.ts");
  const items = (await searchModelItems({ query: "" }, { paseo })).items;
  assert.deepEqual(items.map((i) => [i.id, i.title]), [["claude/opus", "Opus 5.5 (Claude)"], ["claude/sonnet", "Sonnet 5.5 (Claude)"]]);
  assert.match(items[0].text, /provider "claude", model id "opus"/);
  // "5.5" sits inside both names; "sonnet5" starts a word of one, typed without its space.
  assert.deepEqual((await searchModelItems({ query: "sonnet5" }, { paseo })).items.map((i) => i.id), ["claude/sonnet"]);
  assert.deepEqual((await searchModelItems({ query: "son" }, { paseo })).items.map((i) => i.id), ["claude/sonnet"]);
});

test("stash: newest first, concurrent pushes all land, drop removes one", async () => {
  const home = await mkdtemp(join(tmpdir(), "cp-stash-"));
  process.env.PASEO_HOME = home;
  try {
    const { dropStashItem, listStashItems, pushStashItem } = await import("../server/composer.ts");
    await Promise.all([pushStashItem({ text: "one" }), pushStashItem({ text: "two" })]);
    const { items } = await listStashItems();
    assert.deepEqual(items.map((i) => i.text), ["two", "one"]);
    assert.deepEqual((await dropStashItem({ id: items[0].id })).items.map((i) => i.text), ["one"]);
    // A text-only stash has no attachments; a stash of only a reference keeps it.
    assert.deepEqual(items[1].attachments, []);
    const attachment = { sourceId: "models", item: { id: "claude/opus", identifier: "@Opus 5.5 (Claude)", title: "Opus 5.5 (Claude)", url: "paseo://model/claude/opus", text: "ref" } };
    const [kept] = (await pushStashItem({ text: "", attachments: [attachment] })).items;
    assert.deepEqual(kept.attachments, [attachment]);
    // Images stash as files: the list names them, their bytes come on request, and dropping the prompt deletes them.
    const { readStashImages } = await import("../server/composer.ts");
    const images = [{ name: "a.png", type: "image/png", data: "iVBORw0KGgo=" }, { name: "b.jpg", type: "image/jpeg", data: "/9j/4AAQ" }];
    const [withImages] = (await pushStashItem({ text: "check [#1 a.png] [#2 b.jpg]", images })).items;
    assert.deepEqual(withImages.images, [{ name: "a.png", type: "image/png" }, { name: "b.jpg", type: "image/jpeg" }]);
    assert.ok(!(await readFile(join(home, "plugin-cache", "paseo-chat-polish", "stash.json"), "utf8")).includes("iVBOR"));
    assert.deepEqual((await readStashImages({ id: withImages.id })).images, images);
    await dropStashItem({ id: withImages.id });
    await assert.rejects(readFile(join(home, "plugin-cache", "paseo-chat-polish", "stash-images", withImages.id, "0")));
  } finally {
    delete process.env.PASEO_HOME;
    await rm(home, { recursive: true, force: true });
  }
});
