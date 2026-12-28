// The web composer's extras: agents and models in Paseo's own @ list (or a popup of the same look where Paseo shows none),
// and Cmd/Ctrl+S to stash the prompt. The attaching itself goes through the composer API, in index.client.tsx.
import { Platform } from "react-native";
import type { PluginAttachmentItem } from "@getpaseo/plugin";
import { t } from "../i18n";
import { watchDom, type DomElement, type WebDocument } from "./dom";
import { readHostAppearance } from "./host";
import { SLASH } from "./selectors";
import { BOT_ICON, PROVIDER_ICONS } from "../provider-icons";
import { mentionRank, type StashImage } from "../../shared/composer";
import { attachmentRef, dropImageRef } from "../../shared/user-markdown";
import { fileIcon } from "./file-chips";

declare const document: WebDocument & { createRange(): DomRange };
declare function getSelection(): { rangeCount: number; getRangeAt(i: number): DomRange } | null;
declare function setTimeout(cb: () => void, ms: number): number;
declare function clearTimeout(id: number): void;
declare const innerHeight: number;
declare function getComputedStyle(el: DomElement): { fontFamily: string };
declare const MutationObserver: new (cb: (records: Array<{ target: unknown }>) => void) => { observe(target: unknown, options: { childList: boolean; subtree: boolean }): void; disconnect(): void };
declare const ResizeObserver: new (cb: () => void) => { observe(target: unknown): void; disconnect(): void };

type El = DomElement & { prepend(el: DomElement): void; scrollIntoView(options: { block: "nearest" }): void };
type Field = DomElement & { contains(node: unknown): boolean; value: string; selectionStart: number | null; selectionEnd: number | null };
type DomRange = { startContainer: unknown; startOffset: number; endContainer: unknown; endOffset: number; setStart(node: unknown, offset: number): void; setEnd(node: unknown, offset: number): void; cloneContents(): DomElement };
type Files = { files?: ArrayLike<{ name: string; type: string }>; getData?(type: string): string };
type Ev = { target: unknown; type?: string; dataTransfer?: Files | null; clipboardData?: Files | null; key?: string; metaKey?: boolean; ctrlKey?: boolean; shiftKey?: boolean; altKey?: boolean; isComposing?: boolean; isTrusted?: boolean; defaultPrevented?: boolean; preventDefault(): void; stopImmediatePropagation(): void };
type Doc = { addEventListener(type: string, l: (e: Ev) => void, capture?: boolean): void; removeEventListener(type: string, l: (e: Ev) => void, capture?: boolean): void; body: DomElement };

export type MentionResults = { agents: PluginAttachmentItem[]; models: PluginAttachmentItem[] };
export type MentionPick<Composer> = { composer: Composer; sourceId: "agents" | "models"; item: PluginAttachmentItem; start: number; end: number };

const ROOT = '[data-testid="message-input-root"]';
// A textarea; from Paseo 0.22.5 a rich text editor: one paragraph per line, and file, command and skill pills.
const FIELD = `${ROOT} :is(textarea, [data-prompt-editor])`;
const fieldOf = (root: DomElement | null | undefined) => root?.querySelector(FIELD) as Field | null | undefined;

// The editor's text as Paseo reads it: lines joined by "\n", a pill as the text it stands for. `pill` replaces each of a pill's characters.
const lineText = (node: DomElement, pill?: string): string => {
  if (!node.getAttribute) return node.textContent ?? "";
  const source = node.getAttribute("data-token-source");
  if (source !== null) return pill ? pill.repeat(source.length) : source;
  return Array.from((node as unknown as { childNodes: ArrayLike<DomElement> }).childNodes, (child) => lineText(child, pill)).join("");
};
const editorText = (editor: DomElement, pill?: string) => Array.from(editor.children, (line) => lineText(line, pill)).join("\n");
const isEditor = (field: DomElement) => !field.matches("textarea");
const textOf = (field: Field) => (isEditor(field) ? editorText(field) : field.value);
/** The prompt's text around the selection, pills as U+FFFC so a file's own "@" isn't read as one being typed; null without a selection in it. */
function caretOf(field: Field): { text: string; start: number; end: number } | null {
  if (!isEditor(field)) return field.selectionStart === null ? null : { text: field.value, start: field.selectionStart, end: field.selectionEnd ?? field.selectionStart };
  const selection = getSelection();
  const range = selection?.rangeCount ? selection.getRangeAt(0) : null;
  if (!range || !field.contains(range.startContainer) || !field.contains(range.endContainer)) return null;
  const upTo = (node: unknown, offset: number) => {
    const before = document.createRange();
    before.setStart(field, 0);
    before.setEnd(node, offset);
    return editorText(before.cloneContents(), "\uFFFC").length;
  };
  return { text: editorText(field, "\uFFFC"), start: upTo(range.startContainer, range.startOffset), end: upTo(range.endContainer, range.endOffset) };
}

