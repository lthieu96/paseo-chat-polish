// The composer's model and thinking pickers: a provider rail, model counts, default levels and descriptions.
import { Platform } from "react-native";
import { t } from "../i18n";
import { BOT_ICON, PROVIDER_ICONS } from "../provider-icons";
import { within, type ComputedStyle, type DomElement, type WebDocument } from "./dom";
import { CTX, PERMISSION, PLAN, POP, QUESTION, SURFACE, IN_SURFACE, TAG } from "./selectors";

declare const document: WebDocument;
declare function getComputedStyle(el: DomElement): ComputedStyle;
declare function requestAnimationFrame(cb: () => void): number;
declare function setTimeout(cb: () => void, ms: number): number;

/** A provider as the model selector's rail shows it, from Paseo's provider snapshot. */
export interface RailProvider {
  id: string;
  label: string;
  status: "ready" | "loading" | "error" | "unavailable";
  iconSvg?: string;
  models: Array<{ label: string; thinking: Array<{ label: string; description?: string; isDefault: boolean }> }>;
}

const MODEL_POP = `${POP}[${TAG}="models"]`;
const THINKING_POP = `${POP}[${TAG}="thinking"]`;
// Paseo 0.18.2's picker: a search header, then its provider rail (hidden while searching, and when only one provider can be picked) beside the open pane.
const PICKER_ROOT = '[data-testid="model-picker"]';
const PASEO_RAIL = '[data-testid="model-picker-rail"]';
const PROVIDER_ROW = "model-provider-";
const PANE = '[data-testid="model-picker-list"]';
const LIST = '[data-testid="model-picker-model-list"]';
const SEARCH = '[data-testid="model-search-input"]';
const SETTINGS = '[data-testid^="selector-header-settings-"]';
const MODEL_ROW = '[data-testid^="model-row-"]';
const HEADER = `${MODEL_POP} [data-cp-part="header"]`;
// Every row of the model list: models, the older-models fold, profiles and Create profile.
const ROWS = `:is(${MODEL_ROW}, [data-testid^="model-fold-"], [data-testid="model-profiles-empty"], [data-testid^="model-profile-row-"])`;
// A choice in one of the composer's pickers (models, thinking, mode: the popovers tagged with TAG).
const PICKER_ROW = `:is([data-combobox-option-index] > :is(button, [role="option"]), ${MODEL_ROW})`;
const PICKER = `${POP}[${TAG}] ${PICKER_ROW}`;

