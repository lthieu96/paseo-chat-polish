// The window chrome around the chat (left sidebar, workspace header and tabs, Explorer): its restyle (Prefs.windowStyle) and the tags it keys on.
import { Platform } from "react-native";
import { within, type ComputedStyle, type DomElement, type WebDocument } from "./dom";

declare const document: WebDocument;
declare function getComputedStyle(el: DomElement): ComputedStyle;

const WIN = "data-cp-win";
const CLEAR = "rgba(0, 0, 0, 0)";

// [element found, element it tags, part]. Paseo marks these only through a child or a fixed nesting, so they are tagged rather than
// picked with :has() or descendant selectors keyed on testIDs (see selectors.ts).
const PARTS: Array<[string, (el: DomElement) => DomElement | null | undefined, string]> = [
  ['[data-testid="sidebar-footer"]', (el) => el.parentElement, "left"],
  // Its wrapper, a stacking context below the main area's: raised so the resize handle's half over the gap gets the pointer.
  ['[data-testid="sidebar-footer"]', (el) => el.parentElement?.parentElement, "left-wrap"],
  // Paseo 0.18 slides the sidebar inside two overflow: hidden boxes in a column of its own, which clipped that half and put it under the main area.
  // Tagged only where that nesting is found, so older layouts keep theirs.
  ['[data-testid="sidebar-footer"]', (el) => clipAt(el, 3), "left-clip"],
  ['[data-testid="sidebar-footer"]', (el) => clipAt(el, 4), "left-clip"],
  // Paseo 0.22 nests them one deeper, and names the column.
  ['[data-testid="sidebar-footer"]', (el) => clipAt(el, 5), "left-clip"],
  ['[data-testid="sidebar-footer"]', (el) => el.closest('[data-testid="leading-region-slot"]') ?? (clipAt(el, 3) ? up(el, 5) : null), "left-col"],
  // The block of New workspace, History, Search… with the rule under it (Paseo 0.20 draws them as labelled rows).
  ['[data-testid="sidebar-global-new-workspace"]', (el) => (el.textContent?.trim() ? el.parentElement?.parentElement?.parentElement : null), "nav"],
  // Paseo 0.21 moves Search and New workspace into the sidebar's top bar as icon buttons, on the window buttons' line.
  // A copy of the plugin from before 0.21.2 tagged the top bar as the nav block; its rule stayed under the buttons until a reload.
  ['[data-testid="sidebar-global-new-workspace"]', (el) => {
    if (el.textContent?.trim()) return null;
    const stale = up(el, 3);
    if (stale?.getAttribute(WIN) === "nav") stale.removeAttribute(WIN);
    return el.parentElement;
  }, "topbar"],
  ['[data-testid="sidebar-display-preferences-menu"]', (el) => el.parentElement?.parentElement?.parentElement?.firstElementChild, "ws-label"],
  // A workspace row's title. The display preferences menu's "title source" options share the prefix.
  ['[data-testid^="sidebar-workspace-title-"]:not([data-testid^="sidebar-workspace-title-source"])', (el) => el, "ws-title"],
  // Desktop: with the Explorer closed, its toggle sits in a titlebar slot (absolute, pointer-events none) positioned against the window, not the
  // panel. With the Explorer open the same testID is a plain button in the Explorer, which has no such ancestor.
  ['[data-testid="workspace-explorer-toggle"]', (el) => {
    for (let a = el.parentElement, depth = 0; a && depth < 3; a = a.parentElement, depth++) {
      const c = getComputedStyle(a);
      if (c.position === "absolute" && c.pointerEvents === "none") return a;
    }
  }, "titlebar"],
];

function up(el: DomElement, levels: number) {
  let a: DomElement | null | undefined = el;
  for (let i = 0; i < levels && a; i++) a = a.parentElement;
  return a;
}
// The ancestor that many levels up if it clips (or was already tagged, since the restyle then makes it overflow).
function clipAt(el: DomElement, levels: number) {
  const a = up(el, levels);
  return a && (a.getAttribute(WIN) === "left-clip" || getComputedStyle(a).overflow === "hidden") ? a : null;
}