// Each composer's handle by its root element. Paseo's composers({ focused }) only covers running agents, so a hidden composer item
// (ComposerBridge, in every composer, drafts included) registers the handle it gets from useComposer() here.
const byRoot = new WeakMap<DomElement, unknown>();

/** Ties a composer item's rendered node to its composer. Call on every render (the handle changes); returns cleanup. */
export function bridgeComposer(node: unknown, composer: unknown) {
  if (Platform.OS !== "web") return () => {};
  const root = (node as DomElement | null)?.closest?.(ROOT);
  if (!root) return () => {};
  byRoot.set(root, composer);
  return () => void (byRoot.get(root) === composer && byRoot.delete(root));
}
const composerOf = (el: DomElement | null | undefined) => {
  const root = el?.closest?.(ROOT);
  return root ? byRoot.get(root) : undefined;
};
// Paseo's @ list: its card holds the file rows, each a Pressable with an aria-label. Its list is inverted, so the DOM has the best match first.
const CARD = `${SLASH} > div`;
// Paseo's own rows only, never ours: the section sits in the same card.
const PASEO_ROW = ":scope > :not([data-cp-mention-group]) [aria-label]";
const PASEO_LOADING = '[data-testid="composer-autocomplete-loading"]';
// Paseo fetches up to 50 files; with our agents and models that's a list to scroll.
const SHOWN = 60;
// "@" at the start or after a space, then the query up to the caret.
const TOKEN = /(?:^|\s)@([^\s@\uFFFC]{0,40})$/;

// Lucide's messages-square for agents; a model shows its provider's icon.
const AGENT_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 9a2 2 0 0 1-2 2H6l-4 4V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2z"/><path d="M18 9h2a2 2 0 0 1 2 2v11l-4-4h-6a2 2 0 0 1-2-2v-1"/></svg>';
type Row =
  | { kind: MentionPick<unknown>["sourceId"]; label: string; item: PluginAttachmentItem }
  | { kind: "file"; label: string; icon: string; el: DomElement };
// A file gets Pierre's icon for its type; a folder (no extension, no known name) keeps Paseo's.
const fileRowIcon = (row: Extract<Row, { kind: "file" }>) => {
  const name = row.label.split("/").pop()!;
  const token = fileIcon(name);
  return token !== "default" || /.\.[^.]+$/.test(name) ? `<i data-cp-ft="${token}"></i>` : row.icon;
};
const iconOf = (row: Row) => (row.kind === "file" ? fileRowIcon(row) : row.kind === "agents" ? AGENT_ICON : (PROVIDER_ICONS[row.item.id.split("/")[0]!] ?? BOT_ICON));
// What Paseo puts on a drag from its file tree.
const WORKSPACE_FILE = "application/x-paseo-workspace-file+json";
const IMAGE_PILL = '[data-testid="composer-image-attachment-pill"]';
// Paseo 0.22 draws the attachments as chips on one line; when they don't fit, a summary takes their place and the chips stay, unseen
// and without their testIDs.
const LINE = '[data-testid="attachment-line"]';
const FOLDED_CHIP = `${LINE} > [aria-hidden="true"] > *`;
const inTray = (el: DomElement) => el.matches(IMAGE_PILL) || !!el.closest(LINE) || !!el.querySelector(`${IMAGE_PILL}, ${LINE}`);
// The image types Paseo attaches as images (others become file attachments).
const RASTER = /^image\/(png|jpe?g|gif|webp)$/;

