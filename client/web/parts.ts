// Tags Paseo's parts (data-cp-part and friends) so the restyle's CSS can name them without :has() or positional selectors.
import { tagContextCard } from "./context-card";
import { within, type ComputedStyle, type DomElement, type ResizeObserverClass, type WebDocument } from "./dom";
import { rowIconMask } from "./icons";
import { ACTION, BG_PANEL, CHIP, CTX, MODAL, PERMISSION, PLAN, PRIMARY, ROW, ROW_HEAD, ROW_ICON, SECONDARY, SETTINGS_PANE, SLASH, SLASH_GLIDE_MS, SURFACE, USAGE, WORKING_BOX } from "./selectors";

declare const document: WebDocument;
declare function getComputedStyle(el: DomElement): ComputedStyle;
declare const ResizeObserver: ResizeObserverClass;
declare function matchMedia(query: string): { matches: boolean };
declare function setTimeout(cb: () => void, ms: number): number;

const label = (button: DomElement | null | undefined) => Array.from(button?.querySelectorAll("*") ?? []).find((el) => !el.firstElementChild && el.textContent?.trim());

/**
 * A permission action button when it is drawn as `part`. Paseo draws every action in the same box and marks the primary one only by
 * its label color (foreground rather than muted), so it is compared with Deny's, which is never primary. Read once per button, in a
 * card that rarely shows, so the style read costs nothing while the timeline scrolls.
 */
function actionAs(el: DomElement, part: "primary" | "secondary") {
  if (el.hasAttribute("data-cp-part")) return null;
  const own = label(el), deny = label(el.parentElement?.querySelector('[data-testid="permission-request-deny"]'));
  const primary = !!own && !!deny && getComputedStyle(own).color !== getComputedStyle(deny).color;
  return (primary ? "primary" : "secondary") === part ? el : null;
}

