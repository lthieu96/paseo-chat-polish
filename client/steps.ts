import type { PluginClientContext } from "@getpaseo/plugin/client";
import type { AgentTimelineItem } from "@getpaseo/protocol/agent-types";
import { isHtmlTool } from "../shared/html.ts";
import { htmlData } from "./html.ts";
import { translate, type Language } from "../shared/i18n.ts";
import { imageData } from "./model.ts";
import { hasUiFence } from "../shared/ui-fence.ts";

// Merged steps: each run of consecutive thoughts and tool calls between replies folds into one row.
// A transformer sees one item at a time, so the runs come from each open agent's own timeline (fetched
// and followed live); the transformer looks its item up here: the run's first step becomes the merged
// row, the others are removed from the list (never hidden in place: that crashed Paseo's virtual list).

type Item = AgentTimelineItem;
export type Phase = "streaming" | "complete";
/** A timeline item and when it last changed (ms). */
export interface Entry {
  item: Item;
  /** Unknown when restored history supplies an import time instead of the event time. */
  at?: number;
  /** The daemon's turn id, when it has one: an agent's message steered into a running turn belongs to that turn. */
  turn?: string;
}
export interface Run {
  steps: Item[];
  /** From the end of what came before the run to the last step's latest update. */
  ms?: number;
  /** Nothing has come after the run yet: while the agent works, its next step may still join. */
  open: boolean;
}

const toolName = (item: Extract<Item, { type: "tool_call" }>) => item.name.trim().replace(/[.\s-]+/g, "_").toLowerCase();
// What the app does before any plugin sees a call: these become its todo list (so they end a run like other items)...
const TODO_TOOLS = new Set(["todowrite", "todo_write", "update_plan"]);
// ...and Claude's task tools are dropped outright. The daemon timeline still has them, so a run must pass over them, or a run
// headed by one would never render (its head is never transformed while the rest are removed).
const DROPPED_TOOLS = new Set(["taskcreate", "taskupdate", "tasklist"]);
export const droppedByApp = (item: Item) => item.type === "tool_call" && DROPPED_TOOLS.has(toolName(item));
/** A todo-list update: the daemon's own todo items, or the calls the app turns into one. */
export const isTodo = (item: Item) => item.type === "todo" || (item.type === "tool_call" && TODO_TOOLS.has(toolName(item)));

type Task = Extract<Item, { type: "todo" }>["items"][number];
const taskStatus = (t: Task) => t.status ?? (t.completed ? "completed" : "pending");

/** What a todo update changed, the way Paseo words its own task rows: the first list is "created", then tasks are added, started or completed. */
export type TaskChange = { type: "created"; count: number } | { type: "added" | "started" | "completed"; text: string };
export function taskChanges(before: readonly Task[], after: readonly Task[]): TaskChange[] {
  if (!before.length) return after.length ? [{ type: "created", count: after.length }] : [];
  const key = (t: Task, i: number) => t.id ?? `${i}:${t.text}`;
  const prior = new Map(before.map((t, i) => [key(t, i), t]));
  return after.flatMap((t, i): TaskChange[] => {
    const was = prior.get(key(t, i));
    if (!was) return [{ type: "added", text: t.text }];
    const now = taskStatus(t);
    if (now === taskStatus(was)) return [];
    return now === "completed" ? [{ type: "completed", text: t.text }] : now === "in_progress" ? [{ type: "started", text: t.text }] : [];
  });
}

/** A message from another agent, a scheduled heartbeat or a watched PR's update (0.17), sent as a tool call. Paseo starts a turn at it
 * (from 0.14 it shows an agent's message as a prompt), so it is never a step and the plugin leaves it to Paseo. */
export const isTurnTrigger = (item: Item) => item.type === "tool_call" && (item.agentMessage !== undefined || ["agent_message", "heartbeat", "change_request_update"].includes(toolName(item)));

/** The id a step has both in the app and in the daemon's timeline: tool calls by callId, thoughts (which carry none) by their opening words,
 * todo updates (which carry none either) by their list. Plans, todo-list calls, agent messages and heartbeats aren't steps: they stand on their own. */