const CSS = `
button[data-cp-stash] { position: relative; width: 26px !important; min-width: 26px !important; height: 26px !important; padding: 0 !important; border-radius: 8px !important; justify-content: center !important; overflow: visible !important; }
button[data-cp-stash] > div > :not(:first-child) { display: none !important; }
/* Inside the button's corner: Paseo's toolbar clips anything past the buttons' height. */
button[data-cp-stash-count]::after { content: attr(data-cp-stash-count); position: absolute; top: 0; right: 0; min-width: 13px; height: 13px; padding: 0 3px; box-sizing: border-box; border-radius: 7px; box-shadow: 0 0 0 1.5px var(--cp-raised, var(--colors-surface1)); background-color: var(--colors-surface2); color: var(--cp-fg, var(--colors-foreground)); font-size: 9px; font-weight: 600; line-height: 13px; text-align: center; font-variant-numeric: tabular-nums; pointer-events: none; }
[data-cp-mention] { position: fixed; z-index: 10000; box-sizing: border-box; display: flex; flex-direction: column; max-height: 420px; padding: 0 4px; border: 1px solid var(--cp-rule, var(--colors-border)); border-radius: 16px; background-color: var(--cp-raised, var(--colors-surface1)); box-shadow: 0 10px 28px rgba(0, 0, 0, 0.35); overflow: hidden; }
@supports (corner-shape: squircle) { [data-cp-mention] { border-radius: 28px; corner-shape: squircle; } }
[data-cp-mention-host] { max-height: 420px !important; }
/* Paseo's own list stays laid out, unseen: hidden with display none its virtualized list would only ever draw its first rows. */
[data-cp-mention-host] { position: relative !important; }
[data-cp-mention-host] > :not([data-cp-mention-group]) { position: absolute !important; left: 0 !important; right: 0 !important; bottom: 0 !important; visibility: hidden !important; pointer-events: none !important; }
[data-cp-mention-host][data-cp-mention-dismissed] { display: none !important; }
/* Best match first in the DOM, drawn bottom up: a reversed column also opens scrolled to its end. */
[data-cp-mention-group] { display: flex; flex-direction: column-reverse; flex: 0 1 auto; min-height: 0; overflow-y: auto; padding: 4px 0; font-size: 13px; color: var(--cp-fg, var(--colors-foreground)); }
[data-cp-mention-group] > button { all: unset; box-sizing: border-box; display: flex; flex-shrink: 0; align-items: center; gap: 8px; min-height: 32px; padding: 0 10px; border-radius: 11px; cursor: pointer; }
@supports (corner-shape: squircle) { [data-cp-mention-group] > button { border-radius: 18px; corner-shape: squircle; } }
[data-cp-mention-group] > button:hover, [data-cp-mention-group] > button[data-cp-active] { background-color: var(--colors-surface2); }
[data-cp-mention-group] svg { flex-shrink: 0; width: 14px; height: 14px; margin: 0 1px; color: var(--cp-muted, var(--colors-foreground-muted)); }
[data-cp-mention-group] b { flex-shrink: 0; max-width: 60%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500; }
[data-cp-mention-group] > p { margin: 0; padding: 8px 10px; font-size: 13px; color: var(--cp-muted, var(--colors-foreground-muted)); }
[data-cp-mention-group] small { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; color: var(--cp-muted, var(--colors-foreground-muted)); }
`;

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c);

/**
 * Returns cleanup. `search` answers a query; `pick` attaches the choice and rewrites the typed token; `stash` runs Cmd/Ctrl+S.
 * While agents or models match, the rows replace Paseo's @ list in its own card: Paseo's files, those agents and models in one list,
 * best match nearest the composer like Paseo's. A file is still picked by Paseo (its hidden row is clicked), so it inserts as Paseo does.
 */