// [child, parent it marks, part]
const PARTS: Array<[string, (el: DomElement) => DomElement | null | undefined, string]> = [
  ['[data-testid="assistant-fork-menu-trigger"]', (el) => el.parentElement, "fork"],
  // The turn footer's row (its actions, then the timing label), or the working line's while the agent runs.
  ['[data-testid="turn-footer"]', (el) => el.firstElementChild?.firstElementChild, "footer"],
  // The box that spaces the footer (or the working line) from what's above it; Paseo sets its own 20px margin on it.
  ['[data-testid="turn-footer"]', (el) => el, "footer-gap"],
  // The plan card shows the same question; it has its own styles.
  ['[data-testid="permission-request-question"]', (el) => (el.parentElement?.parentElement?.getAttribute("data-testid") === "permission-plan-card" ? null : el.parentElement), "permission"],
  // Paseo's "View diagram" button, the sibling after a diagram's source block.
  ['[data-paseo-markdown-language="mermaid"]', (el) => el.nextElementSibling, "diagram-toggle"],
  [CHIP, (el) => el, "chip"],
  // A queued message: the card around its text and its edit / send-now buttons (up to Paseo 0.18).
  ['button[aria-label="Edit queued message"]', (el) => (el.parentElement?.parentElement?.getAttribute("role") === "listitem" ? null : el.parentElement?.parentElement), "queued"],
  // Paseo 0.19: a list item of the queue list above the composer, in the same chat-rail lane as the input. Found by structure, not by its
  // localized labels, and an agent's queued message has no Edit button.
  ['ul[role="list"] > li[role="listitem"]', (el) => (el.closest("[data-chat-rail-lane]")?.querySelector('[data-testid="message-input-root"]') ? el : null), "queued"],
  // The composer's box: the input's (a textarea; from Paseo 0.22.5 a rich text editor) nearest ancestor whose last child is the toolbar. Its depth differs by version (0.12 added
  // wrappers above and below it), and the attach button is missing in terminal mode, so neither works as a fixed anchor.
  ['[data-testid="message-input-root"] :is(textarea, [data-prompt-editor])', (el) => {
    for (let child = el, box = el.parentElement; box && box.getAttribute("data-testid") !== "message-input-root"; child = box, box = box.parentElement) {
      if (box.lastElementChild !== child && box.lastElementChild?.querySelector("button")) return box;
    }
  }, "composer"],
  // The row holding the input and, while it's empty and unfocused, the "⌘L to focus" hint. The editor has one more box around it.
  ['[data-testid="message-input-root"] :is(textarea, [data-prompt-editor])', (el) => (el.matches("textarea") ? el : el.parentElement)?.parentElement?.parentElement, "input-row"],
  [PRIMARY, (el) => el, "primary"],
  [SECONDARY, (el) => el, "secondary"],
  [ACTION, (el) => actionAs(el, "primary"), "primary"],
  [ACTION, (el) => actionAs(el, "secondary"), "secondary"],
  [`${PLAN} > button:first-child`, (el) => el, "plan-head"],
  ['[data-testid="chat-outline-preview"]', (el) => el, "outline-preview"],
  ['[data-testid="context-window-details"]', (el) => el, "context"],
  // A picker's click-away layer: the full-window box Paseo renders just before it.
  ['[data-testid="combobox-desktop-container"]', (el) => { const box = el.previousElementSibling; return box && !box.hasAttribute("data-cp-part") && !box.hasAttribute("data-testid") ? box : null; }, "backdrop"],
  ['[data-testid="workspace-hover-card"]', (el) => el, "ws-card"],
  // Its rows are plain views (Stop is a button), so the menuitem rule below never tags it as a surface.
  [BG_PANEL, (el) => el, "menu"],
  // The bordered box around the header's split buttons.
  ['[data-testid="workspace-open-in-editor-primary"], [data-testid="changes-primary-cta"]', (el) => el.parentElement, "split"],
  // The timeline item around each reply block, which holds Paseo's gap between blocks.
  ['[data-testid="assistant-message"]', (el) => el.parentElement, "msg-item"],
  // A menu item's surface: Paseo 0.16 marks it (data-menu-surface), with or without a testID (the workspace row's ⋮ menu has none).
  ['[role="menuitem"]', (el) => el.closest('[data-menu-surface="true"], [role="menu"]') ?? el.parentElement?.closest("[data-testid]"), "menu"],
  ['[data-testid="turn-working-indicator"] > div > div:first-child > div > div', (el) => el, "loader"],
  // The vertical scroller of a tool call's details; its depth varies by tool.
  ['[data-testid="tool-call-badge"] > div:nth-child(2) [style*="max-height"]', (el) => el, "detail-scroll"],
  // Parts otherwise picked by position mid-selector (X > div:nth-child(2) > div), which makes the browser restyle whole sibling rows
  // whenever Paseo's virtual list inserts one. Later entries build on tags set by earlier ones.
  [`${ROW} > div:first-child`, (el) => el, "row-head"],
  [`${ROW_HEAD} > button > div:nth-child(2)`, (el) => el, "row-label"],
  ['[data-testid="tool-call-group"] > div:nth-child(2)', (el) => el, "group-body"],
  ['[data-testid="tool-call-badge"] > div:nth-child(2)', (el) => el, "badge-body"],
  [`${PERMISSION} > div:nth-child(2)`, (el) => el, "permission-body"],
  ['[data-cp-part="input-row"] > div + div', (el) => el, "input-extra"],
  [`${USAGE} > div:first-child > div:nth-child(3)`, (el) => el, "usage-plan"],
  [`${USAGE} > div:nth-child(2)`, (el) => el, "usage-limits"],
  // A limit row: its label row, bar and reset line. The bar is the child holding just its fill (a balance row may have none).
  ['[data-cp-part="usage-limits"] > div', (el) => el, "limit-body"],
  ['[data-cp-part="limit-body"] > div', (el) => (el.children.length === 1 && !el.firstElementChild?.firstElementChild && !el.textContent ? el : null), "limit-bar"],
  ['[data-testid^="model-row-"] > div > div:nth-child(2)', (el) => el, "model-text"],
  // Paseo's modals (a picker's popover is a dialog too, with a testID): the card and its header, the first child when it's ruled off
  // (a modal without a title has none). Then Add project's footer and controls (0.17).
  [MODAL, (el) => el, "dialog"],
  [`${MODAL} > div:first-child`, (el) => (parseFloat(getComputedStyle(el).borderBottomWidth) > 0 ? el : null), "dialog-head"],
  ['[data-testid="add-project-flow-submit"]', (el) => el.parentElement, "dialog-foot"],
  ['[data-testid="add-project-flow-submit"]', (el) => el, "primary"],
  ['[data-testid="add-project-flow-browse"]', (el) => el, "secondary"],
  // The input sits in a display: contents box inside the bordered one.
  ['[data-testid="add-project-flow-input"], [data-testid="add-project-flow-name-field"] input', (el) => el.parentElement?.parentElement, "field"],
  ['[data-testid="add-project-flow-results"]', (el) => el.parentElement, "pick-list"],
  ['[data-testid^="add-project-flow-folder-"] > div:nth-child(2), [data-testid^="add-project-flow-repository-"] > div:nth-child(2)', (el) => el, "pick-text"],
  ['[data-testid^="add-project-flow-folder-"] > div:nth-child(2) > div:nth-child(2)', (el) => el, "pick-path"],
  ['[data-testid="usage-modal-body"] [data-testid^="usage-report-"]', (el) => el.parentElement, "usage-card"],
  // The name is the header's first box with text (an empty box sits between it and the drag handle).
  ['[data-cp-part="usage-card"] [data-testid="usage-card-drag-handle"]', (el) => Array.from(el.parentElement?.children ?? []).find((c) => c !== el && !!c.textContent?.trim()), "usage-name"],
  // The plan chip follows the name; without one that slot is an empty spacer.
  ['[data-cp-part="usage-name"]', (el) => (el.nextElementSibling?.textContent?.trim() ? el.nextElementSibling : null), "usage-plan"],
  // The modal's limit rows double as pin switches; their list takes the context card's limit-body and limit-bar tags below.
  ['[data-cp-part="usage-card"] [data-testid^="usage-pin-"][role="checkbox"]', (el) => el.parentElement, "usage-limits"],
  ['[data-cp-part="usage-limits"] > div', (el) => el, "limit-body"],
  ['[data-cp-part="limit-body"] > div', (el) => (el.children.length === 1 && !el.firstElementChild?.firstElementChild && !el.textContent ? el : null), "limit-bar"],
];