export function stepKey(item: Item): string | undefined {
  if (item.type === "todo") return `d:${item.items.map((t) => `${taskStatus(t)} ${t.text}`).join("\n")}`;
  if (item.type === "tool_call") {
    const name = toolName(item);
    // An html_render page never joins a run: it shows as a page, content like a reply. A call the tool rejected is a step like any other:
    // left as Paseo's own tool row, it made Collapse turns fold the whole turn, the page with it.
    const page = isHtmlTool(item.name) && (item.status === "running" || htmlData(item) !== undefined);
    if (item.detail.type === "plan" || TODO_TOOLS.has(name) || isTurnTrigger(item) || DROPPED_TOOLS.has(name) || page) return undefined;
    return `t:${item.callId}`;
  }
  // Replies are steps only when Collapse turns folds them (see stepRuns); like thoughts they carry no id in every provider.
  if (item.type !== "reasoning" && item.type !== "assistant_message") return undefined;
  const reply = item.type === "assistant_message";
  // A reply is keyed once complete, so it can take more words: screenshots share their first 80 characters (the attachment folder).
  const words = item.text.replace(/\s+/g, " ").trim().slice(0, reply ? 400 : 80);
  return words ? `${reply ? "m" : "r"}:${words}` : undefined;
}

/** Paseo's rule (appendAssistantMessage): a reply joins the reply before it unless it carries a different message id. The app shows the
 * two as one message (a tool's screenshots, a provider's chunks), keyed by the joined text. */
const joinsReply = (last: Entry | undefined, item: Item): last is Entry & { item: Extract<Item, { type: "assistant_message" }> } =>
  item.type === "assistant_message" && last?.item.type === "assistant_message" && (item.messageId === undefined || last.item.messageId === item.messageId);

/** Folds a live timeline event into an agent's list the way the daemon's projection does: tool updates replace their call, thought chunks
 * extend the thought before. Returns false when the runs can't have changed (a reply chunk after a reply), so streaming text costs nothing. */
export function applyItem(list: Entry[], item: Item, at: number, turn?: string): boolean {
  const last = list.at(-1);
  if (item.type === "tool_call") {
    const i = list.findLastIndex((e) => e.item.type === "tool_call" && e.item.callId === item.callId);
    if (i < 0) return (list.push({ item, at, turn }), true);
    const old = list[i]!;
    const call = old.item as typeof item;
    list[i] = { ...old, item: { ...call, ...item, detail: item.detail.type === "unknown" ? call.detail : item.detail }, at };
  } else if (item.type === "reasoning" && last?.item.type === "reasoning") {
    list[list.length - 1] = { ...last, item: { type: "reasoning", text: last.item.text + item.text }, at };
  } else if (item.type === "assistant_message" && joinsReply(last, item)) {
    // One entry per reply (with the time of the latest chunk). Its text keys it when Collapse turns folds it; a reply that is still
    // streaming is the turn's last, so its runs can't have changed.
    list[list.length - 1] = { ...last, item: { ...last.item, text: last.item.text + item.text.replace(/\r/g, "") }, at };
    return false;
  } else list.push({ item, at, turn });
  return true;
}

const timestampMs = (timestamp: string | undefined) => {
  const at = Date.parse(timestamp ?? "");
  return Number.isFinite(at) ? at : undefined;
};

/** Restored events cannot belong after their next prompt or the idle agent's last update.
 * Keep their content, but leave timing unknown rather than measuring the gap to the import date. */
export function historyEntries(entries: readonly { item: Item; timestamp: string; turnId?: string }[], endedAt?: string): Entry[] {
  let ceiling = timestampMs(endedAt);
  const list: Entry[] = [];
  for (const { item, timestamp, turnId } of entries) {
    const last = list.at(-1);
    if (item.type === "assistant_message" && joinsReply(last, item)) list[list.length - 1] = { ...last, item: { ...last.item, text: last.item.text + item.text.replace(/\r/g, "") }, at: timestampMs(timestamp) ?? last.at };
    else list.push({ item, at: timestampMs(timestamp), turn: turnId });
  }
  for (let i = list.length - 1; i >= 0; i--) {
    const entry = list[i]!;
    if (entry.at === undefined) continue;
    if (ceiling !== undefined && entry.at > ceiling) entry.at = undefined;
    if (entry.item.type === "user_message" && entry.at !== undefined) ceiling = entry.at;
  }
  return list;
}

/** Paseo's rule: turn ids decide when both rows have one; without them a prompt or another agent's message starts a turn. */
const continuesTurn = (prev: Entry, next: Entry) =>
  prev.turn !== undefined && next.turn !== undefined ? prev.turn === next.turn : !(next.item.type === "user_message" || isTurnTrigger(next.item));