// The plugin's rail replaces Paseo's, which stays mounted (hidden) so the plugin's rail can drive it. Rows are inset 6px with a 2px gap, as
// in the design, but keep Paseo's 36px pitch (34px + 2px): its list positions and scrolls them by that height.
export const MODEL_SELECTOR_CSS = `
${MODEL_POP} { width: 440px !important; min-width: 440px !important; max-width: 440px !important; display: grid !important; grid-template-columns: 172px minmax(0, 1fr); grid-template-rows: auto minmax(0, 1fr); border-radius: 12px !important; border-color: var(--cp-rule) !important; overflow: hidden !important; }
${MODEL_POP} > div:first-child, ${MODEL_POP} ${PICKER_ROOT} { display: contents !important; }
${MODEL_POP} [data-cp-part="search"] { grid-column: 1 / -1; grid-row: 1; }
/* The search header's divider: a rule, as inside every floating surface. */
${MODEL_POP} :is([data-cp-part="search"], [data-cp-part="search"] div) { border-color: var(--cp-rule) !important; }
${MODEL_POP} [data-cp-part="body"] { grid-column: 2; grid-row: 2; min-width: 0 !important; min-height: 0 !important; }
/* Search results span every provider, so the rail steps aside, as Paseo's own does. */
${MODEL_POP}[data-cp-searching] [data-cp-rail] { display: none !important; }
${MODEL_POP}[data-cp-searching] [data-cp-part="body"] { grid-column: 1 / -1; }
${MODEL_POP} ${PASEO_RAIL} { display: none !important; }
${HEADER} { padding-left: 14px !important; }
${HEADER} > [data-cp-part="title"] { font-size: 12px !important; font-weight: 600 !important; color: var(--cp-fg) !important; }
${HEADER} > [data-cp-part="title"]::after { content: attr(data-cp-count); margin-left: 6px; font-size: 11px; font-weight: 400; color: var(--cp-muted); }
${MODEL_POP} ${LIST}, [data-cp-rail] { -webkit-mask-image: linear-gradient(to bottom, #000 calc(100% - 14px), transparent); mask-image: linear-gradient(to bottom, #000 calc(100% - 14px), transparent); }
[data-cp-rail] { padding-bottom: 14px !important; }
${MODEL_POP} ${ROWS} { height: 34px !important; margin: 1px 6px !important; border-radius: 6px; }
${MODEL_POP} ${ROWS} > div { padding: 0 6px 0 8px !important; gap: 8px !important; }
${MODEL_POP} ${ROWS}:not(${MODEL_ROW}) > div > div:nth-child(2) > :first-child { font-size: 13px !important; }
${MODEL_POP} ${ROWS}:not(${MODEL_ROW}) > div > div:nth-child(2) > :not(:first-child) { font-size: 12px !important; }
/* Only the current model's name is at full strength. */
${MODEL_POP} ${MODEL_ROW}:not([data-cp-picked]) [data-cp-part="model-text"] > div:first-child { color: color-mix(in srgb, var(--cp-fg) 80%, transparent) !important; }
${MODEL_POP} ${MODEL_ROW} > div > div:first-child { display: none !important; }
${MODEL_POP} ${MODEL_ROW} > div > div:nth-child(2) { flex: 1 1 auto !important; min-width: 0 !important; align-items: baseline !important; }
${MODEL_POP} [data-cp-part="model-text"] > div:last-child { min-width: 0 !important; white-space: nowrap !important; overflow: hidden !important; text-overflow: ellipsis !important; }
${MODEL_POP} ${MODEL_ROW} > div > div:last-child { display: contents !important; }
${MODEL_POP} ${MODEL_ROW} > div > div:last-child > div:first-child { order: -1; width: 16px !important; }
${MODEL_POP} ${MODEL_ROW} svg { stroke: var(--cp-accent) !important; }

[data-cp-rail] { grid-column: 1; grid-row: 2 / 4; display: flex; flex-direction: column; gap: 2px; padding: 6px; overflow-y: auto; min-height: 0; background: rgba(0, 0, 0, 0.14); border-right: 1px solid var(--cp-rule); }
/* A 14% black rail is a mid grey on a light popup; a faint tint of the text color keeps it a step down. */
:root:is(.light, .pluginLight) [data-cp-rail] { background: color-mix(in srgb, var(--cp-fg) 5%, transparent); }
:root:is(.light, .pluginLight) [data-cp-tip] { box-shadow: 0 8px 24px rgba(0, 0, 0, 0.12); }
[data-cp-rail] button { all: unset; box-sizing: border-box; position: relative; display: flex; align-items: center; gap: 8px; flex-shrink: 0; height: 28px; padding: 0 8px; border-radius: 6px; font-size: 13px; color: var(--cp-fg); cursor: pointer; }
/* A press lands on the button itself, so redrawing its icon, name or status mid-press doesn't lose the click. */
[data-cp-rail] button > * { pointer-events: none; }
[data-cp-rail] button:hover { background: var(--cp-control); }
[data-cp-rail] button[aria-current="true"] { background: var(--cp-control); font-weight: 500; }
[data-cp-rail] button[aria-current="true"]::before { content: ""; position: absolute; left: -4px; top: 8px; bottom: 8px; width: 2px; border-radius: 999px; background: var(--cp-accent); }
[data-cp-rail] button[aria-disabled="true"] { opacity: 0.45; cursor: default; }
[data-cp-rail] button[aria-disabled="true"]:hover { background: transparent; }
[data-cp-rail] hr { border: 0; height: 1px; margin: 4px 2px; background: var(--cp-rule); flex-shrink: 0; }
[data-cp-rail] [data-cp-icon] { display: flex; align-items: center; justify-content: center; width: 14px; height: 14px; flex-shrink: 0; color: var(--cp-muted); font-size: 11px; font-weight: 600; }
[data-cp-rail] svg { width: 14px; height: 14px; }
[data-cp-rail] [data-cp-label] { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
[data-cp-rail] [data-cp-status="loading"] svg { color: var(--cp-muted); animation: cp-spin 1s linear infinite; }
@media (prefers-reduced-motion: reduce) { [data-cp-rail] [data-cp-status="loading"] svg { animation: none !important; } }
[data-cp-rail] [data-cp-status="error"] svg { color: #e06c75; }
@keyframes cp-spin { to { transform: rotate(360deg); } }
[data-cp-tip] { position: absolute; z-index: 1; display: none; max-width: 220px; padding: 8px 10px; border-radius: 8px; border: 1px solid var(--cp-rule); background: var(--cp-sunken); box-shadow: 0 8px 24px rgba(0, 0, 0, 0.4); font-size: 12px; line-height: 1.45; color: var(--cp-muted); overflow-wrap: anywhere; pointer-events: none; }
[data-cp-tip] b { display: block; margin-bottom: 2px; font-weight: 600; color: var(--cp-fg); }

/* Composer pickers: the current choice keeps a fill; the pointer's row and keyboard focus light a step more; Paseo's own fill (its
   keyboard cursor, on the thinking list's first row when it opens) is hidden. Other popups keep Paseo's own highlights. */
${PICKER}:not([data-cp-picked]):not(:hover):not(:focus-visible) { background-color: transparent !important; }
${PICKER}[data-cp-picked] { background-color: color-mix(in srgb, var(--cp-control), var(--cp-fg) 7%) !important; }
${PICKER}:is(:hover, :focus-visible) { background-color: color-mix(in srgb, var(--cp-control), var(--cp-fg) 12%) !important; }
:root:is(.light, .pluginLight) ${PICKER}[data-cp-picked] { background-color: color-mix(in srgb, var(--cp-raised), var(--cp-fg) 5%) !important; }
:root:is(.light, .pluginLight) ${PICKER}:is(:hover, :focus-visible) { background-color: color-mix(in srgb, var(--cp-raised), var(--cp-fg) 9%) !important; }
${THINKING_POP} { border-radius: 12px !important; border-color: var(--cp-rule) !important; }
${THINKING_POP}[data-cp-described] { width: 420px !important; }
${THINKING_POP} :is(button, [role="option"]) { min-height: 28px !important; margin: 0 4px !important; padding: 0 8px !important; gap: 8px !important; }
${THINKING_POP} :is(button, [role="option"]) > div:nth-child(2) > :first-child, ${MODEL_POP} ${MODEL_ROW} > div > div:nth-child(2) > :first-child { font-size: 13px !important; font-weight: 500 !important; }
${THINKING_POP} :is(button, [role="option"]) > div:first-child { visibility: hidden !important; }
${THINKING_POP} :is(button, [role="option"])[data-cp-part="checked"] > div:first-child { display: none !important; }
${THINKING_POP} :is(button, [role="option"]) > div:nth-child(3) { order: -1; }
${THINKING_POP} :is(button, [role="option"]) > div:nth-child(3) svg { stroke: var(--cp-accent) !important; }
${THINKING_POP} :is(button, [role="option"]) > div:nth-child(2) { flex: 1 1 auto !important; min-width: 0 !important; flex-direction: row !important; align-items: center !important; gap: 8px !important; }
[data-cp-default] { flex-shrink: 0; padding: 0 6px; border: 1px solid var(--cp-rule); border-radius: 999px; font-size: 11px; line-height: 16px; color: var(--cp-muted); }
[data-cp-desc] { min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-size: 12px; color: var(--cp-muted); }
[data-cp-hint] { position: absolute; right: 12px; bottom: calc(100% + 8px); padding: 3px 10px; border: 1px solid var(--cp-rule); border-radius: 999px; background: var(--cp-raised); font-size: 12px; line-height: 16px; white-space: nowrap; color: var(--cp-muted); pointer-events: none; }
/* Popup surfaces use 20px squircles; nested surfaces keep their own radius scale. */
@supports (corner-shape: squircle) {
  ${SURFACE}, ${THINKING_POP}, ${MODEL_POP}, ${CTX}, [data-testid="turn-metrics-details"], [data-testid="chat-outline-preview"], ${PERMISSION}, ${QUESTION}, [data-cp-part="dialog"] { border-radius: 20px !important; corner-shape: squircle; }
  ${IN_SURFACE} :is(button, [role="button"], [role="menuitem"], [role="option"], a[href]) { border-radius: 16px !important; corner-shape: squircle; }
  ${PLAN} { border-radius: 24px !important; corner-shape: squircle; }
}
`;