const EXPLORER = '[data-testid="workspace-explorer-sidebar"]';
const REPO = '[data-testid="changes-repository-header"]';
const DECK = '[data-testid^="workspace-deck-entry-"]';

/**
 * Tags the row that takes floating's right inset: the one holding the panel and its workspace's Explorer (the gap to the Explorer
 * lives inside the Explorer, see WINDOW_CSS), or the panel's parent where there is no Explorer (Settings, or before it mounts).
 */
function findRow(panel: DomElement) {
  const explorer = panel.closest(DECK)?.querySelector(EXPLORER);
  let row = panel.parentElement;
  if (explorer) while (row && !row.querySelector(EXPLORER)) row = row.parentElement;
  // A plugin screen (the dashboard) wraps its panel in a display: contents div, which can't take padding.
  else while (row && getComputedStyle(row).display === "contents") row = row.parentElement;
  return row;
}

/** The main area a header sits on: its parent, or on a workspace the pane above that (Paseo 0.16 wraps the header and tab row). */
function panelOf(header: DomElement) {
  const deck = header.closest(DECK);
  if (!deck) return header.parentElement;
  // While a workspace opens, Paseo 0.23 draws the header in a slot of its own above the body, then moves it into the pane. Framing the
  // slot left an empty frame there that pushed the pane down, so take the column that holds both.
  let el = header.parentElement;
  while (el && el !== deck && el.children.length === 1) el = el.parentElement;
  return el && el !== deck && el !== header.parentElement ? el : header.parentElement?.parentElement;
}

function setRow(panel: DomElement, row: DomElement | null) {
  const old = (panel.closest(DECK) ?? panel.parentElement?.parentElement)?.querySelector(`[${WIN}="row"]`);
  if (old && old !== row) old.removeAttribute(WIN);
  if (row && row.getAttribute(WIN) !== "row") row.setAttribute(WIN, "row");
}

const inFlowChild = (el: DomElement) => Array.from(el.children).find((c) => getComputedStyle(c).position !== "absolute") ?? null;
const set = (el: DomElement, name: string, value: string) => el.getAttribute(name) !== value && el.setAttribute(name, value);

// The window style tagWindow last saw; a switch re-tags the whole page, since the tags are skipped while it is off and the shell layers
// behind the panel are only looked for while floating.
let lastStyle: string | null = null;
// Panels whose shell layers were already looked for.
const walked = new WeakSet<DomElement>();

/**
 * Tags the window chrome inside the added roots (data-cp-win and friends) while the window restyle is on; call with no roots after the
 * window style changes. Styles are read once per main panel, all before any tag is written, so tagging forces one style pass.
 */
export function tagWindow(roots: DomElement[]) {
  if (Platform.OS !== "web" || typeof document === "undefined") return;
  const style = document.documentElement.getAttribute("data-cp-rt-window");
  const switched = style !== lastStyle;
  if (switched) roots = style ? [document.body as DomElement] : [];
  lastStyle = style;
  if (!style) return void (switched && alignWindowButtons(false));
  tagChrome(roots, style);
  if (switched) alignWindowButtons(style === "floating");
  // Opening or closing the sidebar moves the header without mounting it again: measure again once the page settles.
  else if (style === "floating") {
    clearTimeout(alignTimer);
    alignTimer = setTimeout(() => alignWindowButtons(lastStyle === "floating"), 300);
  }
}

// ---- Floating: the window's buttons on the header's line ----
// The panel's inset moves the header down, away from the macOS window buttons and the sidebar toggle beside them (Paseo lines those up
// with the flat header). The toggle moves by CSS (--cp-w-btn-shift); the buttons through the desktop preload, by the offset Paseo gives
// them (-4, sent again with every theme change, so followThemeColors calls realignWindowButtons after).
// Paseo 0.20 draws the toggle at the window's corner (WindowSidebarMenuToggle: no testID, a window no-drag control with aria-expanded);
// before, the sidebar's own close button.
const SIDEBAR_TOGGLE = ':is([data-window-no-drag][aria-expanded], [data-testid="sidebar-close"])';
let alignTimer: ReturnType<typeof setTimeout> | undefined;
const PASEO_LIGHTS_OFFSET = -4;
let buttonShift = 0;
type DesktopWindow = { updateChrome?(update: { trafficLightOffsetY?: number }): Promise<unknown> };
const desktopWindow = () => (globalThis as { paseoDesktop?: { window?: { getCurrentWindow?(): DesktopWindow } } }).paseoDesktop?.window?.getCurrentWindow?.();