/** Runs of consecutive steps; anything else ends a run, and items `skip` names (hidden by prefs) are passed over. Todo updates join a run but
 * never make one: a run of only todo updates isn't a run, so those stand on their own. With `replies` (Paseo's Collapse turns) a reply the
 * agent wrote another after, in the same turn, is a step too, so a turn folds into one row before its last reply, like Paseo's summary. */
export function stepRuns(list: readonly Entry[], skip: (item: Item) => boolean, replies = foldReplies, apart: (item: Item) => boolean = () => false): Run[] {
  const folded = new Set<number>();
  let later = false;
  for (let i = list.length - 1; replies && i >= 0; i--) {
    const { item } = list[i]!;
    if (i + 1 < list.length && !continuesTurn(list[i]!, list[i + 1]!)) later = false;
    if (item.type === "assistant_message") {
      // A ```ui/```app reply belongs to a live-UI renderer (genui; see hasUiFence): it
      // stays out of the run, ends it like any reply, and keeps the turn open so the
      // steps after it still merge, below it.
      if (hasUiFence(item.text)) {
        later = true;
        continue;
      }
      // Tool screenshots reach the chat as image-only messages: pictures of a step, not replies, so they fold in and fold nothing.
      if (later || imageData(item.text)) folded.add(i);
      later ||= !imageData(item.text);
    }
  }
  const runs: Run[] = [];
  let run: Item[] = [];
  let start: number | undefined;
  let end: number | undefined;
  let timed = true;
  const close = (open = false) => {
    if (run.some((s) => s.type !== "todo")) runs.push({ steps: run, ms: timed && start !== undefined && end !== undefined ? end - start : undefined, open });
    run = [];
    start = end = undefined;
    timed = true;
  };
  let lastTodo: string | undefined;
  for (const [i, { item, at }] of list.entries()) {
    if (droppedByApp(item) || skip(item)) continue;
    // An agent can send the same list again; it changes nothing (Paseo rewrites its row in place), so it isn't a step.
    if (item.type === "todo") {
      const key = stepKey(item);
      if (key === lastTodo) continue;
      lastTodo = key;
    }
    // A step on its own row (apart) ends the run like a reply, so the rows keep the timeline's order.
    if (!stepKey(item) || apart(item) || (item.type === "assistant_message" && !folded.has(i))) {
      close();
      continue;
    }
    if (!run.length) {
      start = i ? list[i - 1]!.at : at;
      timed = start !== undefined;
    }
    run.push(item);
    if (at === undefined || (start !== undefined && at < start)) timed = false;
    if (at !== undefined) end = Math.max(end ?? at, at);
  }
  close(true);
  return runs;
}

const PASEO_TOOL = /^(mcp__paseo(_[a-z0-9_]*)?__.|paseo(_[a-z0-9_]*)?\.|paseo_)/;

/** "Thought 2 times, edited 1 file and ran 3 commands": what a run did, in the words and order of Paseo's own groups. */
export function stepSummary(items: readonly Item[], changesOf: (item: Item) => readonly TaskChange[] = (item) => changesOfTodo(stepKey(item)!), lang: Language = "en"): string {
  const edited = new Set<string>();
  const read = new Set<string>();
  let thoughts = 0;
  let commands = 0;
  let searches = 0;
  let other = 0;
  let paseo = 0;
  let replies = 0;
  let completed = 0;
  for (const item of items) {
    if (item.type === "reasoning") thoughts++;
    if (item.type === "assistant_message") replies++;
    if (item.type === "todo") completed += changesOf(item).filter((c) => c.type === "completed").length;
    if (item.type !== "tool_call") continue;
    const d = item.detail;
    if (PASEO_TOOL.test(item.name.trim().toLowerCase())) paseo++;
    else if (d.type === "edit" || d.type === "write") edited.add(d.filePath);
    else if (d.type === "shell") commands++;
    else if (d.type === "read") read.add(d.filePath);
    else if (d.type === "search") searches++;
    else other++;
  }
  const parts = [
    thoughts && translate(lang, "summary.thoughts", { n: thoughts }),
    edited.size && translate(lang, "summary.editedFiles", { n: edited.size }),
    commands && translate(lang, "summary.commands", { n: commands }),
    read.size && translate(lang, "summary.readFiles", { n: read.size }),
    searches && translate(lang, "summary.searches", { n: searches }),
    other && translate(lang, "summary.otherTools", { n: other }),
    completed && translate(lang, "summary.tasks", { n: completed }),
    paseo && translate(lang, "summary.paseo", { n: paseo }),
  ].filter((p): p is string => !!p);
  // Replies only name a run that did nothing else, like Paseo's turn summary, which counts calls.
  if (!parts.length && replies) parts.push(translate(lang, "summary.messages", { n: replies }));
  const text =
    parts.length > 2
      ? `${parts.slice(0, -1).join(translate(lang, "summary.comma"))}${translate(lang, "summary.andList")}${parts.at(-1)}`
      : parts.join(translate(lang, "summary.and"));
  // English sentences start with a capital; Chinese and Korean have no case.
  return lang === "en" ? text.charAt(0).toUpperCase() + text.slice(1) : text;
}