const slashCards = new WeakSet<DomElement>();
const boxHeight = (el: DomElement) => (el as unknown as { getBoundingClientRect(): { height: number } }).getBoundingClientRect().height;

/**
 * Tags the / popup's list (the card's last child). Retagged on every change: React reuses these divs when the popup switches to
 * "Loading" or "No results", so a tag set once would stick to the wrong one.
 */
function tagSlash(card: DomElement) {
  for (const child of Array.from(card.children)) {
    if (child === card.lastElementChild) {
      if (child.getAttribute("data-cp-part") !== "slash-list") child.setAttribute("data-cp-part", "slash-list");
    } else child.removeAttribute("data-cp-part");
  }
}

/**
 * Keeps the / popup tagged, and eases its height: Paseo resizes it at once whenever the filter or the highlighted command
 * changes, which flickers. The card sits on the input, so it grows and shrinks upward. ResizeObserver runs after layout and before
 * paint, so the jump to the new height is never drawn: the card is put back at the height on screen and transitions from there.
 * Changes that land mid-glide are picked up when it ends and its height returns to auto.
 */
function watchSlash(card: DomElement) {
  if (slashCards.has(card) || typeof ResizeObserver === "undefined") return;
  slashCards.add(card);
  tagSlash(card);
  let shown = boxHeight(card);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const observer = new ResizeObserver(() => {
    if (!card.isConnected) return observer.disconnect();
    tagSlash(card);
    if (card.hasAttribute("data-cp-glide")) return;
    const from = shown;
    shown = boxHeight(card);
    // Chat Polish's @ rows set this card's height (composer-mentions); a glide there resized it inside this callback (#89).
    if (card.hasAttribute("data-cp-mention-host")) return;
    if (Math.abs(shown - from) < 1 || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    card.style.setProperty("height", `${from}px`, "important");
    boxHeight(card);
    card.setAttribute("data-cp-glide", "");
    card.style.setProperty("height", `${shown}px`, "important");
    clearTimeout(timer);
    timer = setTimeout(() => {
      card.removeAttribute("data-cp-glide");
      card.style.removeProperty("height");
    }, SLASH_GLIDE_MS + 20);
  });
  observer.observe(card);
}

const CLEAR = "rgba(0, 0, 0, 0)";
const APP_ROOT = "#root";
// Settings elements already looked at; a Settings pane's tree is read once, not on every DOM batch while it is open.
const checked = new WeakSet<DomElement>();
// The theme's full border color as the pane computes it, read from a probe (once per pass, so a theme switch is picked up).
function fullBorder(pane: DomElement) {
  const probe = document.createElement("div");
  probe.setAttribute("style", "position: absolute; visibility: hidden; border: 1px solid var(--colors-border)");
  pane.appendChild(probe);
  const color = getComputedStyle(probe).borderTopColor;
  probe.remove();
  return color;
}

/**
 * Settings pages draw their cards, select triggers and text fields from generated styles, without testIDs. Tag each by what it draws,
 * once, and only inside the Settings pane (a small tree, so reading styles there is cheap): data-cp-set="card" | "control" | "field" | "area".
 * The settings rules in NATIVE_CSS then put them on the chat's radius scale (design: "Settings — Radius & Inputs").
 */
function tagSettings(roots: DomElement[]) {
  const scopes = new Set<DomElement>();
  for (const root of roots) {
    if (root.closest(SETTINGS_PANE)) scopes.add(root);
    else for (const pane of within([root], SETTINGS_PANE)) scopes.add(pane);
  }
  // A changed element (an attribute batch lists it as a root) is looked at again; its new descendants are new to `checked` anyway.
  for (const root of roots) checked.delete(root);
  // All styles and sizes are read before any tag is written, so the pass costs one style and layout update.
  const tags: Array<[DomElement, string, string]> = [];
  for (const scope of scopes) {
    const full = fullBorder(scope);
    for (const el of [scope, ...Array.from(scope.querySelectorAll("*"))]) {
      if (checked.has(el)) continue;
      checked.add(el);
      if (el.matches("input, textarea")) {
        // The field is the nearest box that draws something: the input itself, or the wrapper around it and its icon.
        let box: DomElement | null = el;
        while (box && !box.matches(SETTINGS_PANE)) {
          const s = getComputedStyle(box);
          if (parseFloat(s.borderTopWidth) > 0 || s.backgroundColor !== CLEAR) break;
          box = box.parentElement;
        }
        if (box && !box.matches(SETTINGS_PANE)) tags.push([box, "data-cp-set", el.matches("textarea") ? "area" : "field"]);
        tags.push([el, "data-cp-set-input", ""]);
        continue;
      }
      const s = getComputedStyle(el);
      const radius = parseFloat(s.borderRadius);
      const border = parseFloat(s.borderTopWidth) > 0;
      // Any other outline in the full border color (badges, icon boxes, icon buttons) takes the rule; accents and status colors stay.
      if (border && s.borderTopColor === full) tags.push([el, "data-cp-set", "line"]);
      // Boxes that draw nothing aren't shapes.
      if (!radius || (!border && s.backgroundColor === CLEAR)) continue;
      const height = el.getBoundingClientRect().height;
      const pill = radius >= 999;
      if (el.tagName === "BUTTON" || el.getAttribute("role") === "button") {
        // Pill buttons with a label (selects like "System ⌄", "Show setup again") take the controls' 8px; switches and badges have no text and stay round.
        // A segmented control's options (Paseo 0.20: pills marked aria-selected, on a track of their own) stay Paseo's.
        if ((pill ? !!el.textContent?.trim() : radius >= 10) && height >= 24 && height <= 48 && !el.hasAttribute("aria-selected")) tags.push([el, "data-cp-set", "control"]);
      } else if (!pill && (el.getAttribute("role") === "alert" || (border && radius >= 8 && height >= 44))) tags.push([el, "data-cp-set", "card"]);
    }
  }
  // A later tag for the same element (card, control) wins over "line".
  for (const [el, name, value] of tags) if (!el.hasAttribute(name) || el.getAttribute(name) === "line") el.setAttribute(name, value);

  // Portaled popovers may omit menu/listbox roles. Inspect overlays added outside the app's tree (portals under body): each changed
  // subtree and its ancestors up to the portal.
  if (document.querySelector(SETTINGS_PANE))
    for (const el of new Set(roots.flatMap((root) => {
      if (root.closest(SETTINGS_PANE)) return [];
      const ancestors: DomElement[] = [];
      let portal = root;
      for (let parent = root.parentElement; parent && parent !== document.body; parent = parent.parentElement) ancestors.push((portal = parent));
      if (portal.matches(APP_ROOT)) return [];
      return [root, ...Array.from(root.querySelectorAll("*")), ...ancestors];
    }))) {
      if (el.hasAttribute("data-cp-setting-menu") || (el.hasAttribute("data-cp-part") && !el.matches(SURFACE)) || el.tagName === "BUTTON" || el.getAttribute("role") === "button") continue;
      const style = getComputedStyle(el);
      if (style.position !== "absolute" && style.position !== "fixed") continue;
      if (parseFloat(style.borderTopWidth) < 1 || parseFloat(style.borderRadius) < 8 || style.backgroundColor === CLEAR) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width < 100 || rect.height < 24) continue;
      if (el.querySelectorAll("button, [role=button], [role=option], [role=menuitem]").length < 1 && el.querySelectorAll("*").length < 4) continue;
      if (!el.hasAttribute("data-cp-part")) el.setAttribute("data-cp-part", "menu");
      el.setAttribute("data-cp-setting-menu", "");
    }
}