function alignWindowButtons(on: boolean) {
  // Screens left behind in the navigation stack keep their tagged header, laid out at 0×0: measure the one on screen.
  const header = on ? Array.from(document.querySelectorAll(`[${WIN}="header"]`)).find((h) => h.getBoundingClientRect().height) : null;
  const toggle = on ? document.querySelector(SIDEBAR_TOGGLE) : null;
  let shift = 0;
  if (header && toggle) {
    const h = header.getBoundingClientRect();
    const t = toggle.getBoundingClientRect();
    // The toggle's center before this shift: where the window buttons sit too.
    shift = Math.round(h.top + h.height / 2 - (t.top + t.height / 2 - buttonShift));
    // Paseo's preload ignores an offset over 10pt; then nothing moves rather than only the toggle.
    if (Math.abs(PASEO_LIGHTS_OFFSET + shift) > 10) shift = 0;
  } else if (on) return;
  if (shift === buttonShift) return;
  buttonShift = shift;
  shift ? document.documentElement.style.setProperty("--cp-w-btn-shift", `${shift}px`) : document.documentElement.style.removeProperty("--cp-w-btn-shift");
  sendButtonOffset();
}

const sendButtonOffset = () => void desktopWindow()?.updateChrome?.({ trafficLightOffsetY: PASEO_LIGHTS_OFFSET + buttonShift })?.catch(() => {});
/** Sends the window buttons' offset again after Paseo reset it to its own (it does on a theme change). */
export const realignWindowButtons = () => void (buttonShift && sendButtonOffset());

function tagChrome(roots: DomElement[], style: string) {
  // Reads: the header row, the shell layers behind a new panel (floating only), the rows that take the right inset.
  const writes: Array<() => void> = [];
  // The main area: the header's wrapper and the panes under it, on a workspace and in Settings (both draw composer-dock-header), and on
  // New workspace (the same header under its own testID).
  for (const header of within(roots, '[data-testid="composer-dock-header"], [data-testid="new-workspace-header"]')) {
    // The header row is the first descendant with a bottom rule; found by style since its contents differ (no menu button in the desktop app).
    // Paseo 0.20 puts Electron's absolute drag overlay and resizer before the row, so the walk skips absolute children.
    for (let el = inFlowChild(header); el && el.getAttribute(WIN) !== "header"; el = inFlowChild(el))
      if (getComputedStyle(el).borderBottomWidth !== "0px") {
        const row = el;
        // Settings draws the header row empty (a drag strip): keep its height, drop its rule.
        const empty = !row.textContent?.trim() && !row.querySelector("button, svg, img");
        writes.push(() => (set(row, WIN, "header"), empty ? row.setAttribute("data-cp-empty", "") : row.removeAttribute("data-cp-empty")));
        break;
      }
    const panel = panelOf(header);
    if (!panel) continue;
    // Floating shows the window color around the panel, so the shell layers that paint behind it are tagged too.
    if (style === "floating" && !walked.has(panel)) {
      walked.add(panel);
      for (let el = panel.parentElement; el && !el.matches('[data-testid="wide-shell"]'); el = el.parentElement)
        if (getComputedStyle(el).backgroundColor !== CLEAR) {
          const layer = el;
          writes.push(() => set(layer, "data-cp-win-bg", ""));
        }
    }
    // Tags from a copy of the plugin that ran before an update (or before 0.16 moved the header) stay on the page until it reloads:
    // the header's wrapper framed as the panel, and the pane painted as the window behind it. A split ("Open to the side") moves the
    // header under a wrapper that becomes the panel; closing it puts the header back in the pane, inside that still-tagged wrapper.
    const outer = panel.parentElement?.closest(`[${WIN}="panel"]`);
    const stale = [...Array.from(panel.querySelectorAll(`[${WIN}="panel"]`)), ...(outer ? [outer] : []), ...(panel.hasAttribute("data-cp-win-bg") ? [panel] : [])];
    if (stale.length) writes.push(() => stale.forEach((el) => (el === panel ? el.removeAttribute("data-cp-win-bg") : el.removeAttribute(WIN))));
    if (panel.getAttribute(WIN) === "panel") continue;
    const row = findRow(panel);
    writes.push(() => (panel.setAttribute(WIN, "panel"), setRow(panel, row)));
  }
  for (const explorer of within(roots, EXPLORER)) {
    const panel = explorer.closest(DECK)?.querySelector(`[${WIN}="panel"]`);
    if (panel) {
      const row = findRow(panel);
      writes.push(() => setRow(panel, row));
    }
  }
  for (const write of writes) write();
  for (const [selector, target, part] of PARTS)
    for (const el of within(roots, selector)) {
      const t = target(el);
      if (t) set(t, WIN, part);
    }
  // Paseo draws the Changes branch row empty on a detached HEAD (no branch switcher, PR or git actions); with its rule gone it reads as a gap.
  for (const root of roots) {
    const repo = root.closest(REPO) ?? root.querySelector(REPO);
    const empty = !!repo && !repo.querySelector(":scope > * > *");
    if (repo && empty !== repo.hasAttribute("data-cp-empty")) empty ? repo.setAttribute("data-cp-empty", "") : repo.removeAttribute("data-cp-empty");
  }
  // Changed files' status icon (Paseo labels it New, Modified or Deleted) as a letter. Other locales keep Paseo's icon.
  for (const svg of within(roots, '[data-testid^="diff-tree-file-"] svg[aria-label]')) {
    const letter = FILE_STATUS[svg.getAttribute("aria-label")!];
    if (letter) svg.parentElement?.setAttribute("data-cp-fs", letter);
  }
}