// The live state: every open agent's list, and where each step sits.
const lists = new Map<string, Entry[]>();
const keysByAgent = new Map<string, string[]>();
const runs = new Map<string, Run>();
const places = new Map<string, { head: string; index: number }>();
/** The app's own copy of each step (with its phase), newer than the daemon's while it streams. */
const seen = new Map<string, { item: Item; phase: Phase }>();
/** What the transformer last made of each step, to tell when Paseo must transform again ("native": a reply left to Paseo). */
const made = new Map<string, "head" | "none" | "native">();
/** What each todo update changed, against the update before it in its agent's timeline. */
const todoChanges = new Map<string, TaskChange[]>();
/** Which followed agents' timelines hold each step key, and each agent's copy of its steps. Two timelines can share a key (a provider's
 * call ids restart per session, thoughts and todo lists repeat), so placed state is kept per agent (idOf). Renderers know their agent;
 * transformers don't, so they tell the agents apart by content (ownerOf). A shared key whose copies match can't be told apart: it is
 * `ambiguous`, kept out of runs, and shows on its own row in both. */
const owners = new Map<string, Set<string>>();
const ownedBy = new Map<string, Map<string, Item>>();
const ambiguous = new Set<string>();
const idOf = (key: string, agentId: string | undefined) => (agentId === undefined ? key : `${key}\u0000${agentId}`);
const rawKey = (id: string) => id.split("\u0000")[0]!;

/** Whether two copies of a step (same key) could be the same step: thoughts and replies one the start of the other (a copy may be ahead
 * while it streams), tool calls with the same name and details. shortcut: a tool call streaming in the app is newer than its followed
 * copy, so with a shared call id it shows on its own row until they agree; compare only stable detail fields if that flickers. */
function sameStep(a: Item | undefined, b: Item) {
  if (!a || a.type !== b.type) return false;
  if (a.type === "tool_call" && b.type === "tool_call") return a.name === b.name && JSON.stringify(a.detail) === JSON.stringify(b.detail);
  if ((a.type === "reasoning" || a.type === "assistant_message") && (b.type === "reasoning" || b.type === "assistant_message")) return a.text.startsWith(b.text) || b.text.startsWith(a.text);
  return true;
}

/** The followed agent a step belongs to: the only one holding its key, or the only one whose copy matches; null when it can't be told,
 * undefined when no followed timeline has it (yet). */
function ownerOf(key: string, item?: Item): string | null | undefined {
  const set = owners.get(key);
  if (!set) return undefined;
  if (set.size === 1) return set.values().next().value;
  if (!item) return null;
  const matches = [...set].filter((a) => sameStep(ownedBy.get(a)?.get(key), item));
  return matches.length === 1 ? matches[0] : null;
}
// ponytail: seen keeps the latest few thousand steps across agents; key it per agent if long sessions show stale rows.
const SEEN_MAX = 4000;
const HISTORY_MAX = 1000;
const HISTORY_KEEP = 750;

const headListeners = new Map<string, Set<() => void>>();
const versions = new Map<string, number>();
const dirty = new Set<string>();
let flushQueued = false;
let onStale: () => void = () => {};
let onUnplaced: () => void = () => {};
let onShown: (agentId: string) => void = () => {};
let skip: (item: Item) => boolean = () => false;
let foldReplies = false;

/** Paseo's Collapse turns: replies before a turn's last fold into its run. Re-splits every agent when that changes. */
export function setReplyFolding(on: boolean) {
  if (on === foldReplies) return;
  foldReplies = on;
  for (const agentId of lists.keys()) rebuild(agentId);
}