export function composerMentions<Composer>(callbacks: { on(feature: "mentions" | "stash" | "fileRefs"): boolean; search(query: string): Promise<MentionResults>; pick(pick: MentionPick<Composer>): void; stash(composer: Composer, node: DomElement): void }) {
  if (Platform.OS !== "web" || typeof document === "undefined") return () => {};
  const doc = document as unknown as Doc;
  const style = document.createElement("style");
  style.textContent = CSS;
  document.head.appendChild(style);

  // The rows live in one section: in Paseo's @ card while it's open, else in a popup of our own above the composer.
  const section = document.createElement("div") as El;
  section.setAttribute("data-cp-mention-group", "");
  section.setAttribute("role", "listbox");
  // Keep the caret in the composer: a press would otherwise blur it before the pick.
  (section as unknown as Doc).addEventListener("mousedown", (e) => e.preventDefault());
  section.addEventListener("click", (e) => {
    const i = (e.target as DomElement | null)?.closest?.("[data-i]")?.getAttribute("data-i");
    if (i != null) choose(Number(i));
  });
  let popup: DomElement | undefined;
  let host: DomElement | undefined;
  let field: Field | undefined;
  let token: { start: number; end: number; query: string } | undefined;
  // Our matches, and the merged rows on screen (best first; drawn bottom up).
  let ours: Row[] = [];
  let rows: Row[] = [];
  let filesShown = "";
  // The highlighted row's index. Until the arrows move it, it's the best match.
  let active = 0;
  let moved = false;
  let timer: number | undefined;
  let asked = 0;
  // Our search for the current token hasn't answered yet.
  let pending = false;
  // Escape closes the list for the @ token it was pressed in (Paseo's card too, which has no Escape for files) until the caret leaves it.
  let dismissed: number | undefined;
  // Paseo's Escape interrupts the running agent unless a Popover API layer is open (its way to let plugin panels close on Escape).
  // An empty one stays open while an @ list shows, so Escape only closes the list.
  const guard = document.createElement("div") as El & { showPopover(): void; hidePopover(): void };
  guard.setAttribute("popover", "manual");
  guard.setAttribute("aria-hidden", "true");
  guard.setAttribute("style", "width: 0; height: 0; margin: 0; padding: 0; border: 0; opacity: 0; pointer-events: none;");
  doc.body.appendChild(guard);
  const guardEscape = () => {
    const listed = token !== undefined && dismissed === undefined && (rows.length > 0 || !!document.querySelector(CARD));
    if (listed !== guard.matches(":popover-open")) (listed ? guard.showPopover() : guard.hidePopover());
  };
  const markDismissed = () => {
    const card = document.querySelector(CARD);
    for (const el of Array.from(document.querySelectorAll("[data-cp-mention-dismissed]"))) if (el !== card || dismissed === undefined) el.removeAttribute("data-cp-mention-dismissed");
    if (card && dismissed !== undefined) card.setAttribute("data-cp-mention-host", ""), card.setAttribute("data-cp-mention-dismissed", "");
    guardEscape();
    follow();
  };

  // Paseo's current files. While it searches for the new query it shows a spinner instead: keep the last ones until results land,
  // so the list doesn't empty and refill on every keystroke.
  let files: Row[] = [];
  const paseoFiles = (): Row[] => {
    if (!host) return [];
    if (host.querySelector(PASEO_LOADING)) return files;
    return Array.from(host.querySelectorAll(PASEO_ROW)).map((el) => ({ kind: "file" as const, label: el.getAttribute("aria-label") ?? "", icon: el.querySelector("svg")?.outerHTML ?? "", el }));
  };
  // What the list last drew of Paseo's side: its files, and whether it was still searching.
  // Labels only: this runs on every DOM change while a list is open.
  const filesState = () => {
    if (!host) return "";
    if (host.querySelector(PASEO_LOADING)) return `…${files.map((row) => row.label).join("\n")}`;
    return Array.from(host.querySelectorAll(PASEO_ROW), (el) => el.getAttribute("aria-label") ?? "").join("\n");
  };
  const keyOf = (row: Row | undefined) => (row ? `${row.kind}:${row.label}` : "");
  const highlight = () => {
    for (const el of Array.from(section.querySelectorAll("[data-cp-active]"))) el.removeAttribute("data-cp-active");
    const el = section.querySelector(`[data-i="${active}"]`) as El | null;
    el?.setAttribute("data-cp-active", "");
    el?.scrollIntoView({ block: "nearest" });
  };
  const render = () => {
    files = paseoFiles();
    filesShown = filesState();
    const kept = moved ? keyOf(rows[active]) : "";
    const query = token?.query ?? "";
    // Ties keep Paseo's order for files, then ours (agents by recency, then models).
    rows = [...files, ...ours]
      .map((row, i) => [mentionRank(query, row.label), i, row] as const)
      .sort((a, b) => a[0] - b[0] || a[1] - b[1])
      .slice(0, SHOWN)
      .map(([, , row]) => row);
    section.innerHTML = rows.length
      ? rows.map((row, i) => `<button type="button" role="option" data-i="${i}">${iconOf(row)}<b>${esc(row.label)}</b>${row.kind === "file" ? "" : `<small>${esc(row.item.subtitle ?? "")}</small>`}</button>`).join("")
      : `<p>${esc(t(pending || host?.querySelector(PASEO_LOADING) ? "composer.searching" : "composer.noMatches"))}</p>`;
    // The highlight stays on the row the arrows reached when the list refills around it.
    const at = kept ? rows.findIndex((row) => keyOf(row) === kept) : -1;
    moved = at >= 0;
    active = Math.max(at, 0);
    highlight();
  };
  const boxOf = (el: Field) => el.closest('[data-cp-part="composer"]') ?? el.closest(ROOT) ?? el;
  // The popup follows the composer as it grows or the window resizes; measured then, not on every DOM change.
  const resize = new ResizeObserver(() => place());
  const place = () => {
    if (!popup || !field) return;
    const box = boxOf(field).getBoundingClientRect();
    popup.style.setProperty("left", `${Math.round(box.left)}px`);
    // Where Paseo puts its card (the composer's width, 12px above it), so the list doesn't jump when Paseo's card comes or goes.
    popup.style.setProperty("width", `${Math.round(box.width)}px`);
    popup.style.setProperty("bottom", `${Math.round(innerHeight - box.top + 12)}px`);
  };
  // Once open, the list stays ours for the whole @ token, files only included: handing the card back to Paseo whenever no agent or
  // model matched swapped two lists in and out while typing. Without Paseo's card there are no files, so our popup needs matches.
  const mount = (force = false) => {
    const card = token ? (document.querySelector(CARD) as El | null) : null;
    if (!card && !ours.length) return unmount();
    if (card !== host) host?.removeAttribute("data-cp-mention-host");
    host = card ?? undefined;
    if (card) {
      popup?.remove();
      popup = undefined;
      resize.disconnect();
      card.setAttribute("data-cp-mention-host", "");
      if (card.firstElementChild !== section) card.prepend(section);
    } else {
      if (!popup) {
        popup = document.createElement("div");
        popup.setAttribute("data-cp-mention", "");
        // The popup sits outside #root, where Paseo sets its UI font.
        if (field) popup.style.setProperty("font-family", getComputedStyle(field).fontFamily);
        doc.body.appendChild(popup);
        if (field) resize.observe(boxOf(field));
        place();
      }
      if (section.parentElement !== popup) popup.appendChild(section);
    }
    // Paseo's files arrive and change on their own schedule.
    if (force || filesState() !== filesShown || !section.firstElementChild) render();
  };
  const unmount = () => {
    section.remove();
    popup?.remove();
    popup = undefined;
    resize.disconnect();
    host?.removeAttribute("data-cp-mention-host");
    host = undefined;
  };
  // Paseo opens, refills and closes its card on its own schedule; follow it while an @ token is open. Observer callbacks run before
  // the browser paints, so Paseo's own list never shows for a frame.
  const observer = new MutationObserver((records: Array<{ target: unknown }>) => {
    if (token === undefined && dismissed === undefined) return;
    // Our own redraws aren't news: following them could feed the list back into itself (#89).
    if (records.every((r) => !!(r.target as DomElement).closest?.("[data-cp-mention-group], [data-cp-mention]"))) return;
    if (dismissed !== undefined) markDismissed();
    else mount();
    guardEscape();
  });
  // Connected only while an @ token is open or dismissed: otherwise every streamed token would queue records for it.
  let observing = false;
  function follow() {
    const on = token !== undefined || dismissed !== undefined;
    if (on === observing) return;
    observing = on;
    if (on) observer.observe(doc.body, { childList: true, subtree: true });
    else observer.disconnect();
  }

  const hide = () => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
    pending = false;
    token = undefined;
    ours = [];
    rows = [];
    files = [];
    filesShown = "";
    moved = false;
    section.innerHTML = "";
    unmount();
    guardEscape();
    follow();
  };
  const choose = (i: number) => {
    const row = rows[i];
    const composer = composerOf(field) as Composer | undefined;
    if (!row || !token || !composer) return hide();
    if (row.kind === "file") {
      // Paseo inserts its own file mention; its row may have re-rendered since.
      const el = row.el.isConnected ? row.el : host?.querySelector(`:scope > :not([data-cp-mention-group]) [aria-label="${row.label.replace(/["\\]/g, "\\$&")}"]`);
      el?.click();
    } else callbacks.pick({ sourceId: row.kind, item: row.item, composer, start: token.start, end: token.end });
    hide();
  };

  const read = () => {
    if (!callbacks.on("mentions")) return token === undefined && dismissed === undefined ? undefined : hide();
    const at = field && caretOf(field);
    if (!at || at.start !== at.end) return hide();
    const caret = at.start;
    const match = TOKEN.exec(at.text.slice(0, caret));
    const query = match?.[1] ?? "";
    const next = { start: caret - query.length - 1, end: caret, query };
    if (match && next.start === dismissed) return;
    if (dismissed !== undefined) {
      dismissed = undefined;
      markDismissed();
    }
    if (!match) return hide();
    if (token && token.query === query && token.start === next.start) return;
    token = next;
    follow();
    if (timer !== undefined) clearTimeout(timer);
    const ask = ++asked;
    pending = true;
    timer = setTimeout(() => {
      callbacks.search(query).then(
        ({ agents, models }) => {
          if (ask !== asked || !token) return;
          pending = false;
          ours = [...agents.map((item) => ({ kind: "agents" as const, label: item.title, item })), ...models.map((item) => ({ kind: "models" as const, label: item.title, item }))];
          mount(true);
        },
        (error: unknown) => console.warn("[chat-polish] @ search failed", error),
      );
    }, 120);
  };

  const onInput = (e: Ev) => {
    const target = e.target as DomElement | null;
    if (!target?.matches?.(FIELD)) return;
    field = target as Field;
    read();
  };
  const onKey = (e: Ev) => {
    const target = e.target as DomElement | null;
    if (!target?.matches?.(FIELD) || e.isComposing) return;
    if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key?.toLowerCase() === "s" && callbacks.on("stash")) {
      const composer = composerOf(target) as Composer | undefined;
      if (!composer) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      hide();
      callbacks.stash(composer, target);
      return;
    }
    if (e.key === "Escape" && token && (rows.length || document.querySelector(CARD))) {
      dismissed = token.start;
      hide();
      markDismissed();
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
    // After Escape Paseo still holds its (hidden) file list and would take Enter, Tab and the arrows: keep them from it. The arrows and
    // a new-line Enter then act natively; a send Enter presses the composer's send button, its last button.
    if (dismissed !== undefined && ["Enter", "Tab", "ArrowUp", "ArrowDown"].includes(e.key ?? "")) {
      e.stopImmediatePropagation();
      const mod = !!(e.metaKey || e.ctrlKey);
      const sends = e.key === "Enter" && !e.shiftKey && !e.altKey && mod === (readHostAppearance().sendShortcut === "mod-enter");
      // Without its keydown the editor takes the browser's own line break for a bare Enter, which picks a file or sends.
      const breaks = e.key === "Enter" && !sends && isEditor(target);
      if (e.key === "Tab" || sends || breaks) e.preventDefault();
      if (breaks) (composerOf(target) as { insertText(text: string): void } | undefined)?.insertText("\n");
      if (sends) Array.from(target.closest(ROOT)?.querySelectorAll('[role="button"]') ?? []).pop()?.click();
      return;
    }
    // With our rows up, the keys are ours.
    if (!rows.length || !section.isConnected) return;

    // Drawn bottom up: ArrowUp moves away from the best match.
    const move = e.key === "ArrowUp" ? 1 : e.key === "ArrowDown" ? -1 : 0;
    if (move) {
      active = (active + move + rows.length) % rows.length;
      moved = true;
      highlight();
    } else if ((e.key === "Enter" || e.key === "Tab") && !e.shiftKey) {
      choose(active);
    } else return;
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  // Moving the caret out of the token (arrows, clicks) closes the rows.
  const onCaret = (e: Ev) => {
    // The editor applies some edits itself (Shift+Enter, a pill deleted), with no input event.
    const target = (e.target as DomElement | null)?.closest?.(FIELD);
    if (target && (ours.length || (token && isEditor(target)))) read();
  };
  // Paseo keeps its @ card open when the composer loses focus, so rows inside it stay too (else Paseo's own list would show through);
  // our own popup closes.
  const onBlur = (e: Ev) => void ((e.target as DomElement | null)?.matches?.(FIELD) && setTimeout(() => field && !host && document.querySelector(":focus") !== field && hide(), 0));
  // Dropping files on a composer (or pasting images into it) also names them at the caret, as Claude Code does with [Image #1]:
  // "check [#1 login.png], then [#2 đá.jpeg]". Paseo attaches them as usual; it sends images in order without their
  // names, so an image reference carries its number. Numbers count the images already attached.
  const onFiles = (e: Ev) => {
    // A paste of the plugin's own (a stash's images coming back) already has its references in the prompt.
    if (e.isTrusted === false || !callbacks.on("fileRefs")) return;
    const data = e.type === "drop" ? e.dataTransfer : e.clipboardData;
    const root = rootNear(e.target as DomElement | null);
    const composer = root && (byRoot.get(root) as Composer | undefined);
    const field = fieldOf(root);
    if (!data || !composer || !field) return;
    let images = imagePills(root!).length;
    // Each reference with whether Paseo surely attaches its file.
    const refs: Array<[string, boolean]> = [];
    if (e.type === "drop") {
      try {
        const file = (JSON.parse(data.getData?.(WORKSPACE_FILE) || "null") as { attachment?: { path?: string; selection?: { kind: string; startLine?: number; endLine?: number } } } | null)?.attachment;
        const range = file?.selection?.kind === "line_range" ? `:${file.selection.startLine}-${file.selection.endLine}` : "";
        if (file?.path) refs.push([attachmentRef({ name: file.path + range }), true]);
      } catch {
        // Not a drag from Paseo's file tree.
      }
    }
    for (const file of Array.from(data.files ?? [])) {
      const image = RASTER.test(file.type);
      refs.push([attachmentRef({ name: file.name, image: image ? ++images : undefined }), image || e.type === "drop"]);
    }
    if (!refs.length) return;
    const text = textOf(field);
    const at = caretOf(field) ?? { text, start: text.length, end: text.length };
    // A space on either side, unless one is already there.
    const space = (char: string | undefined) => (char && !/\s/.test(char) ? " " : "");
    const before = space(at.text[at.start - 1]);
    const after = space(at.text[at.end] ?? "x");
    // Runs after Paseo's own paste listener. Paseo 0.19 on the web attaches every pasted file and then cancels the paste; desktop and
    // older versions attach pasted images only.
    setTimeout(() => {
      const picked = refs.filter(([, sure]) => sure || e.defaultPrevented).map(([ref]) => ref);
      if (picked.length) (composer as unknown as { insertText(text: string): void }).insertText(`${before}${picked.join(" ")}${after}`);
    }, 0);
  };
  const events: Array<[string, (e: Ev) => void]> = [["input", onInput], ["keydown", onKey], ["keyup", onCaret], ["mouseup", onCaret], ["focusout", onBlur], ["scroll", () => place()], ["drop", onFiles], ["paste", onFiles]];
  for (const [type, l] of events) doc.addEventListener(type, l, true);

  // Removing an image takes its references out of the prompt and renumbers the later ones ([#3 …] becomes [#2 …]), so
  // each still names the image Paseo sends at that place. Each composer's images are kept in order to tell which one went.
  let pills = new WeakMap<DomElement, unknown[]>();
  const readPills = (root: DomElement) => {
    const before = pills.get(root) ?? [];
    const now = imagePills(root).map(imageId);
    pills.set(root, now);
    imageListeners.forEach((listener) => listener());
    // Exactly one gone, from a composer still on screen: a removal, not a send clearing the tray or a tab closing.
    const gone = before.filter((id) => !now.includes(id));
    const composer = byRoot.get(root) as { setPrompt(text: string): void } | undefined;
    const field = fieldOf(root);
    if (gone.length !== 1 || now.length !== before.length - 1 || !root.isConnected || !composer || !field || !callbacks.on("fileRefs")) return;
    // The text on screen, not the handle's prompt: that is a snapshot from the last render, and after a send (a queued one too)
    // it still holds the sent text, which would come back.
    const text = textOf(field);
    const next = dropImageRef(text, before.indexOf(gone[0]) + 1);
    if (next !== text) composer.setPrompt(next);
  };
  const unwatch = watchDom(
    {
      added: (roots) => {
        for (const added of roots) {
          const root = added.closest(ROOT) ?? (added.querySelector(IMAGE_PILL) ? added.querySelector(ROOT) : null);
          if (root && (inTray(added) || !pills.has(root))) readPills(root);
        }
      },
      removed: (nodes) => {
        for (const { el, from } of nodes) {
          const root = from.closest(ROOT);
          if (root && pills.has(root) && (from.closest(LINE) || inTray(el))) readPills(root);
        }
      },
    },
    () => (pills = new WeakMap()),
  );
  return () => {
    unwatch();
    for (const [type, l] of events) doc.removeEventListener(type, l, true);
    if (timer !== undefined) clearTimeout(timer);
    observer.disconnect();
    hide();
    guard.remove();
    style.remove();
  };
}