const SUMMARY = '[data-testid="turn-summary"]';
const ENTER_WINDOW_MS = 300;
// When a summary last opened in place, and how many of its rows have risen in since.
let turnOpenedAt = -Infinity;
let entering = 0;
/** Whether `el` came in with this batch (an added root holds it), rather than being on screen before. */
const mountedWith = (roots: DomElement[], el: DomElement) => roots.some((root) => root === el || (root as unknown as { contains(n: DomElement): boolean }).contains(el));

const LABEL = '[data-cp-part="row-label"]';
const toggleAttr = (el: DomElement | null | undefined, name: string, on: boolean) => (on ? el?.setAttribute(name, "") : el?.removeAttribute(name));

/**
 * A loading call or group: Paseo dims its label and lays a gradient copy over it (the label's second child, there only while it
 * loads). Running rows take the plugin's look instead: full strength and the plugin rows' light sweep (data-cp-running-label, whose
 * animation plugin-views.ts defines).
 */
function markRunning(label: DomElement) {
  // Paseo 0.19 lays a label-shimmer overlay over it; earlier versions a copy with a gradient background.
  const running = label.children.length > 1 && !!label.querySelector('[data-testid="label-shimmer"], [style*="background-image"]');
  toggleAttr(label.closest(ROW), "data-cp-running", running);
  toggleAttr(label, "data-cp-running-label", running);
  if (!running) label.removeAttribute("data-cp-swap");
}