/** Steps the transformer hides (prefs) are left out of runs; re-splits every agent when that changes. */
export function setStepSkip(fn: (item: Item) => boolean) {
  skip = fn;
  for (const agentId of lists.keys()) rebuild(agentId);
}

function touch(head: string) {
  dirty.add(head);
  if (flushQueued) return;
  flushQueued = true;
  // Transformers run during Paseo's render; listeners are told afterwards so no component updates mid-render.
  queueMicrotask(() => {
    flushQueued = false;
    for (const h of dirty) {
      if (!headListeners.has(h)) continue;
      versions.set(h, (versions.get(h) ?? 0) + 1);
      headListeners.get(h)?.forEach((l) => l());
    }
    dirty.clear();
  });
}

function unplace(agentId: string) {
  for (const key of keysByAgent.get(agentId) ?? []) {
    places.delete(key);
    runs.delete(key);
    todoChanges.delete(key);
  }
}

function forget(key: string) {
  seen.delete(key);
  made.delete(key);
  if (!headListeners.has(key)) versions.delete(key);
}

/** Keep recent complete turns, without splitting the active turn even when it exceeds the history budget. */
function trimHistory(list: Entry[]) {
  if (list.length <= HISTORY_MAX) return;
  let cut = 0;
  for (let i = 1; i < list.length; i++) {
    if (list[i]!.item.type !== "user_message") continue;
    cut = i;
    if (list.length - i <= HISTORY_KEEP) break;
  }
  if (cut) list.splice(0, cut);
}

/**
 * The step the merged row stands in for: the run's first thought or tool call; todo updates are only ever folded in. Not a folded reply:
 * from Paseo 0.16 Collapse turns treats a plugin row made from a reply as one, and would fold the merged row behind its own summary.
 * A run of replies alone has nothing else to stand on.
 */
export const runHead = (steps: readonly Item[]) => stepKey(steps.find((s) => s.type !== "todo" && s.type !== "assistant_message") ?? steps.find((s) => s.type !== "todo")!)!;

/** Records an agent's steps; returns the other agents with a key that just became, or stopped being, shared. */
function own(agentId: string, keys: Map<string, Item>) {
  const affected = new Set<string>();
  const others = (key: string) => owners.get(key)?.forEach((a) => a !== agentId && affected.add(a));
  const old = ownedBy.get(agentId) ?? new Map<string, Item>();
  for (const key of old.keys()) {
    if (keys.has(key)) continue;
    const set = owners.get(key)!;
    set.delete(agentId);
    if (!set.size) owners.delete(key);
    else if (set.size === 1) others(key);
  }
  for (const key of keys.keys()) {
    if (old.has(key)) continue;
    let set = owners.get(key);
    if (!set) owners.set(key, (set = new Set()));
    set.add(agentId);
    if (set.size === 2) others(key);
  }
  if (keys.size) ownedBy.set(agentId, keys);
  else ownedBy.delete(agentId);
  return affected;
}

/** Re-splits one agent's runs, notifying only changed runs and restoring rows that left the retained history. Agents whose keys it
 * starts or stops sharing are re-split too, once. */