let railProviders: RailProvider[] = [];

/** Feeds the model selector the host's providers; call again whenever Paseo's provider snapshot changes. */
export function setRailProviders(list: RailProvider[]) {
  railProviders = list;
  if (Platform.OS !== "web" || typeof document === "undefined") return;
  for (const pop of Array.from(document.querySelectorAll(MODEL_POP))) decorateModels(pop);
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c);
const lucide = (paths: string) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;
const BOOKMARK = lucide('<path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/>');
const LOADER = lucide('<path d="M21 12a9 9 0 1 1-6.219-8.56"/>');
const ALERT = lucide('<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>');

const safeSvg = (svg?: string) => (svg && /^<svg[\s>]/.test(svg) && !/<script|\son\w+=/i.test(svg) ? svg : undefined);
const iconFor = (p: RailProvider) => PROVIDER_ICONS[p.id] ?? safeSvg(p.iconSvg) ?? BOT_ICON;

const railHtml = new WeakMap<DomElement, string>();
let clickedThinking: { chip: DomElement; at: number } | undefined;
let pickedModelAt = 0;
/** The composer's picker chips, and the one whose picker is open. */
const CHIPS = '[data-testid="combined-model-selector"], [data-testid="agent-thinking-selector"], [data-testid="mode-control"]';
let openedBy: DomElement | undefined;
let clickedModeAt = 0;