/** A loading row whose gradient copy Paseo just removed has finished. */
export function runningRemoved(nodes: Array<{ from: DomElement }>) {
  for (const { from } of nodes) if (from.matches(LABEL)) markRunning(from);
}

/** Tags the parts above, for selectors that would otherwise need :has() or a slow "X *". */
// A row of a turn Paseo opened: each sits in an IndentRail inside its history row (top-level rows carry a testID or inline style there).
const RAIL = "[data-history-row-id] > div > div:not([data-testid]):not([style])";
/** Whether a plugin view (its root element on the web) renders inside a turn Paseo opened. Native refs have no closest: false. */
export const inOpenedTurn = (node: unknown) => !!(node as Partial<DomElement> | null)?.closest?.(`${RAIL}, [data-history-row-id] > div > [data-cp-indent]`); // tagged rails gain an inline style (--cp-enter-delay)

export function tagParts(roots: DomElement[]) {
  tagSettings(roots);
  for (const [child, parentOf, part] of PARTS) for (const el of within(roots, child)) parentOf(el)?.setAttribute("data-cp-part", part);
  for (const el of within(roots, SURFACE)) el.setAttribute("data-cp-surface", "");
  for (const card of within(roots, `${SLASH} > div`)) watchSlash(card);
  // Paseo swaps in a new list as the filter changes, often at the same height, so no resize retags it.
  for (const root of roots) if (root.parentElement?.matches(`${SLASH} > div`)) tagSlash(root.parentElement);
  for (const body of within(roots, '[data-testid="permission-plan-card"] > div:nth-child(2)')) body.setAttribute("data-cp-plan-md", "");
  // The turn footer sits close under a reply block. Decided once per pair, not with a sibling combinator: the virtual list mounts and
  // drops rows in either order, and a gap that flips with it makes Paseo re-measure the list.
  const tight = (gap: DomElement | null | undefined) => gap?.getAttribute("data-cp-part") === "footer-gap" && gap.previousElementSibling?.getAttribute("data-cp-part") === "msg-item" && gap.setAttribute("data-cp-tight", "");
  for (const gap of within(roots, '[data-cp-part="footer-gap"]')) tight(gap);
  for (const item of within(roots, '[data-cp-part="msg-item"]')) tight(item.nextElementSibling);
  // A prompt's attachment rows (thumbnails, then labelled pills) sit above its text, which Paseo marks data-message-text: in the
  // bubble up to Paseo 0.13, inside the bubble's message preview from 0.14. The rows are the text's siblings either way.
  // ponytail: a prompt with attachments and no text keeps Paseo's own layout; nothing marks where its rows start.
  for (const message of within(roots, '[data-testid="user-message"]')) {
    const bubble = message.firstElementChild?.querySelector(":scope > div:not([data-testid])");
    const text = bubble?.querySelector("[data-message-text]");
    const body = text?.parentElement;
    const rows = Array.from(body?.children ?? []).filter((row) => row !== text);
    if (!bubble || !body || !rows.length) continue;
    bubble.setAttribute("data-cp-attach", "");
    if (body !== bubble) {
      body.setAttribute("data-cp-attach-body", "");
      // Paseo's preview caps rows and text together at 240px, which cut the text bubble flat; its clamp is lifted (user-messages.ts clamps the text).
      body.parentElement?.setAttribute("data-cp-attach-clip", "");
    }
    for (const row of rows) {
      // Thumbnails open the lightbox, so their frames are buttons (their image may still be loading); labelled pills are plain views.
      const images = !!row.querySelector('[role="button"]');
      row.setAttribute("data-cp-part", images ? "att-images" : "att-files");
      if (!images) for (const pill of Array.from(row.children)) {
        const icon = pill.firstElementChild?.firstElementChild;
        if (icon?.querySelector("svg") && icon.nextElementSibling) icon.setAttribute("data-cp-part", "att-icon");
      }
    }
  }
  // The working indicator's box gets an overlay the other loaders draw in; CSS shows it only when one is chosen.
  for (const box of within(roots, WORKING_BOX)) {
    if (box.querySelector(":scope > [data-cp-loader]")) continue;
    const overlay = document.createElement("span");
    overlay.setAttribute("data-cp-loader", "");
    overlay.innerHTML = "<i></i>".repeat(9);
    box.insertAdjacentElement("beforeend", overlay);
  }
  for (const svg of within(roots, `${ROW_ICON} svg`)) {
    const slot = svg.closest(ROW_ICON);
    if (!slot) continue;
    // Open, it is that chevron turned 90°, or from Paseo 0.22.5 a chevron down.
    const down = !!svg.querySelector('path[d="m6 9 6 6 6-6"]');
    const chevron = down || !!svg.querySelector('path[d="m9 18 6-6-6-6"]');
    if (chevron) slot.setAttribute("data-cp-chev", "");
    else {
      slot.removeAttribute("data-cp-chev");
      slot.style.setProperty("--cp-row-icon", rowIconMask(svg));
    }
    // Open rows turn the chevron 90°. A turn summary's rows follow it as separate list rows, so its button stays its last child
    // and the faded rule would keep it faded while open; this tag is the only open mark it has (Paseo sets no aria-expanded).
    const row = slot.closest(ROW);
    if (!row) continue;
    if (down || (chevron && slot.querySelector('[style*="rotate(90deg)"]'))) {
      // A summary already on screen that opens now, not one the list remounts open while scrolling: its rows may rise in.
      if (!row.hasAttribute("data-cp-open") && row.matches(SUMMARY) && !mountedWith(roots, row)) (turnOpenedAt = Date.now()), (entering = 0);
      row.setAttribute("data-cp-open", "");
    } else row.removeAttribute("data-cp-open");
  }
  // Paseo 0.14+ draws an opened turn's rows each in an IndentRail inside its history row, and ends the summary's row with an empty
  // one. Tagged by what they hold, so no styles are read while rows mount: a Paseo item (testID), a plugin view (display: contents)
  // or nothing. Top-level items and plugin rows sit one level up, and carry a testID or an inline style themselves.
  for (const el of within(roots, RAIL)) {
    const first = el.firstElementChild;
    if (!first || first.hasAttribute("data-testid") || first.getAttribute("style") === "display: contents;") el.setAttribute("data-cp-indent", first ? "" : "tail");
    // Rows of a turn just opened rise in top-down, a few ms apart. Opacity and transform only: animating their height (or clipping them
    // and sliding every row below) made Paseo re-measure or re-layer the list each frame, and lagged.
    if (first && Date.now() - turnOpenedAt < ENTER_WINDOW_MS && !el.hasAttribute("data-cp-enter")) {
      el.setAttribute("data-cp-enter", "");
      el.style.setProperty("--cp-enter-delay", `${Math.min(entering++, 5) * 15}ms`);
    }
  }
  // A plugin view's wrapper on the rail, marked here for the CSS: rules that stepped down from its inline style cost most of the restyling
  // while the list scrolls.
  for (const view of within(roots, '[data-cp-indent] > [style="display: contents;"]')) view.setAttribute("data-cp-view", "");
  // Command Center fills its keyboard row with surfaceSelected, derived from surface0: on the panel the restyle lifts, it all but vanishes.
  // Marked by that fill (Paseo sets no attribute for it) so the CSS can light it a step up.
  for (const row of within(roots, '[data-testid="command-center-panel"] button:not([data-testid^="command-center-tab-"])')) {
    row.removeAttribute("data-cp-cc-on"); // first, or the fill read is the mark's own
    if (getComputedStyle(row).backgroundColor !== "rgba(0, 0, 0, 0)") row.setAttribute("data-cp-cc-on", "");
  }
  // A row's details opened now (its body is new in a row already on screen) fade in; remounted ones show at once.
  for (const body of within(roots, ':is([data-cp-part="badge-body"], [data-cp-part="group-body"])')) if (body.parentElement && !mountedWith(roots, body.parentElement)) body.setAttribute("data-cp-enter", "");
  // Paseo's own tools show their input and output as titled sections of label/value fields ("Details", "Result"); drawn like the
  // plugin's input/output block. A section starts with its title text, two levels inside the detail scroller (0.16 wraps every detail in one).
  for (const section of within(roots, '[data-cp-part="detail-scroll"] > div > div')) {
    if (section.firstElementChild?.hasAttribute("dir") && section.children.length === 2) section.setAttribute("data-cp-part", "tool-section");
  }
  // A step merged into another row (Collapse turns keeps it as an empty plugin row for Paseo's count) takes no room in the list.
  const visible = (row: DomElement | null | undefined, step: "nextElementSibling" | "previousElementSibling") => {
    while (row?.hasAttribute("data-cp-merged-away")) row = row[step];
    return row;
  };
  const regone: DomElement[] = [];
  for (const marker of within(roots, '[data-testid="cp-hidden-step"]')) {
    const row = marker.closest("[data-history-row-id]");
    if (!row || row.hasAttribute("data-cp-merged-away")) continue;
    row.setAttribute("data-cp-merged-away", "");
    const before = visible(row.previousElementSibling, "previousElementSibling");
    if (before) regone.push(before);
  }
  // The turn's last row: the history row after it isn't on the rail (hidden steps skipped). Decided for the pair as either mounts, like footer-gap.
  const railOf = (row: DomElement | null | undefined) => (row?.hasAttribute("data-cp-merged-away") ? null : row?.querySelector(":scope > div > [data-cp-indent]:not([data-cp-indent='tail'])"));
  // A row Paseo keeps off the rail inside an opened turn (a message sent while the turn ran, a compaction marker) carries the rail's
  // line, so the turn reads as one. Between a row on the rail (or the opened summary's tail) and a row on it.
  // shortcut: two such rows in a row leave the first off the rail; rare, mark from the next rail backwards if it shows up.
  const onRail = (row: DomElement | null | undefined) => !!row && (row.hasAttribute("data-cp-on-rail") || !!row.querySelector(":scope > div > [data-cp-indent]"));
  const markOnRail = (row: DomElement | null | undefined) => {
    if (!row || row.hasAttribute("data-cp-merged-away") || row.querySelector(":scope > div > [data-cp-indent]")) return;
    const between = onRail(visible(row.previousElementSibling, "previousElementSibling")) && !!railOf(visible(row.nextElementSibling, "nextElementSibling"));
    between ? row.setAttribute("data-cp-on-rail", "") : row.removeAttribute("data-cp-on-rail");
    if (between) row.previousElementSibling?.setAttribute("data-cp-before-rail", ""); // only where the CSS looks; its :has decides
  };
  const markEnd = (row: DomElement | null | undefined) => {
    const rail = railOf(row), next = visible(row?.nextElementSibling, "nextElementSibling");
    if (rail && next) next.hasAttribute("data-history-row-id") && !railOf(next) && !next.hasAttribute("data-cp-on-rail") ? rail.setAttribute("data-cp-indent-end", "") : rail.removeAttribute("data-cp-indent-end");
  };
  for (const row of within(roots, "[data-history-row-id]")) [visible(row.previousElementSibling, "previousElementSibling"), row, visible(row.nextElementSibling, "nextElementSibling")].forEach(markOnRail);
  for (const rail of within(roots, "[data-cp-indent]")) for (const row of [rail.closest("[data-history-row-id]")]) [visible(row?.previousElementSibling, "previousElementSibling"), visible(row?.nextElementSibling, "nextElementSibling")].forEach(markOnRail);
  regone.forEach((row) => markOnRail(visible(row.nextElementSibling, "nextElementSibling")));
  for (const rail of within(roots, "[data-cp-indent]")) markEnd(rail.closest("[data-history-row-id]"));
  for (const row of within(roots, "[data-history-row-id]")) markEnd(visible(row.previousElementSibling, "previousElementSibling"));
  regone.forEach(markEnd);
  // Labels mounted or changed in this batch; a running label's new text (the next step) rises in like the plugin merged row's.
  for (const label of new Set([...within(roots, LABEL), ...roots.map((root) => root.closest(LABEL))])) {
    if (!label) continue;
    const wasRunning = label.hasAttribute("data-cp-running-label");
    markRunning(label);
    if (wasRunning && label.hasAttribute("data-cp-running-label") && roots.some((root) => root.parentElement === label && root.hasAttribute("dir")))
      label.setAttribute("data-cp-swap", label.getAttribute("data-cp-swap") === "a" ? "b" : "a");
  }
  // Also when only its text re-renders, so the card is an ancestor of the root.
  for (const card of new Set([...within(roots, CTX), ...roots.map((root) => root.closest(CTX))])) if (card) tagContextCard(card);
  for (const panel of new Set([...within(roots, BG_PANEL), ...roots.map((root) => root.closest(BG_PANEL))])) if (panel) tagBackgroundWork(panel);
}