function rebuild(agentId: string, cascade = true) {
  const list = lists.get(agentId) ?? [];
  const items = new Map<string, Item>();
  for (const { item } of list) {
    const key = stepKey(item);
    if (key) items.set(key, item);
  }
  const affected = own(agentId, items);
  // A key another followed agent holds a matching copy of can't be attributed; the other agents re-split when that flips.
  const apart = new Set<string>();
  for (const [key, item] of items) {
    const others = [...owners.get(key)!].filter((a) => a !== agentId);
    const clash = others.some((a) => sameStep(ownedBy.get(a)!.get(key), item));
    if (clash) apart.add(key);
    if (clash === ambiguous.has(key)) continue;
    if (clash) ambiguous.add(key);
    else ambiguous.delete(key);
    others.forEach((a) => affected.add(a));
  }
  const oldKeys = keysByAgent.get(agentId) ?? [];
  const oldRuns = new Map(oldKeys.flatMap((key) => runs.has(key) ? [[key, runs.get(key)!] as const] : []));
  unplace(agentId);
  const keys: string[] = [];
  // Every todo update, placed or not, so one that leaves a run is made again on its own; the same list twice keeps its first changes.
  let before: readonly Task[] = [];
  for (const { item } of list) {
    if (item.type !== "todo") continue;
    const id = idOf(stepKey(item)!, agentId);
    if (!todoChanges.has(id)) todoChanges.set(id, taskChanges(before, item.items));
    before = item.items;
    keys.push(id);
  }
  for (const run of stepRuns(list, skip, foldReplies, (item) => apart.has(stepKey(item) ?? ""))) {
    const headKey = runHead(run.steps);
    const head = idOf(headKey, agentId);
    const before = oldRuns.get(head);
    runs.set(head, run);
    if (!before || before.ms !== run.ms || before.open !== run.open || before.steps.length !== run.steps.length || before.steps.some((x, i) => x !== run.steps[i])) touch(head);
    run.steps.forEach((item, index) => {
      const key = stepKey(item)!;
      places.set(idOf(key, agentId), { head, index: key === headKey ? 0 : index + 1 });
      keys.push(idOf(key, agentId));
    });
  }
  keysByAgent.set(agentId, keys);
  const retained = new Set(keys);
  let evictedRows = false;
  for (const key of oldKeys) {
    if (retained.has(key)) continue;
    // A thought still under 80 characters gets a longer key with each chunk; Paseo transforms its grown copy anyway, so that isn't an evicted row.
    evictedRows ||= made.has(key) && !(key.startsWith("r:") && keys.some((k) => rawKey(k).startsWith(rawKey(key))));
    forget(key);
    if (oldRuns.has(key)) touch(key);
  }
  if (cascade) for (const other of affected) rebuild(other, false);
  if (evictedRows || affected.size || keys.some(stale) || pagesArrived(list)) onStale();
}

/** A step the transformer made differently than it would now. Only a step made before its run was known and that turned out not to
 * lead it: a step not placed yet is made a head of its own, which renders as itself and grows into the merged row in place. */
function stale(id: string) {
  // Made before its agent's timeline had it, the step was made under its bare key.
  const was = made.get(id) ?? made.get(rawKey(id));
  return !!was && was !== expected(id);
}

function expected(key: string) {
  return (places.get(key)?.index ?? 0) > 0 ? "none" : "head";
}

// ponytail: any followed agent counts, so a new call of an agent opened next to a busy one waits for its event too (~50ms late, no split).
const GROWING_MS = 60_000;
/** A followed agent is mid-run: its timeline ends in a step that changed within the last minute. */
function runGrowing() {
  const now = Date.now();
  for (const list of lists.values()) {
    const last = list.at(-1);
    if (last && last.at !== undefined && now - last.at < GROWING_MS && last.item.type !== "assistant_message" && stepKey(last.item) && !skip(last.item)) return true;
  }
  return false;
}

/** Called by the transformer for every step: "head" (render the merged row) or "none" (leave it out). A step the followed timelines don't
 * have yet (a tab just opened, the subscription a beat behind) leads a run of one until they catch up. Except a tool call while a run is
 * growing: Paseo sometimes transforms it before the plugin's event arrives, and as a run of one it showed as its own row for ~80ms, then
 * merged (the split-then-merge flicker). It almost always joins that run, so it stays out until its event places it; if it turns out to
 * start a run instead, it is stale and the re-transform shows it. A streaming thought waits the same way, but only while it streams: its
 * key is its opening words, which may never match, so once complete an unplaced thought shows rather than staying out. */
export function placeStep(item: Item, phase: Phase): { key: string; as: "head" | "none" } | undefined {
  const key = stepKey(item);
  const reply = item.type === "assistant_message";
  // A live-UI reply is never a step: claiming it here would hide the widgets or show them as code.
  if (reply && hasUiFence(item.text, phase)) return undefined;
  if (!key || (reply && !foldReplies)) return undefined;
  const owner = ownerOf(key, item);
  // Two followed agents have this step and it can't be told whose: leave it on its own row.
  if (owner === null) return undefined;
  const id = idOf(key, owner);
  // A reply no run holds stays Paseo's; noted (once complete, its key final) so the re-transform folds it when a later reply arrives.
  if (reply && !places.has(id)) return void (phase === "complete" && made.set(id, "native"));
  const previous = seen.get(id);
  seen.delete(id);
  seen.set(id, { item, phase });
  if (seen.size > SEEN_MAX) for (const old of [...seen.keys()].slice(0, SEEN_MAX / 4)) forget(old);
  const place = places.get(id);
  const waits = item.type === "tool_call" || (item.type === "reasoning" && phase === "streaming");
  const as = !place && waits && runGrowing() ? "none" : expected(id);
  const changed = previous?.item !== item || previous.phase !== phase || made.get(id) !== as;
  made.set(id, as);
  if (!place) onUnplaced();
  if (changed) touch(place?.head ?? id);
  return { key, as };
}