/**
 * Draws the stash's controls like the toolbar's icon buttons (Paseo draws a plugin's Action round and its Combobox as a labelled pill),
 * the restore one with the stashed count as a badge. `node` is a hidden marker rendered just before it; returns cleanup.
 */
export function markStashTrigger(node: unknown, count?: number) {
  if (Platform.OS !== "web") return () => {};
  const next = (node as DomElement | null)?.nextElementSibling;
  const trigger = next?.matches("button") ? next : next?.querySelector("button");
  if (!trigger) return () => {};
  trigger.setAttribute("data-cp-stash", "");
  if (count) trigger.setAttribute("data-cp-stash-count", String(count));
  return () => (trigger.removeAttribute("data-cp-stash"), trigger.removeAttribute("data-cp-stash-count"));
}

// Paseo attaches images only from its own pickers, drops and pastes, and lets plugins neither read nor add them: the stash reads them
// from their previews, removes them with their pills' remove buttons, and gives them back as a paste.
type Web = typeof globalThis & {
  DataTransfer: new () => { items: { add(file: unknown): void } };
  ClipboardEvent: new (type: string, init: { clipboardData: unknown; bubbles: boolean; cancelable: boolean }) => unknown;
};
type Entry = { key: string; kind: { type: string } };
type Fiber = { memoizedProps?: { entry?: Entry } | null; return?: Fiber | null };
/**
 * What Paseo 0.22 draws a chip from. shortcut: reads React internals, as nothing in the DOM tells a folded image chip from a file's or
 * keeps an image's identity when Paseo redraws the chips (at every step between one and two attachments); drop once plugins can read
 * a composer's images.
 */
