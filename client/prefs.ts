import { settingsRpc } from "@getpaseo/plugin";
import type { PluginClientContext } from "@getpaseo/plugin/client";
import { createContext, useContext, useSyncExternalStore } from "react";
import { prefsSchema, prefsSettings, type Prefs } from "../shared/timeline.ts";

// Saved prefs, shared by transformers (read at transform time) and renderers (subscribed).
let prefs: Prefs = prefsSchema.parse({});
const listeners = new Set<() => void>();

export const currentPrefs = () => prefs;

function show(next: Prefs) {
  prefs = next;
  listeners.forEach((l) => l());
}

/** Shows prefs without saving them. Each change fans out to every restyle listener, so an unchanged document is skipped. */
const previewPrefs = (next: Prefs) => void (JSON.stringify(next) !== JSON.stringify(prefs) && show(next));

/** Prefs as the server holds them (their arrival always notifies); edits still waiting to save stay on top. */
export function setPrefs(next: Prefs) {
  confirmed = next;
  show(withQueued(next));
}

export const subscribePrefs = (l: () => void) => (listeners.add(l), () => void listeners.delete(l));

/** Lets the dashboard preview prefs before they are saved. */
export const PrefsOverride = createContext<Prefs | undefined>(undefined);

export function usePrefs() {
  const override = useContext(PrefsOverride);
  const live = useSyncExternalStore(subscribePrefs, currentPrefs);
  return override ?? live;
}

// Command Center toggles and Typography save through the settings RPCs useSettings calls, so they need no mounted component: Paseo
// 0.16 unmounts the sidebar row (which used to save them) while it is hidden. A save carries only the fields it changed, applied to
// the document it just read, so it never puts back what another client saved meanwhile. Saves run one at a time.
type Patch = { [key: string]: unknown };
const isObject = (v: unknown): v is Patch => typeof v === "object" && v !== null && !Array.isArray(v);

/** The leaves of `next` that differ from `prev`; nested objects (rowIcons, richText) per field, arrays whole. */
export function changes(prev: Patch, next: Patch): Patch {
  const out: Patch = {};
  for (const [key, value] of Object.entries(next)) {
    if (isObject(value) && isObject(prev[key])) {
      const inner = changes(prev[key], value);
      if (Object.keys(inner).length) out[key] = inner;
    } else if (JSON.stringify(value) !== JSON.stringify(prev[key])) out[key] = value;
  }
  return out;
}

function apply<T extends Patch>(base: T, patch: Patch): T {
  const out: Patch = { ...base };
  for (const [key, value] of Object.entries(patch)) out[key] = isObject(value) && isObject(out[key]) ? apply(out[key], value) : value;
  return out as T;
}

let confirmed: Prefs | undefined;
const queued: Patch[] = [];
const withQueued = (base: Prefs) => queued.reduce<Prefs>((p, patch) => apply(p, patch), base);
let save: ((patch: Patch) => Promise<Prefs>) | undefined;
let saving: Promise<unknown> = Promise.resolve();

/** Whether edits are waiting to save, and why the last one failed (cleared by the next that saves), for the dashboard's status. */
export type SaveState = { saving: boolean; error?: string };
let saveState: SaveState = { saving: false };
const stateListeners = new Set<() => void>();
const setSaveState = (next: SaveState) => ((saveState = next), stateListeners.forEach((l) => l()));
const subscribeSaveState = (l: () => void) => (stateListeners.add(l), () => void stateListeners.delete(l));
export const currentSaveState = () => saveState;
export const usePrefsSaveState = () => useSyncExternalStore(subscribeSaveState, currentSaveState);

/** Applies prefs now and saves what changed (once bindPrefsSaving has run). Resolves false when the save failed; prefs then
 * fall back to the server's, keeping later edits still waiting to save. */
export function savePrefs(next: Prefs): Promise<boolean> {
  const patch = changes(prefs, next);
  previewPrefs(next);
  const run = save;
  if (!run || !Object.keys(patch).length) return saving.then(() => true);
  queued.push(patch);
  setSaveState({ ...saveState, saving: true });
  let error: string | undefined;
  const done = saving
    .then(() => run(patch))
    .then(
      (values) => ((confirmed = values), true),
      (e: unknown) => (console.warn("[chat-polish] Couldn't save prefs", e), (error = e instanceof Error ? e.message : String(e)), false),
    )
    .then((ok) => {
      queued.splice(queued.indexOf(patch), 1);
      if (confirmed) previewPrefs(withQueued(confirmed));
      setSaveState({ saving: queued.length > 0, error });
      return ok;
    });
  saving = done;
  return done;
}

export function bindPrefsSaving(rpc: PluginClientContext["rpc"]) {
  const { read, write } = settingsRpc(prefsSettings.id);
  const parse = (values: unknown) => {
    const parsed = prefsSchema.safeParse(values);
    if (!parsed.success) throw new Error(`Saved prefs are invalid: ${parsed.error.message}`);
    return parsed.data;
  };
  save = async (patch) => {
    // A conflict means another client saved between the read and the write: read again and reapply.
    for (let attempt = 0; attempt < 3; attempt++) {
      const latest = await rpc(read, {});
      if (latest.status !== "ready") throw new Error(latest.error);
      const result = await rpc(write, { revision: latest.revision, values: apply(parse(latest.values), patch) });
      if (result.status === "saved") return parse(result.values);
      if (result.status !== "conflict") throw new Error(result.error);
    }
    throw new Error("Prefs kept changing on the server");
  };
  return () => void (save = undefined);
}