export function noteClick(event: { target: unknown; clientX: number; clientY: number }) {
  const target = event.target as DomElement | null;
  const picker = target?.closest?.(CHIPS);
  if (picker) openedBy = picker;
  // Paseo closes an open picker through a backdrop over the whole window, so clicking another chip only closed it. Open that one too,
  // once Paseo is done closing; clicking the same chip still just closes its picker.
  else if (openedBy && document.querySelector(POP) && !target?.closest?.(POP)) {
    const under = document.elementsFromPoint(event.clientX, event.clientY).map((el) => el.closest(CHIPS)).find((el) => el);
    if (under && under !== openedBy) setTimeout(() => under.click(), 0);
  }
  const chip = target?.closest?.('[data-testid="agent-thinking-selector"]');
  if (chip) clickedThinking = { chip, at: Date.now() };
  // Any other click (the mode chip, a menu) means the next popover isn't the thinking list; clicks inside an open popover keep it.
  else if (!target?.closest?.(POP)) clickedThinking = undefined;
  if (target?.closest?.(`${MODEL_POP} ${MODEL_ROW}`)) pickedModelAt = Date.now();
  if (target?.closest?.('[data-testid="mode-control"]')) clickedModeAt = Date.now();
  else if (!target?.closest?.(POP)) clickedModeAt = 0;
}

/** Marks and decorates Paseo's model and thinking popovers as they open or change view. */
export function decoratePopovers(roots: DomElement[]) {
  const pops = new Set<DomElement>();
  for (const root of roots) {
    const inside = root.closest(POP);
    if (inside) pops.add(inside);
    else for (const pop of within([root], POP)) pops.add(pop);
  }
  for (const pop of pops) {
    if (pop.querySelector(PICKER_ROOT)) {
      pop.setAttribute(TAG, "models");
      decorateModels(pop);
    } else if (clickedThinking && Date.now() - clickedThinking.at < 2000) {
      decorateThinking(pop, clickedThinking.chip);
    } else if (Date.now() - clickedModeAt < 2000 && !pop.hasAttribute(TAG)) pop.setAttribute(TAG, "mode");
    if (pop.hasAttribute(TAG)) markPicked(pop);
  }
}

/**
 * The composer's pickers mark the current choice with a fill (data-cp-picked), as well as its check. Paseo's own fill there is its
 * keyboard cursor, which the thinking list parks on its first row when it opens, so a row that wasn't chosen looked picked; CSS hides
 * that fill and lights the pointer's row and keyboard focus instead (MODEL_SELECTOR_CSS).
 */
function markPicked(pop: DomElement) {
  for (const row of Array.from(pop.querySelectorAll(PICKER_ROW))) {
    // Model rows say so (aria-selected); thinking and mode rows only show their check, a third child after icon and label.
    const picked = row.matches(MODEL_ROW) ? row.getAttribute("aria-selected") === "true" : row.children.length > 2;
    if (picked !== row.hasAttribute("data-cp-picked")) picked ? row.setAttribute("data-cp-picked", "") : row.removeAttribute("data-cp-picked");
  }
}