const FILE_STATUS: Record<string, string> = { New: "A", Modified: "M", Deleted: "D" };

// All rules below apply only while <html> has data-cp-rt-window (Prefs.windowStyle flat or floating; "paseo" removes it) and, being
// part of the restyle's stylesheet, only with nativeStyle "design". Colors come from Paseo's theme variables, so any theme works.
const W = ":root[data-cp-rt-window]";
const FLAT = ':root[data-cp-rt-window="flat"]';
const FLOAT = ':root[data-cp-rt-window="floating"]';
const LIGHT = ":is(.light, .pluginLight)";
const TAB = 'button[data-testid^="workspace-tab-"]';
const TAB_LABEL = `${TAB} > div > [dir]`;
const DIFF_FILE = '[data-testid^="diff-tree-file-"]';
const DIFF_FOLDER = '[data-testid^="diff-folder-"]';
// Rules repeat a prefix over a list rather than end in a multi-part :is(), so the browser can file each under its attribute or tag.
const each = (pre: string, list: string[], post = "") => list.map((s) => `${pre} ${s}${post}`).join(", ");
const LEFT_EDGE = [`[${WIN}="left"]`, 'nav[data-testid="settings-sidebar"]'];
const TREE_NAMES = ['[data-testid^="diff-tree-file-"][data-testid$="-name"]', '[data-testid^="diff-folder-"][data-testid$="-name"]', '[data-testid^="file-explorer-row-"][data-testid$="-name"]', '[data-testid^="file-filter-row-"][data-testid$="-name"]'];
const ROW_HEIGHTS = ['[data-testid^="diff-tree-file-"][data-testid$="-toggle"]', '[data-testid^="diff-folder-"][data-testid$="-toggle"]', '[data-testid^="file-explorer-row-"][tabindex]:not([data-testid*="-context-menu"])', '[data-testid^="file-filter-row-"][tabindex]'];
const LEFT_HANDLE = '[data-testid="left-sidebar-resize-handle"]';
const EXPLORER_HANDLE = '[data-testid="workspace-explorer-sidebar-resize-handle"]';
// Paseo 0.23 made the handle itself the hit area (it was a 1px line around one) and draws the line as an element of its own (dock-divider-*).
const EXPLORER_HIT = `:is(${EXPLORER_HANDLE} > [role="separator"], ${EXPLORER_HANDLE}[role="separator"])`;
const EXPLORER_HIGHLIGHT = '[data-testid="workspace-explorer-sidebar-resize-handle-highlight"]';