/** Keeps an agent's list current: the latest 1000 entries, then live events (those that raced the fetch are replayed past its end). */
export function followAgent(paseo: PluginClientContext["paseo"], agentId: string) {
  // A provider subagent's pane (`provider:<parent>:<child>`) has no daemon agent behind it, so nothing to fetch or subscribe to.
  if (agentId.startsWith("provider:")) return () => {};
  const timeline = paseo.agents.ref(agentId).timeline;
  let pending: Array<{ seq?: number; item: Item; at: number; turn?: string }> | undefined;
  let closed = false;
  const load = async () => {
    if (closed) return;
    pending = [];
    try {
      const page = await timeline.refetch({ direction: "tail", limit: 1000, projection: "projected" });
      if (closed) return;
      const list = historyEntries(page.entries, page.agent?.status === "idle" ? page.agent.updatedAt : undefined);
      const end = page.endCursor?.seq ?? -1;
      for (const e of pending) if (e.seq === undefined || e.seq > end) applyItem(list, e.item, e.at, e.turn);
      trimHistory(list);
      lists.set(agentId, list);
      rebuild(agentId);
    } catch (error) {
      if (notMine(error)) return stop();
      console.warn("[chat-polish] Couldn't load the timeline to merge steps", error);
    } finally {
      pending = undefined;
    }
  };
  const subscription = timeline.subscribe((payload) => {
    const { event } = payload;
    if (event.type === "timeline") {
      const item = event.item as Item;
      const at = timestampMs("timestamp" in payload ? payload.timestamp : undefined) ?? Date.now();
      const turn = (event as { turnId?: string }).turnId;
      if (pending) return void pending.push({ seq: "seq" in payload ? payload.seq : undefined, item, at, turn });
      const list = lists.get(agentId);
      if (list && applyItem(list, item, at, turn)) {
        trimHistory(list);
        rebuild(agentId);
      }
    } else if (event.type === "replacement" || event.type === "subscription_restored") void load();
  });
  subscription.ready.then(load, (error: unknown) => (notMine(error) ? stop() : console.warn("[chat-polish] Couldn't follow the timeline to merge steps", error)));
  const stop = () => {
    if (closed) return;
    closed = true;
    subscription();
    for (const key of keysByAgent.get(agentId) ?? []) {
      forget(key);
      if (runs.has(key)) touch(key);
    }
    unplace(agentId);
    keysByAgent.delete(agentId);
    lists.delete(agentId);
    // Keys only this agent shared go back to the other one's runs.
    for (const other of own(agentId, new Map())) rebuild(other, false);
  };
  return stop;
}

/**
 * The app loads one copy of the plugin per connected host, and each copy sees every host's tabs but can only fetch its own host's agents.
 * "Agent not found" therefore means the tab is another host's: stop following it quietly (the caller keeps the id, so it isn't retried
 * until the tab closes). shortcut: matches the daemon's message text; use an error code if Paseo adds one.
 */
const notMine = (error: unknown) => /agent not found/i.test(error instanceof Error ? error.message : String(error));

/** After a fresh transform everything is made again. */
export const resetMade = () => made.clear();
export const onStaleSteps = (fn: () => void) => void (onStale = fn);
/** A step came before its agent's timeline was followed or caught up; lets the entry follow newly opened tabs right away. */
export const onUnplacedStep = (fn: () => void) => void (onUnplaced = fn);
/** A merged row rendered for an agent: the only way the entry learns which timelines to follow on native, where tabs can't be read. */
export const noteShownAgent = (agentId: string) => onShown(agentId);
export const onShownAgent = (fn: (agentId: string) => void) => void (onShown = fn);

// Renderers pass their agent; without one (tests, the dashboard preview) a step resolves to the only followed agent that has it.
const agentOf = (key: string, agentId: string | undefined) => agentId ?? ownerOf(key) ?? undefined;
/** The ids a renderer listens on: its agent's, and the bare key a step not followed yet was made under. */
const idsOf = (head: string, agentId: string | undefined) => [...new Set([idOf(head, agentOf(head, agentId)), head])];