/** The providers in each popover's own Paseo rail (id to name), the ones that can be picked. Searching unmounts that rail, so remember them. */
const pickable = new WeakMap<DomElement, Map<string, string>>();

/** The left provider rail, the model count and shorter descriptions. Paseo's own list still does the selecting. */
function decorateModels(pop: DomElement) {
  const root = pop.querySelector(PICKER_ROOT);
  if (!root) return;
  const own = pop.querySelector(PASEO_RAIL)?.querySelectorAll(`[data-testid^="${PROVIDER_ROW}"]`);
  if (own) pickable.set(pop, new Map(Array.from(own).map((row) => [row.getAttribute("data-testid")!.slice(PROVIDER_ROW.length), row.textContent ?? ""])));
  const offered = pickable.get(pop);
  const canSwitch = !!offered;
  // Paseo's rail is hidden, so a provider the snapshot lacks (late, or failed) still shows here, under the name in that rail.
  const providers = offered ? Array.from(offered, ([id, label]) => railProviders.find((p) => p.id === id) ?? { id, label, status: "ready" as const, models: [] }) : railProviders;
  const searching = !!(pop.querySelector(SEARCH) as { value?: string } | null)?.value;
  searching ? pop.setAttribute("data-cp-searching", "") : pop.removeAttribute("data-cp-searching");
  // The open pane names its provider through its settings button; the Profiles pane has none.
  const current = searching ? undefined : (pop.querySelector(SETTINGS)?.getAttribute("data-testid")?.slice("selector-header-settings-".length) ?? "profiles");

  root.firstElementChild?.setAttribute("data-cp-part", "search");
  root.children[1]?.setAttribute("data-cp-part", "body");
  const header = Array.from(pop.querySelector(PANE)?.children ?? []).find((el) => !el.matches(LIST) && el.querySelector(`${SETTINGS}, [data-testid="model-profiles-edit"]`));
  header?.setAttribute("data-cp-part", "header");
  const title = header?.firstElementChild;
  title?.setAttribute("data-cp-part", "title");
  // Counted from the provider list, not the rows: Paseo's list mounts only what's in view and folds older models.
  const count = railProviders.find((p) => p.id === current)?.models.length;
  // Paseo reuses the title between panes, so a pane without a count (Profiles) drops the last one.
  if (title && count) title.setAttribute("data-cp-count", count === 1 ? t("web.modelCountOne") : t("web.modelCount", { n: count }));
  else title?.removeAttribute("data-cp-count");
  // "Opus 5.5 · Latest release" under "Opus 5.5" (or "Claude · Opus 5.5 · …" in search results): the name is already on the row.
  for (const text of Array.from(pop.querySelectorAll(`${MODEL_ROW} [data-cp-part="model-text"]`))) {
    const name = text.firstElementChild?.textContent ?? "";
    const node = text.children.length > 1 ? text.lastElementChild?.firstChild : undefined;
    const value = node?.nodeValue;
    if (!node || !value || !name) continue;
    const trimmed = value.startsWith(`${name} · `) ? value.slice(name.length + 3) : value.replace(` · ${name} · `, " · ");
    if (trimmed !== value) node.nodeValue = trimmed;
  }

  let rail = Array.from(pop.children).find((el) => el.hasAttribute("data-cp-rail"));
  const opening = !rail;
  if (!rail) {
    rail = document.createElement("div");
    rail.setAttribute("data-cp-rail", "");
    const font = pop.querySelector("input");
    if (font) rail.style.setProperty("font-family", getComputedStyle(font).fontFamily);
    wireRail(pop, rail);
    pop.appendChild(rail);
  }
  const item = (id: string, label: string, icon: string, extra = "") =>
    `<button type="button" data-cp-provider="${esc(id)}" title="${esc(label)}" aria-current="${id === current}"${!canSwitch && id !== current ? ' aria-disabled="true"' : ""}><span data-cp-icon>${icon}</span><span data-cp-label>${esc(label)}</span>${extra}</button>`;
  const status = (p: RailProvider) =>
    p.status === "loading" ? `<span data-cp-icon data-cp-status="loading">${LOADER}</span>` : p.status === "error" || p.status === "unavailable" ? `<span data-cp-icon data-cp-status="error">${ALERT}</span>` : "";
  const html = [canSwitch ? `${item("profiles", t("web.profiles"), BOOKMARK)}<hr>` : "", ...providers.map((p) => item(p.id, p.label, iconFor(p), status(p)))].join("");
  if (railHtml.get(rail) !== html) {
    updateRail(rail, html);
    railHtml.set(rail, html);
  }
  const active = rail.querySelector('[aria-current="true"]');
  const offset = active ? active.getBoundingClientRect().top - rail.getBoundingClientRect().top : 0;
  if (opening && offset > rail.getBoundingClientRect().height - 36) rail.scrollTop += offset - 120;
}