export const WINDOW_CSS = `
${W} {
  --cp-w-strong: color-mix(in srgb, var(--colors-foreground) 50%, #fff);
  --cp-w-faint: color-mix(in srgb, var(--colors-foreground-muted) 58%, var(--colors-surface-sidebar));
  --cp-w-hair: color-mix(in srgb, var(--colors-border) 37%, var(--colors-surface-sidebar));
  --cp-w-edge: var(--cp-w-hair);
}
${W}${LIGHT} {
  --cp-w-strong: var(--colors-foreground);
  /* Faint text at 3:1 reads washed out on a light page (and drops below that on a hovered tab), so light themes use the muted color. */
  --cp-w-faint: var(--colors-foreground-muted);
  --cp-w-hair: var(--colors-border);
  --cp-w-edge: color-mix(in srgb, var(--colors-border) 88%, var(--colors-foreground));
}

/* Left sidebar: lighter rules and smaller type (Paseo's colors and weights stay); the edge to the main area is the background step
   (flat) or the panel's own border (floating). */
${each(W, LEFT_EDGE)} { --colors-border: var(--cp-w-hair); border-right-color: transparent !important; }
${each(FLAT + LIGHT, LEFT_EDGE)} { border-right-color: var(--colors-border) !important; }
${W} [${WIN}="nav"] [role="button"] > [dir] { font-size: 13px !important; }
/* The rules under the nav and above the footer stop 10px short of both sides, so they don't run into the edge. */
${each(W, [`[${WIN}="nav"]`, '[data-testid="sidebar-footer"]'])} { border-color: transparent !important; background-image: linear-gradient(var(--cp-w-hair), var(--cp-w-hair)); background-size: calc(100% - 20px) 1px; background-repeat: no-repeat; }
${W} [${WIN}="nav"] { background-position: center bottom; }
/* Paseo 0.17 draws the rule under the nav itself, full width, on this element; the inset rule above replaces it, or the two stack. */
${W} [data-testid="sidebar-nav-separator"] { border-color: transparent !important; }
${W} [data-testid="sidebar-footer"] { background-position: center top; }
${W} [${WIN}="ws-label"] { font-size: 11.5px !important; letter-spacing: 0.02em; }
${W} [${WIN}="ws-title"] { font-size: 13px !important; }
${W} [data-testid="sidebar-workspace-timestamp"] { font-size: 11.5px !important; }

/* Project icons as macOS app icons, kept fairly flat: a squircle, lit from above (a faint highlight fading into a slightly darker foot),
   a bright top edge and a small shadow. A lettered icon is the plugin's to light; an uploaded one keeps its own art and only takes the
   shape and the shadow (drop-shadow, which follows a transparent logo rather than its box). The icon sits in a display: contents wrapper
   (Unistyles') inside the status box. Nothing here matches by descendants of the icon: a rule like "icon:not(:has(img)) > *" is checked
   against every element on each hover and cost ~5ms a row. */
${W} :is([data-testid="project-icon-only"], [data-testid^="project-status-indicator-"]) > div > :first-child > :first-child { border-radius: 28% !important; overflow: hidden; }
@supports (corner-shape: squircle) { ${W} :is([data-testid="project-icon-only"], [data-testid^="project-status-indicator-"]) > div > :first-child > :first-child { border-radius: 50% !important; corner-shape: squircle; } }
${W} :is([data-testid="project-icon-only"], [data-testid^="project-status-indicator-"]) > div > :first-child > :first-child:not(:has(> img)) {
  background-image: linear-gradient(180deg, rgba(255, 255, 255, 0.18) 0%, rgba(255, 255, 255, 0.04) 50%, rgba(0, 0, 0, 0.08) 100%) !important;
  box-shadow: inset 0 0.5px 0 rgba(255, 255, 255, 0.3), inset 0 -0.5px 0 rgba(0, 0, 0, 0.1), 0 0.5px 1px rgba(0, 0, 0, 0.18) !important;
}
${W} :is([data-testid="project-icon-only"], [data-testid^="project-status-indicator-"]) > div > :first-child > :first-child:has(> img) { filter: drop-shadow(0 0.5px 1px rgba(0, 0, 0, 0.18)); }

/* Header and tabs: medium title, faint project name; the active tab raised, the others faint. */
${W} [${WIN}="header"], ${W} [data-testid="workspace-tabs-row"] { border-bottom-color: var(--cp-w-hair) !important; }
${W} [${WIN}="header"][data-cp-empty] { border-bottom-color: transparent !important; }
/* The line between split panes is the same hairline as the rule under the tabs (Paseo draws it in the full border color). */
${W} [data-testid="workspace-split-resize-handle"] { background-color: var(--cp-w-hair) !important; }
/* The title keeps the theme's text color: the brighter --cp-w-strong read too loud next to the chat. */
${W} [data-testid="workspace-header-title"] { font-weight: 500 !important; color: var(--colors-foreground) !important; }
${W} [data-testid="workspace-header-subtitle"] { color: var(--cp-w-faint) !important; }
${W} ${TAB}[aria-selected="true"] { background-color: var(--colors-surface1) !important; }
${W} ${TAB_LABEL} { font-size: 13px !important; color: var(--cp-w-faint) !important; }
${W} ${TAB}[aria-selected="true"] > div > [dir] { color: var(--cp-w-strong) !important; }
/* The fade under the active tab's close button is an SVG Paseo colors with its own active fill (surface2); match the raised tab. */
${W} ${TAB}[aria-selected="true"] + div stop { stop-color: var(--colors-surface1); }

/* Explorer: the sidebar's color and rules; no rules between the branch row, "All changes" and the tree (the one under the tabs and the
   one above Commits stay); a denser tree (Paseo draws its indent guides), dimmer folders and status letters. */
${W} [data-testid="workspace-explorer-sidebar"] { --colors-border: var(--cp-w-hair); }
${each(W, ['[data-testid="changes-repository-header"]', '[data-testid="changes-header"]', '[data-testid="files-pane-header"]'])} { border-bottom-color: transparent !important; }
${W} [data-testid="changes-repository-header"][data-cp-empty] { display: none !important; }
${W} [data-testid="workspace-explorer-sidebar"] ${TAB_LABEL} { font-size: 12.5px !important; }
${each(W, TREE_NAMES)} { font-size: 12.5px !important; }
${W} ${DIFF_FOLDER}[data-testid$="-name"] { color: var(--colors-foreground-muted) !important; }
/* Paseo also fades folder names to 76%, which takes light themes' muted text under 4.5:1. */
${W}${LIGHT} ${DIFF_FOLDER}[data-testid$="-name"] { opacity: 1 !important; }
${W} ${DIFF_FOLDER}[data-testid$="-stat"] > [dir] { color: var(--cp-w-faint) !important; }
${each(W, ROW_HEIGHTS)} { height: 26px !important; min-height: 0 !important; padding-top: 0 !important; padding-bottom: 0 !important; }
${W} ${DIFF_FILE}[data-testid$="-toggle"][aria-selected="true"] { background-color: var(--colors-surface-sidebar-selected) !important; border-radius: 6px; }
${W} ${DIFF_FILE}[data-testid$="-toggle"][aria-selected="true"] [data-testid$="-name"] { color: var(--cp-w-strong) !important; }
/* Paseo's indent guides (0.18.2) in the sidebar's hairline color, like the rest of the explorer's rules. */
${W} [data-testid="tree-indent-guide"] { background-color: var(--cp-w-hair) !important; }
${W} [data-cp-fs] > svg { display: none !important; }
${W} [data-cp-fs]::after { content: attr(data-cp-fs); display: flex; align-items: center; justify-content: center; width: 15px; height: 15px; border-radius: 4px;
  font: 600 10px/1 var(--cp-mono, ui-monospace, monospace); color: var(--cp-fs); background-color: color-mix(in srgb, var(--cp-fs) 18%, transparent); }
${W} [data-cp-fs="A"] { --cp-fs: var(--colors-status-success); }
${W} [data-cp-fs="M"] { --cp-fs: var(--colors-status-warning); }
${W} [data-cp-fs="D"] { --cp-fs: var(--colors-status-danger); }

/* No vertical lines between the sidebars and the main area. Light flat themes keep one hairline, since their background step is faint. */
${each(W, [EXPLORER_HANDLE, '[data-testid="dock-divider-left"]', '[data-testid="dock-divider-right"]'])} { background-color: transparent !important; }
${each(FLAT + LIGHT, [`${EXPLORER_HANDLE}:not([role])`, '[data-testid="dock-divider-left"]'])} { background-color: var(--colors-border) !important; }

/* Floating: the main area (header, tabs, chat) is a panel inset from the window, which takes the sidebar's color. The right inset sits
   on the row of panel and Explorer, and the gap to the Explorer inside the Explorer: its resize handle is clipped to the Explorer's
   column, so that is the only place a hit area across the gap can be. */
/* The insets must paint: the desktop window is transparent wherever Paseo draws nothing. */
${FLOAT}, ${FLOAT} body, ${FLOAT} #root, ${FLOAT} [data-testid="wide-shell"], ${FLOAT} [data-cp-win-bg] { background-color: var(--colors-surface-sidebar) !important; }
${FLOAT} [${WIN}="row"] { padding-right: 8px !important; background-color: var(--colors-surface-sidebar) !important; }
${FLOAT} [${WIN}="panel"] { margin: 8px 0 8px 8px !important; border: 1px solid var(--cp-w-edge); border-radius: 10px; overflow: hidden; }
/* The tab row starts at the panel's top inset plus border, so the rule under it lines up with the one under the header. */
${FLOAT} [data-testid="workspace-explorer-sidebar"] { padding-left: 8px !important; padding-top: 9px !important; }

/* The desktop titlebar slot of the Explorer toggle is anchored to the window (top 0, right 4px), so floating's inset leaves it above and
   beside the header it belongs to: move it by the panel's inset plus border (8 + 1) to sit where it does in the flat layout. */
${FLOAT} [${WIN}="titlebar"] { margin-top: 9px; margin-right: 9px; }
/* The sidebar toggle beside the macOS window buttons follows them down to the header's line (alignWindowButtons), and so do the
   sidebar's top bar buttons that share their line. */
${FLOAT} :is(${SIDEBAR_TOGGLE}, [${WIN}="topbar"]) { transform: translateY(var(--cp-w-btn-shift, 0px)); }
/* Paseo 0.21's rows under that top bar (plugin items, then the rest of the sidebar) move down as far, keeping Paseo's gap below it. */
${FLOAT} [data-testid="sidebar-nav-scroll"] { margin-top: var(--cp-w-btn-shift, 0px); }

/* Resize handles keep their place and hit area (Paseo's spans the edge, or the gap when floating); a 2px accent line shows only on
   hover or while dragging. The Explorer's is Paseo's own highlight (3px, on hover and drag), thinned and moved into the gap. */
${W} ${LEFT_HANDLE}::after { content: ""; position: absolute; top: 0; bottom: 0; left: 4px; width: 2px; background-color: var(--colors-accent); opacity: 0; transition: opacity 150ms ease-out; pointer-events: none; }
${W} ${LEFT_HANDLE}:is(:hover, :active)::after { opacity: 1; }
${FLAT} ${LEFT_HANDLE}::after { left: auto; right: 0; }
/* Paseo's own gray line beside it. */
${W} [data-testid="left-sidebar-resize-handle-highlight"] { display: none !important; }
${W} [${WIN}="left-wrap"], ${W} [${WIN}="left-col"] { z-index: 1 !important; }/* The sidebar unmounts when closed and slides out to the window's left edge, so nothing spills where these stop clipping. */
${W} [${WIN}="left-clip"] { overflow: visible !important; }
${FLOAT} ${LEFT_HANDLE} { right: -9px !important; width: 10px !important; }
${W} ${EXPLORER_HIGHLIGHT} { width: 2px !important; left: 0 !important; background-color: var(--colors-accent) !important; }
${FLOAT} ${EXPLORER_HIT} { left: 0 !important; width: 8px !important; }
${FLOAT} ${EXPLORER_HIGHLIGHT} { left: 3px !important; }
@media (prefers-reduced-motion: reduce) { ${W} ${LEFT_HANDLE}::after { transition: none; } }
`;