function chipEntry(chip: DomElement): Entry | undefined {
  const key = Object.keys(chip).find((k) => k.startsWith("__reactFiber$"));
  let fiber = key ? (chip as unknown as Record<string, Fiber | null | undefined>)[key] : undefined;
  for (let i = 0; fiber && i < 12; fiber = fiber.return, i++) if (fiber.memoizedProps?.entry?.key) return fiber.memoizedProps.entry;
}
const imagePills = (root: DomElement) => {
  const folded = Array.from(root.querySelectorAll(FOLDED_CHIP));
  return folded.length ? folded.filter((chip) => chipEntry(chip)?.kind?.type === "image") : Array.from(root.querySelectorAll(IMAGE_PILL));
};
// The same for an image before and after its pill is redrawn; up to Paseo 0.21 a pill lasts as long as its image.
const imageId = (pill: DomElement): unknown => chipEntry(pill)?.key ?? pill;
// Inside the chip from Paseo 0.22, right after the pill before.
const removeButton = (pill: DomElement) => (pill.closest(LINE) ? pill.lastElementChild : pill.nextElementSibling);
// Told whenever a composer's images change (composerMentions watches the pills), for the stash control to count them.
const imageListeners = new Set<() => void>();
export const subscribeComposerImages = (listener: () => void) => (imageListeners.add(listener), () => void imageListeners.delete(listener));
// Until the composer shows `count` images, as long as `ms`.
async function imagesReach(root: DomElement, count: number, ms = 3000) {
  for (let waited = 0; waited < ms; waited += 50) {
    if (imagePills(root).length === count) return true;
    await new Promise<void>((resolve) => setTimeout(resolve, 50));
  }
  return false;
}
const base64 = async (blob: Blob) => {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
};
const rootOf = (node: unknown) => (Platform.OS === "web" ? rootNear(node as DomElement | null) : null);