/** Keeps the buttons that stay: replacing one mid-press loses its click, and providers refresh just as the picker opens. */
function updateRail(rail: DomElement, html: string) {
  const fresh = document.createElement("div");
  fresh.innerHTML = html;
  const next = Array.from(fresh.children);
  const id = (el?: DomElement) => el?.getAttribute("data-cp-provider");
  if (rail.children.length !== next.length || next.some((el, i) => id(el) !== id(rail.children[i]))) {
    rail.innerHTML = html;
    return;
  }
  next.forEach((el, i) => {
    const button = rail.children[i];
    const current = el.getAttribute("aria-current");
    if (current) button.setAttribute("aria-current", current);
    if (button.innerHTML !== el.innerHTML) button.innerHTML = el.innerHTML;
  });
}

function wireRail(pop: DomElement, rail: DomElement) {
  const tip = document.createElement("div");
  tip.setAttribute("data-cp-tip", "");
  pop.appendChild(tip);
  const itemOf = (target: unknown) => (target as DomElement | null)?.closest?.("[data-cp-provider]") ?? null;
  rail.addEventListener("click", (event) => {
    const item = itemOf(event.target);
    if (!item || item.getAttribute("aria-disabled") === "true" || item.getAttribute("aria-current") === "true") return;
    const id = item.getAttribute("data-cp-provider")!;
    // Drive Paseo's own (hidden) rail; it can mount a frame late.
    let tries = 0;
    const open = () => {
      const row = pop.querySelector(id === "profiles" ? '[data-testid="model-picker-rail-profiles"]' : `[data-testid="${PROVIDER_ROW}${id}"]`);
      if (row) row.click();
      else if (++tries < 30) requestAnimationFrame(open);
    };
    open();
  });
  rail.addEventListener("mouseover", (event) => {
    const item = itemOf(event.target);
    if (!item || item.getAttribute("aria-disabled") !== "true") return tip.style.setProperty("display", "none");
    const here = railProviders.find((p) => p.id === pop.querySelector('[data-cp-provider][aria-current="true"]')?.getAttribute("data-cp-provider"));
    const there = item.textContent ?? "";
    tip.innerHTML = `<b>${esc(t("web.newChatsOnly"))}</b>${esc(t("web.providerStays", { provider: here?.label ?? t("web.itsProvider"), name: there }))}`;
    const box = pop.getBoundingClientRect();
    const at = item.getBoundingClientRect();
    tip.style.setProperty("left", `${at.right - box.left - 24}px`);
    tip.style.setProperty("top", `${at.bottom - box.top + 4}px`);
    tip.style.setProperty("display", "block");
  });
  rail.addEventListener("mouseleave", () => tip.style.setProperty("display", "none"));
  // A model row cut off by its ellipsis shows its whole name and description on hover.
  pop.addEventListener("mouseover", (event) => {
    const row = (event.target as DomElement | null)?.closest?.(MODEL_ROW);
    if (!row && (event.target as DomElement | null)?.closest?.("[data-cp-rail]")) return;
    const parts = Array.from(row?.querySelector('[data-cp-part="model-text"]')?.children ?? []);
    if (!row || !parts.some((el) => el.scrollWidth > el.clientWidth)) return tip.style.setProperty("display", "none");
    const [name = "", description = ""] = parts.map((el) => el.textContent ?? "");
    tip.innerHTML = `<b>${esc(name)}</b>${esc(description)}`;
    const box = pop.getBoundingClientRect();
    const at = row.getBoundingClientRect();
    tip.style.setProperty("left", `${at.left - box.left + 8}px`);
    tip.style.setProperty("display", "block");
    // The popover clips its overflow, so a row near the bottom gets the tip above it.
    const below = at.bottom + 4 + tip.getBoundingClientRect().height <= box.bottom;
    tip.style.setProperty("top", `${below ? at.bottom - box.top + 4 : at.top - box.top - 4 - tip.getBoundingClientRect().height}px`);
  });
  pop.addEventListener("mouseleave", () => tip.style.setProperty("display", "none"));
}