/**
 * The background tasks panel: each row's text is [title, command?, facts ("Shell · 1m 4s"), stop error?]. Facts is the last text
 * with a " · " (a command before it may hold one too); while the task runs it holds the live timer's span.
 */
function tagBackgroundWork(panel: DomElement) {
  for (const title of Array.from(panel.querySelectorAll("div > [dir]:first-child"))) {
    const text = title.parentElement;
    if (!text || text.closest('button, [role="button"]')) continue;
    const kids = Array.from(text.children);
    // "Waiting…" and error notices are single texts, not tasks.
    if (kids.length < 2) continue;
    const facts = kids.filter((kid) => kid.textContent?.includes(" · ")).pop();
    text.setAttribute("data-cp-part", "bg-text");
    text.parentElement?.setAttribute("data-cp-part", "bg-row");
    text.parentElement?.parentElement?.setAttribute("data-cp-part", "bg-item");
    toggleAttr(text.parentElement, "data-cp-live", !!facts?.querySelector("span"));
    const factsAt = facts ? kids.indexOf(facts) : -1;
    kids.forEach((kid, at) => {
      const part = at === 0 ? "bg-title" : kid === facts ? "bg-facts" : at < factsAt ? "bg-cmd" : "bg-error";
      kid.setAttribute("data-cp-part", part);
      // Both are cut to one line; the tooltip shows them whole.
      if (part === "bg-cmd" || part === "bg-title") kid.setAttribute("title", kid.textContent ?? "");
    });
  }
}