type Img = { naturalWidth: number; naturalHeight: number };
type Canvas = { width: number; height: number; getContext(kind: "2d"): { drawImage(img: unknown, x: number, y: number): void } | null; toBlob(done: (blob: Blob | null) => void, type: string): void };
// A preview fetch can't read (the desktop app may show a file URL): the loaded <img> drawn to a canvas, as PNG.
async function drawn(el: DomElement | null): Promise<Blob> {
  const img = el as unknown as Img | null;
  if (!img?.naturalWidth) throw new Error("preview not readable");
  const canvas = document.createElement("canvas") as unknown as Canvas;
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  canvas.getContext("2d")?.drawImage(img, 0, 0);
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("preview not readable"))), "image/png"));
}

/** How many images Paseo shows in the composer `node` is in. */
export const composerImageCount = (node: unknown) => {
  const root = rootOf(node);
  return root ? imagePills(root).length : 0;
};

/**
 * The images in the composer `node` is in, named after the prompt's [#N name] references; null when one can't be read (its preview
 * still not loaded after a second, say).
 */
export async function readComposerImages(node: unknown, prompt: string): Promise<StashImage[] | null> {
  const root = rootOf(node);
  if (!root) return [];
  const names = new Map(Array.from(prompt.matchAll(/\[#(\d+) ([^\]\n]+)\]/g), (m) => [Number(m[1]), m[2]!]));
  try {
    return await Promise.all(
      imagePills(root).map(async (pill, i) => {
        // React Native Web draws an image as a background, with an <img> beside it once loaded.
        const preview = () => pill.querySelector("img")?.getAttribute("src") ?? /url\("?([^")]+)"?\)/.exec(pill.querySelector('[style*="background-image"]')?.getAttribute("style") ?? "")?.[1];
        // Paseo 0.22 loads the previews again whenever it redraws the chips, so one just attached can take a moment.
        for (let waited = 0; !preview() && waited < 1000; waited += 50) await new Promise<void>((resolve) => setTimeout(resolve, 50));
        const src = preview();
        if (!src) throw new Error("preview not loaded");
        const blob = await fetch(src).then((response) => response.blob(), () => drawn(pill.querySelector("img")));
        const type = blob.type || "image/png";
        return { name: names.get(i + 1) ?? `image-${i + 1}.${type.split("/")[1]}`, type, data: await base64(blob) };
      }),
    );
  } catch (error) {
    console.warn("[chat-polish] Couldn't read an attached image; images stay in the composer", error);
    return null;
  }
}

/** Removes the images from the composer `node` is in, last first, one per render (each remove button removes by its index). */
export async function removeComposerImages(node: unknown) {
  const root = rootOf(node);
  if (!root) return;
  for (let left = imagePills(root).length; left > 0; left--) {
    const pill = imagePills(root)[left - 1];
    if (pill) removeButton(pill)?.click();
    if (!(await imagesReach(root, left - 1))) return;
  }
}

/** Attaches `images` to the composer `node` is in, as a paste would; resolves once Paseo shows them (false if it doesn't). */
export async function addComposerImages(node: unknown, images: StashImage[]) {
  if (!images.length) return true;
  const root = rootOf(node);
  const field = fieldOf(root);
  if (!root || !field) return false;
  const web = globalThis as Web;
  const transfer = new web.DataTransfer();
  for (const { name, type, data } of images) transfer.items.add(new File([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], name, { type }));
  const before = imagePills(root).length;
  (field as unknown as { dispatchEvent(event: unknown): void }).dispatchEvent(new web.ClipboardEvent("paste", { clipboardData: transfer, bubbles: true, cancelable: true }));
  return imagesReach(root, before + images.length);
}

/** The composer root `el` is in, or else the one in the nearest ancestor that holds one (a reply's pane, a drop zone). */
function rootNear(el: DomElement | null | undefined): DomElement | null {
  const own = el?.closest?.(ROOT);
  if (own) return own;
  for (let node = el ?? null; node; node = node.parentElement) {
    const root = node.querySelector?.(ROOT);
    if (root) return root;
  }
  return null;
}

/** The composer of the pane that holds `el` (a reply): the nearest ancestor with a composer in it. */
export function composerNear<Composer>(el: DomElement): Composer | undefined {
  const root = rootNear(el);
  return root ? (byRoot.get(root) as Composer | undefined) : undefined;
}