/** The model a composer's chips show, matched by its label and, when labels repeat across providers, its thinking option count. */
function findModel(label: string | undefined, thinkingCount?: number) {
  const named = railProviders.flatMap((p) => p.models).filter((m) => m.label === label);
  return named.find((m) => thinkingCount === undefined || m.thinking.length === thinkingCount) ?? named[0];
}

// Paseo shows its own wording for thinking levels ("Extra high" for xhigh), so compare loosely.
const level = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "").replace(/^extra/, "x");

const chipText = (scope: DomElement, testId: string) => scope.querySelector(`[data-testid="${testId}"]`)?.textContent?.trim() ?? "";
// Some providers' thinking chip is an icon only; its accessibility label still names the level.
const thinkingText = (scope: DomElement) => /\((.+)\)$/.exec(scope.querySelector('[data-testid="agent-thinking-selector"]')?.getAttribute("aria-label") ?? "")?.[1] ?? chipText(scope, "agent-thinking-selector");

/** Adds what Paseo's thinking list leaves out: the model's default level and, when the provider has them, descriptions. */
function decorateThinking(pop: DomElement, chip: DomElement) {
  const composer = chip.closest('[data-testid="message-input-root"]') ?? document.documentElement;
  const labels = Array.from(pop.querySelectorAll(':is(button, [role="option"]) > div:nth-child(2)'));
  const model = findModel(chipText(composer, "combined-model-selector"), labels.length);
  if (!model) return;
  pop.setAttribute(TAG, "thinking");
  // Paseo 0.20 draws the levels as options, not buttons.
  for (const button of Array.from(pop.querySelectorAll('button, [role="option"]'))) if (button.children.length > 2) button.setAttribute("data-cp-part", "checked");
  if (model.thinking.some((t) => t.description)) pop.setAttribute("data-cp-described", "");
  // Paseo lists the model's options in order; a search filter (over six options) breaks that, so match by name then.
  const inOrder = labels.length === model.thinking.length;
  labels.forEach((el, i) => {
    const option = inOrder ? model.thinking[i] : model.thinking.find((t) => level(t.label) === level(el.firstElementChild?.textContent ?? ""));
    if (!option || el.querySelector("[data-cp-default], [data-cp-desc]")) return;
    for (const [attr, value] of [["data-cp-default", option.isDefault ? t("web.default") : ""], ["data-cp-desc", option.description ?? ""]] as const) {
      if (!value) continue;
      const span = document.createElement("span");
      span.setAttribute(attr, "");
      span.textContent = value;
      el.appendChild(span);
    }
  });
}

const seenChips = new WeakMap<DomElement, { model: string; thinking: string }>();

/** Paseo silently moves thinking to the new model's default when the old level doesn't exist there; say so. */
export function noteThinkingFallback() {
  for (const composer of Array.from(document.querySelectorAll('[data-testid="message-input-root"]'))) {
    const now = { model: chipText(composer, "combined-model-selector"), thinking: composer.querySelector('[data-testid="agent-thinking-selector"]') ? thinkingText(composer) : "" };
    const before = seenChips.get(composer);
    seenChips.set(composer, now);
    if (!before || before.model === now.model || !before.thinking || !now.thinking || before.thinking === now.thinking) continue;
    if (Date.now() - pickedModelAt > 3000) continue;
    const model = findModel(now.model);
    if (!model || model.thinking.some((t) => level(t.label) === level(before.thinking))) continue;
    composer.querySelector("[data-cp-hint]")?.remove();
    const hint = document.createElement("div");
    hint.setAttribute("data-cp-hint", "");
    hint.textContent = t("web.thinkingFallback", { before: before.thinking, model: now.model, now: now.thinking });
    composer.appendChild(hint);
    setTimeout(() => hint.remove(), 6000);
  }
}