/** A run's steps as the app last saw them and its duration; a single step when the head isn't known (yet). */
export function runOf(head: string, agentId?: string): { steps: Array<{ item: Item; phase: Phase }>; ms?: number; open?: boolean } {
  const agent = agentOf(head, agentId);
  const run = runs.get(idOf(head, agent));
  if (!run) {
    const own = seen.get(idOf(head, agent)) ?? seen.get(head);
    return { steps: own ? [own] : [] };
  }
  return { steps: run.steps.map((item) => seen.get(idOf(stepKey(item)!, agent)) ?? { item, phase: "complete" as const }), ms: run.ms, open: run.open };
}

export function subscribeRun(head: string, listener: () => void, agentId?: string) {
  const ids = idsOf(head, agentId);
  for (const id of ids) {
    let set = headListeners.get(id);
    if (!set) headListeners.set(id, (set = new Set()));
    set.add(listener);
  }
  return () => {
    for (const id of ids) {
      const set = headListeners.get(id);
      set?.delete(listener);
      if (set && !set.size) {
        headListeners.delete(id);
        versions.delete(id);
      }
    }
  };
}

export const runVersion = (head: string, agentId?: string) => idsOf(head, agentId).reduce((sum, id) => sum + (versions.get(id) ?? 0), 0);
export const changesOfTodo = (key: string, agentId?: string): readonly TaskChange[] => todoChanges.get(idOf(key, agentOf(key, agentId))) ?? todoChanges.get(key) ?? [];
/** What a todo update changed when there is no timeline to work it out from (the dashboard preview's sample). */
export const setTodoChanges = (item: Item, changes: TaskChange[]) => void todoChanges.set(stepKey(item)!, changes);

// ---- Pages with their reply (Collapse turns) ----
// Paseo 0.20 folds everything before a turn's last reply, an html_render page's row with it, and keeps only rows it takes for that reply
// in view. So a page shows again with the reply after it: the reply's transformer makes the pages and the reply as its own rows, and the
// page's own row (claimed) hides.

const claimed = new Set<string>();
const claimListeners = new Set<() => void>();
// Replies transformed while no followed timeline had them yet: once one does, the transformer runs again if pages turn out to come first.
const unmatched = new Set<string>();

/** The completed html_render calls a finished reply shows: its turn's, before it, back to the reply before that no run holds. */
export function pagesBefore(reply: Item): Extract<Item, { type: "tool_call" }>[] {
  if (reply.type !== "assistant_message" || !reply.text.trim()) return [];
  for (const [agentId, list] of lists) {
    const at = list.findLastIndex((e) => e.item.type === "assistant_message" && e.item.text === reply.text);
    if (at < 0) continue;
    const pages: Extract<Item, { type: "tool_call" }>[] = [];
    for (let i = at - 1; i >= 0 && continuesTurn(list[i]!, list[i + 1]!); i--) {
      const step = list[i]!.item;
      if (step.type === "assistant_message" && !places.has(idOf(stepKey(step) ?? "", agentId))) break;
      if (step.type === "tool_call" && htmlData(step)) pages.unshift(step);
    }
    return pages;
  }
  unmatched.add(reply.text);
  return [];
}

/** Marks pages as shown with their reply, so their own rows hide. */
export function claimPages(callIds: readonly string[]) {
  const added = callIds.filter((id) => !claimed.has(id));
  if (!added.length) return;
  added.forEach((id) => claimed.add(id));
  queueMicrotask(() => claimListeners.forEach((fn) => fn()));
}

/** Before a re-transform: every reply claims its pages again (or doesn't, with Collapse turns off). */
export function resetClaims() {
  if (!claimed.size) return;
  claimed.clear();
  claimListeners.forEach((fn) => fn());
}

export const isClaimed = (callId: string) => claimed.has(callId);
export function subscribeClaims(fn: () => void) {
  claimListeners.add(fn);
  return () => void claimListeners.delete(fn);
}

/** Whether a reply transformed before its timeline arrived turns out to have pages in `list` (then everything is transformed again). */
function pagesArrived(list: readonly Entry[]) {
  if (!unmatched.size) return false;
  let found = false;
  for (const { item } of list) {
    if (item.type !== "assistant_message" || !unmatched.has(item.text)) continue;
    unmatched.delete(item.text);
    found ||= pagesBefore(item).length > 0;
  }
  return found;
}
