// The Chat Polish design for what Paseo draws itself: chat chrome, composer, cards, popovers, tool rows and markdown.
import { icon } from "./icons";
import { BUBBLE, CHIP, CODE_BLOCK, CTX, CTX_HEAD, LANG, LIMIT, MD, MERMAID_SOURCE, MSG, DOC_MD, PERMISSION, PLAN, POP, QUESTION, ROW, ROW_HEAD, ROW_ICON, SLASH, SLASH_GLIDE_MS, SURFACE, IN_SURFACE, LISTBOX, TAG, TRACK_PANEL, USAGE, WORKING_BOX } from "./selectors";

// Values come from CSS variables set by setNativeColors (restyle.ts), so a theme switch restyles without re-tagging.

const FOOTER = '[data-cp-part="footer"]';
// Turn stats (Paseo 0.17.2) carries its testid on the box inside its button, which pads it to 22px.
const FOOTER_ICON = ':is(button[aria-label="Copy turn"], [data-testid="assistant-fork-menu-trigger"], [data-testid="turn-metrics-trigger"])';
const COMPOSER_BUTTON =
  ':is([data-testid="message-input-attach-button"], [data-testid^="agent-feature-"], [data-testid="workspace-create-submit"], [data-testid="context-window-meter"], button[aria-label^="Context window"], button:is([aria-label="Open agent features"], [aria-label="Start dictation"], [aria-label="Send message"], [aria-label="Queue message"], [aria-label="Stop agent"], [aria-label$="Voice mode"]))';

// Paseo steps the working dots' opacity from JS every ~160ms, which reads as slow and choppy. The same
// clockwise chase (dots 4, 6, 5, 3, 1, 2) as a CSS animation runs smoothly on the compositor.
// WORKING_BOX is the indicator's 14px box (tagged by tagParts; the dashboard preview draws one too), its first child Paseo's 2 × 3 grid.
// The dashboard's "Dots" loader tile ([data-cp-dots]) shares the animation.
const DOT = `:is(${WORKING_BOX}, [data-cp-dots]) > div:first-child > div`;
const WORKING_DOTS = `${DOT} { animation: cp-dots 0.8s linear infinite !important; }
${[4, 5, 3, 0, 2, 1].map((step, i) => `${DOT}:nth-child(${i + 1}) { animation-delay: ${((step - 6) * 0.8) / 6}s !important; }`).join("\n")}
@keyframes cp-dots { 0% { opacity: 1; } 70%, 90% { opacity: 0.15; } 100% { opacity: 1; } }
/* Opacity only, so it keeps running under reduced motion: it is the only sign the agent is still working. */`;

// Other loaders (Dashboard → Messages → Working indicator): tagParts puts nine <i> over the box, Paseo's grid hides,
// and each loader draws with the dots it needs (or the overlay's ::before). Sizes scale the whole box.
// The dashboard's loader tiles carry their own overlay ([data-cp-loader][data-cp-tile="name"]) so each tile animates whatever is chosen globally.
const L = (name: string) => `:is(:root[data-cp-rt-loader="${name}"] [data-cp-loader]:not([data-cp-tile]), [data-cp-loader][data-cp-tile="${name}"])`;
const RING = [0, 1, 2, 3, 4, 5, 6, 7];
const LOADERS = `
${WORKING_BOX} { position: relative; }
:root[data-cp-rt-loader-size="m"] ${WORKING_BOX} { transform: scale(1.15); }
:root[data-cp-rt-loader-size="l"] ${WORKING_BOX} { transform: scale(1.3); }
[data-cp-loader] { display: none; position: absolute; inset: 0; pointer-events: none; color: var(--cp-fg); }
:root[data-cp-rt-loader] ${WORKING_BOX} > div:first-child { visibility: hidden; }
:root[data-cp-rt-loader] [data-cp-loader], [data-cp-loader][data-cp-tile] { display: block; }
[data-cp-loader] > i { position: absolute; display: none; border-radius: 50%; background: currentColor; }
${[...Array(9)].map((_, i) => `[data-cp-loader] > i:nth-child(${i + 1}) { --i: ${i}; --c: ${i % 3}; --r: ${Math.floor(i / 3)}; --m: ${Math.max(Math.abs((i % 3) - 1), Math.abs(Math.floor(i / 3) - 1))}; --s: ${[0, 1, 2, 5, 4, 3, 6, 7, 8].indexOf(i)}; }`).join("\n")}
@keyframes cp-tail { 0% { opacity: 1; } 100% { opacity: 0.15; } }
@keyframes cp-spin { to { transform: rotate(360deg); } }
${L("sparkle")}::before { content: "·"; position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; font: 13px/1 var(--cp-mono); color: var(--cp-accent); animation: cp-sparkle 1.2s steps(1) infinite; }
@keyframes cp-sparkle { 0% { content: "·"; } 10% { content: "✢"; } 20% { content: "✳"; } 30% { content: "✶"; } 40% { content: "✻"; } 50% { content: "✽"; } 60% { content: "✻"; } 70% { content: "✶"; } 80% { content: "✳"; } 90% { content: "✢"; } }
${L("spokes")} > i:nth-child(-n+8) { display: block; left: 50%; top: 50%; width: 1.4px; height: 3.6px; margin: -1.8px 0 0 -0.7px; border-radius: 1px; transform: rotate(calc(var(--i) * 45deg)) translateY(-4.4px); animation: cp-tail 0.9s linear infinite; animation-delay: calc((var(--i) - 8) * 0.9s / 8); }
${L("dotring")} > i:nth-child(-n+8) { display: block; left: 50%; top: 50%; width: 2.4px; height: 2.4px; margin: -1.2px 0 0 -1.2px; transform: rotate(calc(var(--i) * 45deg)) translateY(-5px); animation: cp-tail 1s linear infinite; animation-delay: calc((var(--i) - 8) * 1s / 8); }
${L("orb")}::before { content: ""; position: absolute; inset: 3px; border-radius: 50%; background: radial-gradient(circle at 35% 35%, #fff 0, var(--cp-accent) 45%, color-mix(in srgb, var(--cp-accent), #000 40%) 100%); animation: cp-orb 2s ease-in-out infinite; }
@keyframes cp-orb { 0%, 100% { transform: scale(0.78); opacity: 0.75; } 50% { transform: scale(1); opacity: 1; } }
:is(${L("matrix")}, ${L("snake")}) > i { display: block; width: 2.6px; height: 2.6px; left: calc(1.5px + var(--c) * 4.2px); top: calc(1.5px + var(--r) * 4.2px); }
${L("matrix")} > i { animation: cp-matrix 1.4s cubic-bezier(0.4, 0, 0.2, 1) infinite; animation-delay: calc(var(--m) * 0.14s); }
@keyframes cp-matrix { 0%, 100% { opacity: 0.2; transform: scale(0.7); } 30% { opacity: 1; transform: scale(1.1); } 60% { opacity: 0.3; transform: scale(0.8); } }
${L("snake")} > i { animation: cp-snake 1.35s linear infinite; animation-delay: calc((var(--s) - 9) * 1.35s / 9); }
@keyframes cp-snake { 0% { opacity: 1; } 33% { opacity: 0.35; } 55%, 100% { opacity: 0.12; } }
/* Reduced motion stops the loaders that move (orb and matrix scale); the others only fade, and keep showing work in progress. */
@media (prefers-reduced-motion: reduce) { ${L("orb")}::before, ${L("matrix")} > i { animation: none !important; } }`;
// Shown when a row was first drawn open, so its own icon was never seen.
const WRENCH_MASK = icon("Wrench", '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>');
// The merged steps row's icon (views.tsx StepsItem), at the 1.5 stroke Paseo draws its icons with.
const LIST_TREE_MASK = icon("ListTree", '<g stroke-width="1.5"><path d="M8 5h13"/><path d="M13 12h8"/><path d="M13 19h8"/><path d="M3 10a2 2 0 0 0 2 2h3"/><path d="M3 5v12a2 2 0 0 0 2 2h3"/></g>');
const ON_RAIL = "[data-cp-on-rail]:has(+ [data-history-row-id] > div > [data-cp-indent])";
const SUMMARY_ICON = `[data-testid="turn-summary"] > ${ROW_ICON}`;
const REDRAW_MASK = icon("RefreshCw", '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>');
// Paseo renders a popover once hidden (inline opacity 0, or parked at -9999px) to measure it, then places it. Animating
// that first frame would override the hiding and flash the popover in the window corner, so motion starts once placed.
// On close, the context card is swapped for an exit copy without its FadeIn; animating that copy made it blink, so only
// the open card (FadeIn in its style) rises in.
// Pickers drawn like menus (28px rows inset 4px, 13/500 labels): every combobox but the model and thinking ones, which lay themselves
// out; the mode picker is tagged only so its current choice is filled (MODEL_SELECTOR_CSS) and keeps this layout.
const MENU_PICKER = `[data-testid="combobox-desktop-container"]:not([${TAG}="models"]):not([${TAG}="thinking"])`;
// Floating surfaces drawn alike: pickers, Paseo's menus (tagged by tagParts), Command Center.
// Paseo's own menus (role=menu, MenuSurface) open with an animation of their own (cut to 40ms by quickMenus); a second one on top
// fought it frame by frame, so only surfaces that open still get cp-pop.
const POPOVER = `:is(:is([data-testid="combobox-desktop-container"], [data-testid="chat-outline-preview"]):not([style*="opacity: 0"]), [data-testid="context-window-details"][style*="FadeIn"], :is([data-cp-setting-menu], ${LISTBOX}):not([hidden]):not([aria-hidden="true"]):not([data-state="closed"]):not([style*="opacity: 0"])):not([style*="-9999"], [style*="FadeOut"], [data-cp-glide], [data-cp-swap], [data-cp-ghost])`;

// The chat's own chrome from the "Chat Surfaces" design: turn footer, composer, prompts, outline rail.
const CHAT_CHROME_CSS = `
${FOOTER} { gap: 8px !important; min-height: 26px !important; align-items: center !important; }
${FOOTER} [data-cp-part="fork"] { width: 20px !important; height: 20px !important; }
${FOOTER} ${FOOTER_ICON} { width: 20px !important; height: 20px !important; padding: 3px !important; margin: 0 !important; }
/* The timing label (both its copies) and the working line's elapsed time. Not "> :last-child *": css-guard limits a generic subject to the parent's children. */
${FOOTER} [dir] { font-size: 12px !important; }
${FOOTER} > [role="button"]:last-child { flex: 0 1 auto !important; }
${BUBBLE} { transition: box-shadow 0.6s ease-out; }
[data-testid="user-message"][data-cp-flash] > div > div:not([data-testid]) { box-shadow: 0 0 0 1.5px var(--cp-accent); transition: none; }
[data-testid="turn-working-indicator"] > div > div:first-child { width: 20px !important; margin-left: 0 !important; align-items: center !important; }
${WORKING_DOTS}
${LOADERS}

/* Paseo's compaction marker (Collapse turns keeps it native) drawn like the plugin's notice: 6px rows, 12px icon and text, the rule's color. */
[data-history-row-id^="compaction_"] > div > div { padding: 6px 0 !important; gap: 10px !important; }
[data-history-row-id^="compaction_"] > div > div > div:empty { background-color: var(--cp-rule) !important; }
[data-history-row-id^="compaction_"] > div > div > div:not(:empty) { gap: 10px !important; }
[data-history-row-id^="compaction_"] [role="progressbar"] { width: 12px !important; height: 12px !important; }
[data-history-row-id^="compaction_"] [role="progressbar"] > div, [data-history-row-id^="compaction_"] [role="progressbar"] svg { width: 100% !important; height: 100% !important; inset: 0 !important; }
[data-history-row-id^="compaction_"] :is([role="progressbar"], svg) circle, [data-history-row-id^="compaction_"] svg :is(path, line, circle) { stroke: var(--cp-muted) !important; }
[data-history-row-id^="compaction_"] [dir] { font-size: 12px !important; color: var(--cp-muted) !important; }

/* Queued messages: a dashed "not sent yet" row, quiet 26px icon actions; send-now keeps the accent. */
[data-cp-part="queued"] { min-height: 36px !important; padding: 0 6px 0 12px !important; gap: 8px !important; align-items: center !important; box-sizing: border-box !important; border: 1px dashed var(--cp-rule) !important; border-radius: 12px !important; background-color: transparent !important; }
[data-cp-part="queued"] > div:first-child { flex: 1; min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; font-size: 13px !important; color: var(--cp-fg) !important; }
[data-cp-part="queued"] > div:last-child { gap: 0 !important; align-items: center !important; }
/* The actions are matched by position (edit, then send-now): Paseo builds differ in their tags and labels. */
[data-cp-part="queued"] > div:last-child > * { width: 26px !important; height: 26px !important; min-width: 0 !important; border: 0 !important; border-radius: 8px !important; background-color: transparent !important; box-shadow: none !important; }
[data-cp-part="queued"] > div:last-child > * * { background-color: transparent !important; }
[data-cp-part="queued"] > div:last-child > *:hover { background-color: var(--cp-control) !important; }
[data-cp-part="queued"] > div:last-child svg { width: 14px !important; height: 14px !important; }
/* The icons carry their stroke as an attribute (dark, for Paseo's filled buttons); CSS stroke overrides it. */
[data-cp-part="queued"] > div:last-child :is(svg, svg *) { stroke: var(--cp-muted) !important; }
[data-cp-part="queued"] > div:last-child > :last-child :is(svg, svg *) { stroke: var(--cp-accent) !important; }
[data-cp-part="queued"] > div:last-child > :last-child:is(:disabled, [aria-disabled="true"]) :is(svg, svg *) { stroke: var(--cp-muted) !important; }
[data-cp-part="queued"] > div:last-child > :is(:disabled, [aria-disabled="true"]) { opacity: 0.45 !important; }
[data-cp-part="queued"] > div:last-child > :is(:disabled, [aria-disabled="true"]):hover { background-color: transparent !important; }
/* Paseo 0.19 rows (li): the body holds an optional "Sent by" line, the preview (two lines in Paseo, one here) and attachment or provider
   switch lines; the actions end with Cancel, so send-now is the second to last. */
li[data-cp-part="queued"] { padding-top: 6px !important; padding-bottom: 6px !important; }
li[data-cp-part="queued"] > div:first-child { white-space: normal; gap: 2px !important; }
li[data-cp-part="queued"] > div:first-child > [dir] { display: block !important; -webkit-line-clamp: unset !important; white-space: nowrap !important; overflow: hidden !important; text-overflow: ellipsis !important; font-size: 13px !important; color: var(--cp-fg) !important; }
li[data-cp-part="queued"] > div:first-child > div [dir] { font-size: 11px !important; color: var(--cp-muted) !important; }
li[data-cp-part="queued"] > div:last-child > :last-child :is(svg, svg *) { stroke: var(--cp-muted) !important; }
li[data-cp-part="queued"] > div:last-child > :nth-last-child(2) :is(svg, svg *) { stroke: var(--cp-accent) !important; }

/* Popovers that open with no motion (pickers, the context card, the outline preview) rise in; Paseo's menus already animate. */
@keyframes cp-pop { from { opacity: 0; transform: translateY(2px) scale(0.99); } to { opacity: 1; transform: none; } }
${POPOVER} { animation: cp-pop 40ms cubic-bezier(0.16, 1, 0.3, 1) both !important; }
/* The composer's pickers and the context card open upward from a chip or the meter at their bottom left, so they grow from there. */
:is([data-testid="combobox-desktop-container"], [data-testid="context-window-details"]) { transform-origin: bottom left; }
/* Menus open quickly; dismiss them immediately without a closing transition. */
${SURFACE} { transition: none !important; animation-duration: 40ms !important; }
${SURFACE}:is([hidden], [aria-hidden="true"], [data-state="closed"], [style*="opacity: 0"], [style*="-9999"]),
[data-testid="chat-outline-preview"]:is([hidden], [aria-hidden="true"], [data-state="closed"], [style*="opacity: 0"], [style*="-9999"]) { animation: none !important; transition: none !important; }
@media (prefers-reduced-motion: reduce) { ${POPOVER} { animation: none !important; } }
/* Every floating surface shares one shape: all pickers, menus/listboxes, and Command Center. */
${SURFACE} { border-radius: 12px !important; border-color: var(--cp-rule) !important; box-shadow: 0 10px 28px rgba(0, 0, 0, 0.45) !important; }
[data-cp-setting-menu] { box-shadow: 0 4px 14px rgba(0, 0, 0, 0.22) !important; }
/* Dark raised sits too close to the page (1.15:1), so dark themes lift surfaces to control; light themes keep raised (white), as control is darker than the page there. */
${SURFACE} { background-color: var(--cp-control) !important; }
:root:is(.light, .pluginLight) ${SURFACE} { background-color: var(--cp-raised) !important; }
${IN_SURFACE} :is(button, [role="button"], [role="menuitem"], [role="option"], a[href]) { border-radius: 16px !important; }
/* Paseo 0.20's segmented controls in a popup (Usage options): pill options on a track in surface2, which the lifted popup color hid. */
${IN_SURFACE} [role="button"][aria-selected]:not([data-testid^="model-row-"], [data-testid^="command-center-tab-"]) { border-radius: 9999px !important; corner-shape: round; }
:root:not(.light, .pluginLight) ${IN_SURFACE} :has(> [role="button"][aria-selected]:not([data-testid^="model-row-"], [data-testid^="command-center-tab-"])) { background-color: color-mix(in srgb, var(--cp-control), #000 22%) !important; }
/* Reset inherited cursor styles throughout the popup; restore pointer only across active rows. */
${SURFACE}, ${IN_SURFACE} * { cursor: default !important; }
${IN_SURFACE} :is(input, textarea, [contenteditable="true"]) { cursor: text !important; }
${IN_SURFACE} :is(button, [role="button"], [role="menuitem"], [role="option"], a[href]):not(:disabled):not([aria-disabled="true"]),
${IN_SURFACE} :is(button, [role="button"], [role="menuitem"], [role="option"], a[href]):not(:disabled):not([aria-disabled="true"]) * { cursor: pointer !important; }
/* Paseo lights a hovered row with the surface color the restyle lifts popups to, so it vanished: the row under the pointer, or keyboard
   focus, lights a step up. Only those: Paseo's own active row (its keyboard cursor, parked on the first item when a menu opens) keeps
   Paseo's fill, so no second row lights. The composer's pickers draw their rows themselves (MODEL_SELECTOR_CSS). */
${IN_SURFACE} :is(button, [role="button"], [role="menuitem"], [role="option"], a[href]):not(:disabled):not([aria-disabled="true"]):is(:hover, :focus-visible) { background-color: color-mix(in srgb, var(--cp-control), var(--cp-fg) 12%) !important; }
:root:is(.light, .pluginLight) ${IN_SURFACE} :is(button, [role="button"], [role="menuitem"], [role="option"], a[href]):not(:disabled):not([aria-disabled="true"]):is(:hover, :focus-visible) { background-color: color-mix(in srgb, var(--cp-raised), var(--cp-fg) 8%) !important; }
/* Command Center's keyboard row (tagParts: data-cp-cc-on) lights a softer step up than a hovered row, so it reads on the lifted panel. */
[data-testid="command-center-panel"] button[data-cp-cc-on]:not(:hover) { background-color: color-mix(in srgb, var(--cp-control), var(--cp-fg) 8%) !important; }
:root:is(.light, .pluginLight) [data-testid="command-center-panel"] button[data-cp-cc-on]:not(:hover) { background-color: color-mix(in srgb, var(--cp-raised), var(--cp-fg) 6%) !important; }
/* Paseo focuses a menu's first item on open and lights it like a hovered one: with the pointer on another item, only that one lights
   (a picker's current choice keeps its fill). */
:root ${IN_SURFACE}:has(:is([role="menuitem"], [data-combobox-option-index] > :is(button, [role="option"])):hover) :is([role="menuitem"], [data-combobox-option-index] > :is(button, [role="option"])):not(:hover):not(:disabled):not([data-cp-picked]) { background-color: transparent !important; }
/* The composer's track panels (subagents, tasks) light a row on a child inset 4px; the fill goes there, not on the full-width row, or both show. */
:root ${TRACK_PANEL} [role="menuitem"]:not(:disabled):not([aria-disabled="true"]):is(:hover, :focus-visible) { background-color: transparent !important; }
${TRACK_PANEL} [role="menuitem"] > div { border-radius: 11px !important; }
@supports (corner-shape: squircle) { ${TRACK_PANEL} [role="menuitem"] > div { corner-shape: squircle; } }
${TRACK_PANEL} [role="menuitem"]:is(:hover, :focus-visible) > div { background-color: color-mix(in srgb, var(--cp-control), var(--cp-fg) 12%) !important; }
:root:is(.light, .pluginLight) ${TRACK_PANEL} [role="menuitem"]:is(:hover, :focus-visible) > div { background-color: color-mix(in srgb, var(--cp-raised), var(--cp-fg) 8%) !important; }
/* The click-away layer Paseo spreads over the window while a popup is open is a button, so the whole window showed a pointer;
   outside the popup the cursor stays an arrow. Menus name theirs ("…-backdrop"); a picker's is the box before it (tagParts). */
:is([data-testid$="-backdrop"], [data-cp-part="backdrop"]) { cursor: default !important; }
/* The sidebar's workspace hover card is a menu too (role=menu), but its rows ran edge to edge, so their 16px hover fill missed the
   card's corners. Inset them 4px like menu rows: 28px tall, 13px text, 14px icons, title 13/600, divider inset too. */
[data-cp-part="ws-card"] { padding: 4px !important; }
[data-cp-part="ws-card"] > * { min-height: 28px !important; padding: 0 8px !important; gap: 8px !important; align-items: center !important; }
[data-cp-part="ws-card"] > :first-child { min-height: 0 !important; padding: 8px 8px 6px !important; }
[data-cp-part="ws-card"] > :empty { min-height: 0 !important; height: 1px !important; margin: 4px 0 !important; padding: 0 !important; background-color: var(--cp-rule, var(--colors-border)) !important; }
[data-cp-part="ws-card"] svg { width: 14px !important; height: 14px !important; flex-shrink: 0; }
[data-cp-part="ws-card"] [dir] { font-size: 13px !important; line-height: 18px !important; }
[data-cp-part="ws-card"] > :first-child [dir] { font-weight: 600 !important; color: var(--cp-fg) !important; }
/* Between sessions only the newest card shows, gliding from the last one (watchHoverCards). */
[data-cp-gone] { visibility: hidden !important; }
@keyframes cp-glide-a { from { transform: translateY(var(--cp-from)); } }
@keyframes cp-glide-b { from { transform: translateY(var(--cp-from)); } }
[data-cp-part="ws-card"][data-cp-glide="a"]:not([style*="FadeOut"]) { animation: cp-glide-a 100ms cubic-bezier(0.33, 1, 0.68, 1) both !important; }
[data-cp-part="ws-card"][data-cp-glide="b"]:not([style*="FadeOut"]) { animation: cp-glide-b 100ms cubic-bezier(0.33, 1, 0.68, 1) both !important; }
@keyframes cp-icon-a { from { opacity: 0; transform: scale(0.95); } }
@keyframes cp-icon-b { from { opacity: 0; transform: scale(0.95); } }
[data-cp-part="ws-card"][data-cp-swap="a"] svg { animation: cp-icon-a 100ms cubic-bezier(0.23, 1, 0.32, 1) both; }
[data-cp-part="ws-card"][data-cp-swap="b"] svg { animation: cp-icon-b 100ms cubic-bezier(0.23, 1, 0.32, 1) both; }
@keyframes cp-swap-text-a { from { opacity: 0.35; transform: translateY(var(--cp-shift, 0px)); } }
@keyframes cp-swap-text-b { from { opacity: 0.35; transform: translateY(var(--cp-shift, 0px)); } }
[data-cp-part="ws-card"][data-cp-swap="a"] [dir] { animation: cp-swap-text-a 100ms cubic-bezier(0.33, 1, 0.68, 1) both; }
[data-cp-part="ws-card"][data-cp-swap="b"] [dir] { animation: cp-swap-text-b 100ms cubic-bezier(0.33, 1, 0.68, 1) both; }
@media (prefers-reduced-motion: reduce) { [data-cp-part="ws-card"]:is([data-cp-glide], [data-cp-swap]), [data-cp-part="ws-card"][data-cp-swap] :is(svg, [dir]) { animation: none !important; } }
/* Command Center keeps its taller palette rows, inset like every other surface's. */
/* Command Center marks a query's match with a filled box (a nested Text, the only spans there with a style class besides the
   file row's name and path, which carry testIDs). Draw it as accent text instead, like the plugin's other menus. */
[data-testid="command-center-panel"] [dir] > span[class*="unistyles"]:not([data-testid]) { background-color: transparent !important; color: var(--cp-accent, var(--colors-accent-bright)) !important; }
[data-testid="command-center-panel"] button:not([data-testid^="command-center-tab-"], [data-testid="command-center-sublist-back"]) { margin: 0 6px !important; padding: 8px 10px !important; border-radius: 6px !important; }
${MENU_PICKER} > div:first-child > div { padding: 4px 12px !important; }
/* The search field matches the rows: 13px text in a 32px strip. */
${MENU_PICKER} > div:first-child input { padding-top: 6px !important; padding-bottom: 6px !important; font-size: 13px !important; }
${MENU_PICKER} > div:nth-child(2) :is(button, [role="option"]) { min-height: 28px !important; margin: 0 4px !important; padding: 0 8px !important; }
/* Picker rows sit 4px inside a 12px card with a 1px border: 12 - 1 - 4 = 7px keeps their corners concentric with the card's. */
[data-testid="combobox-desktop-container"]:not([${TAG}="models"]) button { border-radius: 7px !important; }
/* Paseo 0.20 options: where squircles draw, IN_SURFACE's 16px (20px card - 4px inset) wins, as for 0.19's option rows. */
@supports not (corner-shape: squircle) { [data-testid="combobox-desktop-container"]:not([${TAG}="models"]) [role="option"] { border-radius: 7px !important; } }
/* An item's label: the first line of its text, which comes after its icon or, without one, first. Command Center nests some a level deeper. */
:is(:is(${MENU_PICKER} > div:nth-child(2) :is(button, [role="option"]), [data-cp-part="menu"] [role="menuitem"]) > div:nth-child(-n+2), [data-testid="command-center-panel"] button > div > div:first-child > div:nth-child(2)) > :first-child,
[data-testid="command-center-panel"] button > div > div:first-child > div:nth-child(2) > :first-child > [dir]:first-child { font-size: 13px !important; font-weight: 500 !important; }
/* The current value at the end of an item that opens a submenu. */
[data-cp-part="menu"] [role="menuitem"] > div:nth-child(2) > :first-child > [dir] { font-size: 13px !important; }

/* The sidebar's host picker draws its own rows (a combobox with children, not options): the menus' 28px rows, 13px/500 labels, 4px insets. */
[data-testid="combobox-desktop-container"]:not([${TAG}]):has([data-testid="sidebar-host-add"]) > div:first-child > div { padding: 4px 0 !important; }
:is([data-testid^="sidebar-host-row-"], [data-testid="sidebar-host-add"]) { min-height: 28px !important; padding: 4px 8px !important; margin: 0 4px !important; }
:is([data-testid^="sidebar-host-row-"] > div:nth-child(2) > :first-child > [dir], [data-testid="sidebar-host-add"] > [dir]) { font-size: 13px !important; font-weight: 500 !important; }


/* Paseo 0.18.2 lights the composer's frame a bright grey (surface4) on hover and focus; it steps from the outline to the border color instead. */
[data-cp-part="composer"] { border-color: var(--cp-rule) !important; }
[data-cp-part="composer"]:is(:hover, :focus-within) { border-color: var(--colors-border) !important; }
/* The header's split buttons (Open in editor, Commit) and the line before Commit's menu caret. */
:is([data-cp-part="split"], [data-testid="changes-primary-cta-caret"]) { border-color: var(--cp-rule) !important; }
[data-cp-part="composer"] { border-radius: 12px !important; padding: 14px 10px 10px 16px !important; gap: 20px !important; }
@supports (corner-shape: squircle) { [data-cp-part="composer"] { border-radius: 28px !important; corner-shape: squircle; } }
/* The composer's attachments (images, issues and PRs, files) take a softer corner than Paseo's 6px, in step with the composer's. */
:is([data-testid^="composer-"][data-testid$="-attachment-pill"], [data-testid="composer-pending-file-attachment"], [data-testid="attachment-summary"]) { border-radius: 10px !important; border-color: var(--cp-rule) !important; }
[data-testid^="composer-"][data-testid$="-attachment-pill"]:hover { border-color: var(--colors-border) !important; }
@supports (corner-shape: squircle) { :is([data-testid^="composer-"][data-testid$="-attachment-pill"], [data-testid="composer-pending-file-attachment"], [data-testid="attachment-summary"]) { border-radius: 20px !important; corner-shape: squircle; } }
/* Paseo 0.22's chips light their halves when pressed; keep that inside the rounder corners. */
[data-testid="attachment-line"] [data-testid$="-attachment-pill"] { overflow: hidden !important; }
/* The list its summary opens: two-line rows like the menus' items (13px/500 labels, 4px insets, no rules), no wider than it needs. */
${POP}:has([data-testid="attachment-list"]) { min-width: 0 !important; max-width: 400px !important; }
${MENU_PICKER}:has([data-testid="attachment-list"]) > div:first-child > div { padding: 4px 0 !important; }
[data-testid="attachment-list"] > div { min-height: 0 !important; margin: 0 4px !important; border-top-width: 0 !important; }
[data-testid="attachment-list"] > div > [role="button"]:first-child { min-height: 44px !important; padding: 4px 8px !important; gap: 10px !important; }
[data-testid="attachment-list"] > div > [role="button"]:first-child > div:nth-child(2) > :first-child { font-size: 13px !important; font-weight: 500 !important; }
[data-testid="attachment-list"] > div > [role="button"]:nth-child(2) { width: 28px !important; height: 28px !important; margin: 0 4px !important; }
/* Up to Paseo 0.21 each pill's remove button (the button right after it) sits on its top-right corner, smaller, instead of over the top-left one. */
[data-testid^="composer-"][data-testid$="-attachment-pill"] + [role="button"] { top: -6px !important; left: auto !important; right: -6px !important; width: 20px !important; height: 20px !important; border-radius: 10px !important; }
/* Fullscreen reuses the same box (from 0.17 with its toolbar hidden, not unmounted); Paseo gives it no padding there, so drop the card's. */
[data-testid="composer-fullscreen"] [data-cp-part="composer"] { padding: 0 !important; gap: 0 !important; border-radius: 0 !important; }
/* Paseo keeps the box two lines tall even when empty; let it size to its text instead (one line, up to 400px). */
/* Paseo pulls the toolbar 6px past both sides; keep it on the left (the + lines up with the text) but not the right, so Send sits as far from the edge as from the bottom. */
[data-cp-part="composer"] > div:last-child { margin-right: 0 !important; }
[data-testid="message-input-root"] textarea { field-sizing: content !important; height: auto !important; min-height: 21px !important; }
[data-testid="message-input-root"] [data-prompt-editor] { min-height: 21px !important; padding-right: 0 !important; }
[data-cp-part="input-extra"] { display: none !important; }
/* The / popup: one card like the plugin's pickers, its rows chips. Rows are matched by their label: the list's 4px end padding is a
   cell too, and sized like a row it left a blank strip under the last command. That padding gives the card its 4px top and bottom,
   so the card pads only the sides, and drops Paseo's 46px minimum (its 36px row plus that padding). */
${SLASH} > div { background-color: var(--cp-raised, var(--colors-surface1)) !important; border: 1px solid var(--cp-rule, var(--colors-border)) !important; border-radius: 16px !important; padding: 0 4px !important; min-height: 0 !important; gap: 0 !important; overflow: hidden !important; box-shadow: 0 10px 28px rgba(0, 0, 0, 0.35) !important; }
${SLASH} > div > div { background-color: transparent !important; border-width: 0 !important; border-radius: 0 !important; box-shadow: none !important; }
${SLASH} > div[data-cp-glide] { transition: height ${SLASH_GLIDE_MS}ms cubic-bezier(0.2, 0.8, 0.2, 1) !important; }
[data-cp-part="slash-list"] > div > div { padding: 0 !important; }
[data-cp-part="slash-list"] > div > div > [aria-label] { min-height: 32px !important; padding: 0 10px !important; border-radius: 11px !important; }
@supports (corner-shape: squircle) {
  ${SLASH} > div { border-radius: 28px !important; corner-shape: squircle; }
  [data-cp-part="slash-list"] > div > div > [aria-label] { border-radius: 18px !important; corner-shape: squircle; }
}
/* Row: icon, name, argument hint, description, tag. */
[data-cp-part="slash-list"] > div > div > [aria-label] > :nth-child(2) { font-size: 13px !important; font-weight: 500 !important; color: var(--cp-fg, var(--colors-foreground)) !important; }
${CHIP} { height: 24px !important; padding: 0 7px !important; border-radius: 8px !important; }
[data-cp-part="chip"] * { font-size: 13px !important; font-weight: 500 !important; }
[data-cp-part="chip"] > div > div:last-child:nth-child(3) { display: none !important; }
${CHIP}:hover { background-color: var(--cp-control) !important; }
[data-testid="message-input-root"] ${COMPOSER_BUTTON} { width: 26px !important; min-width: 26px !important; height: 26px !important; border-radius: 8px !important; }
[data-testid="message-input-root"] :is([data-testid="context-window-meter"], button[aria-label^="Context window"]) { border-radius: 999px !important; }
button[aria-label="Stop agent"] { background-color: var(--cp-control) !important; border: 1px solid var(--cp-rule) !important; }
button[aria-label="Stop agent"] svg { width: 11px !important; height: 11px !important; stroke: var(--cp-fg) !important; fill: var(--cp-fg) !important; }
/* Paseo 0.14 gives these pills a 32px min-height; its link back to a subagent's parent joins them. */
:is([data-testid="subagents-track-header"], [data-testid="background-work"], [data-testid="composer-diff-stat-pill"], [data-testid="composer-parent-agent-pill"]) { height: 24px !important; min-height: 24px !important; padding: 0 10px !important; border-radius: 999px !important; border-color: var(--cp-rule) !important; }
[data-testid="composer-parent-agent-pill"] { padding-left: 6px !important; background-color: var(--colors-surface0) !important; box-shadow: 0 0 0 4px var(--colors-surface0); }
[data-testid="background-work"] [dir] { font-size: 12px !important; }
/* Background tasks panel (tagged by tagBackgroundWork): a status dot, then the title with its elapsed time on the right over the command,
   each cut to one line (the tooltip has the rest), hairlines between tasks. Paseo stacked all three and wrapped long commands. */
[data-cp-part="bg-item"] { position: relative; }
[data-cp-part="bg-item"] + [data-cp-part="bg-item"]::before { content: ""; position: absolute; top: 0; left: 16px; right: 16px; height: 1px; background-color: var(--cp-rule); }
[data-cp-part="bg-row"] { min-height: 52px !important; padding: 8px 8px 8px 10px !important; gap: 10px !important; align-items: center !important; }
[data-cp-part="bg-row"]::before { content: ""; flex: none; align-self: flex-start; width: 6px; height: 6px; margin: 6px 2px 0; border-radius: 50%; background-color: var(--cp-muted); opacity: 0.5; }
/* A live task's dot breathes (opacity, which composites, rather than a box-shadow ring repainted every frame). */
[data-cp-part="bg-row"][data-cp-live]::before { background-color: var(--cp-ok); opacity: 1; animation: cp-bg-live 2s ease-in-out infinite; }
@keyframes cp-bg-live { 50% { opacity: 0.4; } }
[data-cp-part="bg-text"] { display: grid !important; grid-template-columns: minmax(0, 1fr) auto; column-gap: 12px; row-gap: 2px; align-items: baseline; }
[data-cp-part="bg-text"] > [dir] { line-height: 18px !important; white-space: nowrap !important; overflow: hidden; text-overflow: ellipsis; }
[data-cp-part="bg-title"] { grid-column: 1; grid-row: 1; font-size: 13px !important; font-weight: 500 !important; color: var(--cp-fg) !important; }
[data-cp-part="bg-facts"] { grid-column: 2; grid-row: 1; font-size: 12px !important; color: var(--cp-muted) !important; font-variant-numeric: tabular-nums; }
[data-cp-part="bg-cmd"] { grid-column: 1 / -1; font-family: var(--cp-mono) !important; font-size: var(--cp-code, 12px) !important; color: var(--cp-muted) !important; }
[data-cp-part="bg-error"] { grid-column: 1 / -1; font-size: 12px !important; color: var(--colors-status-danger) !important; }
[data-cp-part="bg-row"] > button { flex: none; height: 24px !important; min-height: 24px !important; padding: 0 10px !important; border: 1px solid var(--cp-rule) !important; }
[data-cp-part="bg-row"] > button [dir] { font-size: 12px !important; font-weight: 500 !important; color: var(--cp-muted) !important; }
[data-cp-part="bg-row"] > button:not(:disabled):is(:hover, :focus-visible) [dir] { color: var(--colors-status-danger) !important; }
[data-testid="composer-parent-agent-pill"] [dir] { font-size: 12px !important; }
/* A provider subagent's pane shows a link back to its parent where the composer would be: the composer's shape and the plugin's button. */
[data-testid="parent-agent-callout"] { border-radius: 12px !important; border-color: var(--cp-rule) !important; padding: 8px 8px 8px 14px !important; }
@supports (corner-shape: squircle) { [data-testid="parent-agent-callout"] { border-radius: 28px !important; corner-shape: squircle; } }
[data-testid="parent-agent-callout-open"] { height: 28px !important; min-height: 28px !important; padding: 0 12px !important; border-radius: 8px !important; background-color: transparent !important; border: 1px solid var(--cp-rule) !important; }
[data-testid="parent-agent-callout-open"] [dir] { font-size: 13px !important; font-weight: 500 !important; }
/* Scroll to bottom: a 36px floating control like the plugin's surfaces (rule border, lifted fill), not Paseo's 48px disc. Its margin keeps
   it centered in the 48px box Paseo positions. */
[data-testid="scroll-to-bottom-button"] { width: 36px !important; height: 36px !important; margin: 6px !important; border: 1px solid var(--cp-rule) !important; background-color: var(--cp-control) !important; box-shadow: 0 6px 18px rgba(0, 0, 0, 0.3) !important; }
:root:is(.light, .pluginLight) [data-testid="scroll-to-bottom-button"] { background-color: var(--cp-raised) !important; box-shadow: 0 4px 14px rgba(0, 0, 0, 0.12) !important; }
[data-testid="scroll-to-bottom-button"]:hover { background-color: color-mix(in srgb, var(--cp-control), var(--cp-fg) 12%) !important; }
:root:is(.light, .pluginLight) [data-testid="scroll-to-bottom-button"]:hover { background-color: color-mix(in srgb, var(--cp-raised), var(--cp-fg) 8%) !important; }
[data-testid="scroll-to-bottom-button"] svg { width: 16px !important; height: 16px !important; }
/* Tooltips read as captions: 12px text in a tighter box than menus. */
[role="tooltip"] { padding: 4px 8px !important; border-radius: 8px !important; border-color: var(--cp-rule, var(--colors-border)) !important; }
[role="tooltip"] > [dir] { font-size: 12px !important; line-height: 16px !important; }
/* Timeline sync failed: the card shape of permission prompts, its text at the chat's secondary size; Retry is a secondary button (SECONDARY). */
[data-testid="agent-timeline-sync-error"] { padding: 6px 6px 6px 14px !important; gap: 12px !important; border-radius: 12px !important; }
[data-testid="agent-timeline-sync-error"] > [dir] { font-size: 13px !important; }

${PERMISSION}, ${QUESTION} { padding: 12px 14px !important; border-color: var(--cp-rule) !important; border-radius: 12px !important; }
${PERMISSION} > div:first-child, [data-testid="question-form-current-question"] { font-weight: 500 !important; color: var(--cp-fg) !important; }
/* Paseo 0.14 renders the question, option labels and descriptions as markdown, which styles each paragraph inline. */
[data-testid="question-form-current-question"] .enrm-text > p { font-weight: 500 !important; color: var(--cp-fg) !important; }
${QUESTION} [role="radio"] > div > div:nth-child(2) > :first-child .enrm-text > p { color: var(--cp-fg) !important; }
[data-testid="question-form-option-description"] .enrm-text > p { font-size: 12px !important; line-height: 18px !important; }
[data-cp-part="permission-body"] > div > div:first-child { background-color: var(--cp-sunken) !important; border: 1px solid var(--cp-rule) !important; border-radius: 8px !important; overflow: hidden !important; }
/* Paseo 0.20 pads code 12px more at the bottom (room for a scrollbar), which reads as a lopsided box in the card. */
[data-cp-part="permission-body"] div:has(> * > * > [data-pmono]) { padding-bottom: 0 !important; }
[data-testid="permission-request-question"] { font-size: 12px !important; margin: 0 !important; }
${PERMISSION} > div:last-child, ${QUESTION} > div:last-child, ${PLAN} > div:last-child > div:last-child { justify-content: flex-end !important; }
/* Pressed buttons give a little (a transform, so nothing reflows). */
:is([data-cp-part="primary"], [data-cp-part="secondary"], [data-cp-compact] > button, [data-cp-redraw], [data-testid="scroll-to-bottom-button"], [data-testid="parent-agent-callout-open"]) { transition: transform 160ms cubic-bezier(0.23, 1, 0.32, 1), background-color 120ms ease, opacity 120ms ease; }
:is([data-cp-part="primary"], [data-cp-part="secondary"], [data-cp-compact] > button, [data-cp-redraw], [data-testid="scroll-to-bottom-button"], [data-testid="parent-agent-callout-open"]):not(:disabled):not([aria-disabled="true"]):active { transform: scale(0.97); }
@media (prefers-reduced-motion: reduce) { :is([data-cp-part="primary"], [data-cp-part="secondary"], [data-cp-compact] > button, [data-cp-redraw], [data-testid="scroll-to-bottom-button"], [data-testid="parent-agent-callout-open"]):active { transform: none; } }
:is([data-cp-part="primary"], [data-cp-part="secondary"]) { height: 28px !important; padding: 0 12px !important; border-radius: 8px !important; justify-content: center !important; }
[data-cp-part="primary"] *, [data-cp-part="secondary"] * { font-size: 13px !important; font-weight: 500 !important; }
[data-cp-part="secondary"] { background-color: transparent !important; border-color: var(--cp-rule) !important; }
[data-cp-part="primary"] { background-color: var(--cp-accent) !important; border-color: var(--cp-accent) !important; }
[data-cp-part="primary"] * { color: var(--cp-accent-fg) !important; font-weight: 600 !important; }
[data-cp-part="primary"] svg { stroke: var(--cp-accent-fg) !important; }
[data-cp-part="primary"][aria-disabled="true"] { opacity: 0.45 !important; }
/* The fills above hide Paseo's hover, so the buttons get their own: the plain one takes the control color, the accent one a step toward the text. */
[data-cp-part="secondary"]:not([aria-disabled="true"]):hover { background-color: var(--cp-control) !important; }
[data-cp-part="primary"]:not([aria-disabled="true"]):hover { background-color: color-mix(in srgb, var(--cp-accent), var(--cp-fg) 12%) !important; border-color: transparent !important; }
${QUESTION} [role="radio"] { padding: 7px 10px !important; }
${QUESTION} [role="radio"][aria-checked="true"] { background-color: var(--cp-control) !important; }
${QUESTION} [role="radio"] > div > div:first-child { width: 14px !important; height: 14px !important; margin-top: 4px !important; }
${QUESTION} [role="radio"][aria-checked="true"] > div > div:first-child { border-color: var(--cp-accent) !important; background-color: var(--cp-accent) !important; box-shadow: inset 0 0 0 3px var(--cp-control) !important; }
${QUESTION} [role="radio"] > div > div:nth-child(2) > :first-child { color: var(--cp-fg) !important; }
/* An option's description; an option with only a preview (0.12) has that in this slot, and it keeps Paseo's size. */
${QUESTION} [role="radio"] > div > div:nth-child(2) > :nth-child(2):not([data-testid="question-form-option-preview"]) { font-size: 12px !important; line-height: 18px !important; }
${PLAN} { border-radius: 12px !important; padding: 0 !important; gap: 0 !important; border-color: var(--cp-rule) !important; overflow: hidden !important; }
${PLAN} > button:first-child { padding: 12px 16px !important; border-bottom: 1px solid var(--cp-rule) !important; }
[data-cp-part="plan-head"] * { font-weight: 600 !important; }
${PLAN} > div:nth-child(2) { padding: 14px 16px !important; }
${PLAN} > div:last-child { padding: 10px 16px 12px !important; border-top: 1px solid var(--cp-rule) !important; }

[data-testid^="chat-outline-tick-"][aria-selected="true"] > div { background-color: var(--cp-accent) !important; }
[data-testid="chat-outline-preview"] { background-color: var(--cp-raised) !important; border-radius: 12px !important; box-shadow: 0 10px 28px rgba(0, 0, 0, 0.45) !important; }
[data-cp-part="outline-preview"] * { font-size: 13px !important; }
/* Between ticks, a copy of the last preview glides to the hovered tick until Paseo's next one takes over (ghostOutlinePreview). */
[data-testid="chat-outline-preview"][data-cp-ghost] { pointer-events: none; animation: none !important; transition: transform 100ms cubic-bezier(0.33, 1, 0.68, 1), opacity 100ms ease-out !important; }
[data-cp-ghost="out"] { opacity: 0; }
@keyframes cp-outline-in { from { transform: translateY(var(--cp-from, 0px)); } }
/* Starts where the copy's dimmed text was, so the swap has no blank frame. */
@keyframes cp-text-in { from { opacity: 0.35; transform: translateY(var(--cp-shift, 0px)); } }
[data-testid="chat-outline-preview"][data-cp-swap] { animation: cp-outline-in 100ms cubic-bezier(0.33, 1, 0.68, 1) both !important; }
[data-testid="chat-outline-preview"][data-cp-swap="new"] > * { animation: cp-text-in 100ms cubic-bezier(0.33, 1, 0.68, 1) both; }
[data-testid="chat-outline-preview"][data-cp-ghost] > * { transition: opacity 100ms ease-out; }
[data-testid="chat-outline-preview"][data-cp-ghost][data-cp-moved] > * { opacity: 0.35; }
@media (prefers-reduced-motion: reduce) { [data-testid="chat-outline-preview"]:is([data-cp-ghost], [data-cp-swap]), [data-cp-swap] > * { animation: none !important; transition: none !important; } }

/* Context window hover card: caps label, big percent with a bar (from data-cp-pct), plan pill, rounded limit bars, footer under a hairline. */
${CTX} { padding: 14px !important; gap: 14px !important; border-radius: 12px !important; border: 1px solid var(--cp-rule) !important; box-shadow: 0 6px 18px rgba(0, 0, 0, 0.3) !important; }
${CTX_HEAD} { display: grid !important; grid-template-columns: auto 1fr; column-gap: 6px; row-gap: 6px; align-items: baseline; }
${CTX_HEAD} > :nth-child(1) { grid-column: 1 / -1; font-size: 11px !important; font-weight: 600 !important; letter-spacing: 0.06em; text-transform: uppercase; color: var(--cp-muted) !important; }
${CTX_HEAD} > :nth-child(2) { grid-column: 1; grid-row: 2; }
${CTX_HEAD} > [data-cp-pct] { font-size: 0 !important; }
${CTX_HEAD} > [data-cp-pct]::before { content: attr(data-cp-pct) "%"; margin-right: 6px; font-size: 20px; font-weight: 600; font-variant-numeric: tabular-nums; color: var(--cp-fg); }
${CTX_HEAD} > [data-cp-pct]::after { content: "used"; font-size: 12px; color: var(--cp-muted); }
:root[data-cp-lang="zh"] ${CTX_HEAD} > [data-cp-pct]::after { content: "已用"; }
:root[data-cp-lang="ko"] ${CTX_HEAD} > [data-cp-pct]::after { content: "사용됨"; }
:root[data-cp-lang="ru"] ${CTX_HEAD} > [data-cp-pct]::after { content: "использовано"; }
${CTX_HEAD} > :nth-child(3) { grid-column: 2; grid-row: 2; justify-self: end; font-size: 12px !important; font-variant-numeric: tabular-nums; color: var(--cp-muted) !important; }
${CTX_HEAD}[data-cp-level]::after { content: ""; grid-column: 1 / -1; grid-row: 3; height: 4px; margin-top: 2px; border-radius: 999px; background: linear-gradient(to right, var(--cp-accent) var(--cp-pct), var(--cp-track) 0); }
${CTX_HEAD}[data-cp-level="high"]::after { background: linear-gradient(to right, var(--cp-warn) var(--cp-pct), var(--cp-track) 0); }
${CTX_HEAD} > :nth-child(4) { grid-column: 1 / -1; grid-row: 4; font-size: 12px !important; color: var(--cp-muted) !important; }
/* Paseo's divider (tagged by tagContextCard: the card's empty child); the Compact row sits where it used to be the 2nd child. */
[data-cp-part="ctx-rule"] { background-color: var(--cp-rule) !important; }
${USAGE} > div:first-child > div:nth-child(2) { font-size: 13px !important; font-weight: 500 !important; color: var(--cp-fg) !important; }
${USAGE} > div:first-child > div:nth-child(3) { background-color: transparent !important; border: 1px solid var(--cp-rule) !important; padding: 0 7px !important; }
[data-cp-part="usage-plan"] > div { font-size: 11px !important; }
${USAGE} > div:nth-child(2) { gap: 10px !important; }
${LIMIT} { margin: 0 !important; padding: 0 !important; }
[data-cp-part="limit-body"] { gap: 6px !important; }
[data-cp-part="limit-body"] > div:first-child > div:nth-child(2), [data-cp-part="limit-body"] > div:last-child { font-variant-numeric: tabular-nums; }
[data-cp-part="limit-bar"] { height: 4px !important; border-radius: 999px !important; background-color: var(--cp-track) !important; }
[data-cp-part="limit-bar"] > div { border-radius: 999px !important; }
${USAGE} > div:nth-child(3) { padding-top: 12px !important; border-top: 1px solid var(--cp-rule) !important; }
[data-cp-compact] { margin: -6px -6px 0; }
[data-cp-compact] > button { display: flex; flex: 1; align-items: center; gap: 8px; height: 30px; padding: 0 8px; border: 0; border-radius: 8px; background: transparent; color: var(--cp-fg); font: inherit; font-size: 12px; font-weight: 500; text-align: left; cursor: pointer; }
[data-cp-compact] > button:hover { background-color: color-mix(in srgb, var(--cp-control), var(--cp-fg) 12%); }
:root:is(.light, .pluginLight) [data-cp-compact] > button:hover { background-color: color-mix(in srgb, var(--cp-raised), var(--cp-fg) 8%); }
[data-cp-compact] > button > span:last-child { margin-left: auto; font-size: 11px; font-weight: 400; color: var(--cp-muted); }
[data-cp-compact][data-cp-level="high"] > button { color: var(--cp-warn); }
[data-cp-compact] > button[disabled] { opacity: 0.6; cursor: default; }
[data-cp-compact] svg { width: 13px; height: 13px; flex-shrink: 0; }
/* Paseo's card sits 8px above the meter and closes 100ms after the pointer leaves both; this strip bridges the gap. */
${CTX}::after { content: ""; position: absolute; left: 0; right: 0; top: 100%; height: 12px; }
${USAGE} > div:nth-child(4) { margin-top: -6px !important; }

/* Turn stats (Paseo 0.17) opens beside the context card: the same card, its title as the caps label, figures in tabular digits. */
[data-testid="turn-metrics-details"] { padding: 14px !important; gap: 10px !important; border-radius: 12px !important; border: 1px solid var(--cp-rule) !important; box-shadow: 0 6px 18px rgba(0, 0, 0, 0.3) !important; font-variant-numeric: tabular-nums; }
[data-testid="turn-metrics-details"] > :first-child { font-size: 11px !important; font-weight: 600 !important; letter-spacing: 0.06em; text-transform: uppercase; color: var(--cp-muted) !important; }

/* Paseo's Add project and Usage modals: the popovers' border and shadow, hairlines, a segmented control, quiet fields and lists, the
   card buttons, and Usage sources as outlined sections whose refresh shows on hover. */
[data-cp-part="dialog"] { border-color: var(--cp-rule) !important; border-radius: 12px !important; box-shadow: 0 10px 28px rgba(0, 0, 0, 0.45) !important; }
:root:is(.light, .pluginLight) [data-cp-part="dialog"] { box-shadow: 0 10px 28px rgba(0, 0, 0, 0.14) !important; }
:is([data-cp-part="dialog-head"], [data-cp-part="dialog-foot"]) { border-color: var(--cp-rule) !important; }
[data-cp-part="dialog-head"] button { border-radius: 6px !important; }
[data-cp-part="dialog-head"] button:hover { background-color: var(--cp-control) !important; }
[data-testid="add-project-flow-tabs"] { height: auto !important; padding: 2px !important; gap: 2px !important; border-radius: 10px !important; background-color: var(--cp-track) !important; }
[data-testid^="add-project-flow-tab-"] { border-radius: 8px !important; }
[data-testid^="add-project-flow-tab-"][aria-selected="true"] { background-color: color-mix(in srgb, var(--cp-control), var(--cp-fg) 10%) !important; box-shadow: 0 1px 2px rgba(0, 0, 0, 0.25); }
:root:is(.light, .pluginLight) [data-testid^="add-project-flow-tab-"][aria-selected="true"] { background-color: var(--colors-surface0) !important; box-shadow: 0 1px 2px rgba(0, 0, 0, 0.12), 0 0 0 1px var(--cp-rule); }
[data-testid^="add-project-flow-tab-"] [dir] { font-size: 13px !important; }
[data-testid^="add-project-flow-tab-"][aria-selected="true"] [dir] { color: var(--cp-fg) !important; font-weight: 500 !important; }
[data-cp-part="field"] { background-color: transparent !important; border-color: var(--cp-rule) !important; border-radius: 8px !important; }
[data-cp-part="field"]:focus-within { border-color: var(--cp-accent) !important; box-shadow: none !important; outline: none !important; }
[data-cp-part="field"] input { outline: none !important; }
[data-testid="add-project-flow-browse"][data-cp-part="secondary"] { height: 32px !important; }
[data-cp-part="pick-list"] { padding: 4px !important; background-color: transparent !important; border-color: var(--cp-rule) !important; border-radius: 10px !important; }
:is([data-testid^="add-project-flow-folder-"], [data-testid^="add-project-flow-repository-"]) { padding: 8px 10px !important; gap: 10px !important; border-width: 0 !important; border-radius: 8px !important; }
:is([data-testid^="add-project-flow-folder-"], [data-testid^="add-project-flow-repository-"]):hover { background-color: var(--cp-control) !important; }
[data-cp-part="pick-text"] > :first-child { font-size: 13px !important; font-weight: 500 !important; color: var(--cp-fg) !important; }
[data-cp-part="pick-path"] { font-family: var(--cp-mono) !important; font-size: var(--cp-code) !important; }
[data-testid="add-project-flow-location"] { background-color: transparent !important; border: 1px solid var(--cp-rule) !important; border-radius: 8px !important; }
[data-testid="add-project-flow-location"]:hover { background-color: var(--cp-control) !important; }
[data-cp-part="usage-card"] { background-color: transparent !important; border-color: var(--cp-rule) !important; border-radius: 10px !important; }
[data-cp-part="usage-name"] { font-size: 13px !important; font-weight: 500 !important; color: var(--cp-fg) !important; }
[data-cp-part="usage-card"] [data-cp-part="usage-plan"] { background-color: transparent !important; border-color: var(--cp-rule) !important; }
[data-cp-part="usage-plan"] > div { font-size: 11px !important; }
[data-cp-part="usage-card"] [data-testid="usage-refresh"] { opacity: 0.4; transition: opacity 120ms ease-out; }
[data-cp-part="usage-card"]:is(:hover, :focus-within) [data-testid="usage-refresh"] { opacity: 1; }
[data-testid="usage-login-error"] { color: var(--colors-status-danger) !important; }
[data-cp-part="usage-card"] [data-testid^="usage-pin-"][role="checkbox"] { margin: 0 -8px !important; padding: 6px 8px !important; border-radius: 8px !important; }
[data-cp-part="usage-card"] [data-testid^="usage-pin-"][role="checkbox"]:hover { background-color: var(--cp-control) !important; }
`;

export const NATIVE_CSS = `
/* followThemeColors (restyle.ts) sets these inline from Paseo's --colors-*; unset, menus drew with no fill at all, so Paseo's own
   colors stand in until it runs. */
:root { --cp-track: color-mix(in srgb, var(--cp-fg) 14%, transparent); --cp-fg: var(--colors-foreground); --cp-muted: var(--colors-foreground-muted); --cp-accent: var(--colors-accent); --cp-accent-fg: var(--colors-accent-foreground); --cp-raised: var(--colors-surface1); --cp-control: var(--colors-surface2); --cp-sunken: var(--colors-surface0); --cp-rule: color-mix(in srgb, var(--colors-border) 60%, transparent); --cp-ok: var(--colors-status-success); --cp-warn: var(--colors-status-warning); }
/* Settings pages (tagged by tagSettings): surfaces 12, controls 8, and one text field, 32px in a sunken well that lights up on focus.
   Settings has its own sidebar, so a reload there can come before the --cp-* colors are set: Paseo's own colors stand in. */
/* Borders, app-wide: hairlines (--cp-w-hair) split the window's regions; --cp-rule outlines what sits inside them (cards and their row
   dividers, fields, buttons, the composer); the full border color is the hover step, and text fields take the accent on focus. */
:is([data-cp-set="card"], [data-cp-set="card"] > *, [data-cp-set="control"]) { border-color: var(--cp-rule) !important; }
[data-cp-set="card"] { border-radius: 12px !important; }
[data-cp-set="control"] { height: 32px !important; min-height: 32px !important; padding-top: 0 !important; padding-bottom: 0 !important; border-radius: 8px !important; }
:is([data-cp-set="field"], [data-cp-set="area"]) { border: 1px solid var(--cp-rule) !important; border-radius: 8px !important; background-color: var(--cp-sunken, color-mix(in srgb, var(--colors-surface0), #000 15%)) !important; transition: border-color 120ms ease-out, box-shadow 120ms ease-out; }
/* Outlines Paseo draws in the full border color, by test id: Command Center's header, the sessions search, the empty-state and import
   buttons, the project cards, the worktree callout's button (drawn in the text color) and the session rows' status chips; in Settings,
   whatever parts.ts tagged "line" (badges, icon boxes, icon buttons). The buttons and cards keep the full border as their hover step. */
[data-testid="command-center-header"], [data-testid="sessions-search-input-container"], [data-testid^="open-project-"], [data-testid="schedules-empty-new"], [data-testid="new-workspace-import-session"], [data-testid^="worktree-setup-callout"] button, [data-testid^="worktree-setup-callout"] [role="button"], [data-testid^="agent-row-"] div, [data-cp-set="line"] { border-color: var(--cp-rule) !important; }
/* A combobox's search header (the first box in it) divides the list with a rule; by position, as "div:has(input)" was the costliest
   selector on a sidebar hover (every div in the app tried it). */
[data-testid="combobox-desktop-container"] > div > div:first-child { border-color: var(--cp-rule) !important; }
[data-testid^="open-project-"]:hover, [data-testid="schedules-empty-new"]:hover, [data-testid="new-workspace-import-session"]:hover, [data-testid^="worktree-setup-callout"] button:hover, [data-testid^="worktree-setup-callout"] [role="button"]:hover, button[data-cp-set="line"]:hover { border-color: var(--colors-border) !important; }
/* The stand-in above is a mid grey on a light page. */
:root:is(.light, .pluginLight) :is([data-cp-set="field"], [data-cp-set="area"]) { background-color: var(--cp-sunken, var(--colors-surface2)) !important; }
[data-cp-set="field"] { height: 32px !important; min-height: 32px !important; padding: 0 10px !important; }
:is([data-cp-set="field"], [data-cp-set="area"]):hover { border-color: var(--colors-border) !important; }
:is([data-cp-set="field"], [data-cp-set="area"]):focus-within { border-color: var(--cp-accent, var(--colors-accent)) !important; box-shadow: 0 0 0 3px color-mix(in srgb, var(--cp-accent, var(--colors-accent)) 25%, transparent) !important; }
/* The field draws focus; an input inside a wrapper field stays see-through. */
[data-cp-set-input] { outline: none !important; }
[data-cp-set-input]:not([data-cp-set]) { background-color: transparent !important; }
@supports (corner-shape: squircle) { [data-cp-set="card"] { border-radius: 28px !important; corner-shape: squircle; } }
/* Paseo's keyboard focus ring is its brand green on every theme; follow the theme's accent instead. */
:focus-visible { outline-color: var(--cp-accent, var(--colors-accent)) !important; }
${ROW_HEAD} > button { padding: 2px 8px 2px 12px !important; }
${ROW_ICON} { width: 20px !important; height: 20px !important; margin-right: 8px !important; }
${ROW_ICON} svg { width: 15px !important; height: 15px !important; }
/* Paseo swaps a row's icon for a chevron on hover and while open. Like the plugin's rows, keep the icon (cached by tagParts) and show the chevron at the row's end. */
${ROW_ICON}[data-cp-chev] { position: static !important; justify-content: flex-start !important; }
${ROW_ICON}[data-cp-chev]::before { content: ""; align-self: flex-start; flex-shrink: 0; width: 15px; height: 15px; margin: 2.5px 0 0 2px; background-color: var(--cp-muted); -webkit-mask: var(--cp-row-icon, ${WRENCH_MASK}) center / 15px no-repeat; mask: var(--cp-row-icon, ${WRENCH_MASK}) center / 15px no-repeat; }
/* At the reading column's edge (12px in from the button, which bleeds 13px past it), fading in and turning as the plugin's chevron does
   (Row in views.tsx: 80ms, 100ms). Paseo mounts it on hover and keeps the same element open, so the turn is a transition. */
@keyframes cp-chev-in { from { opacity: 0; } }
${ROW_ICON}[data-cp-chev] > div { position: absolute !important; right: 12px; top: 50%; width: 12px !important; height: 12px !important; margin-top: -6px; opacity: 0.7; display: flex !important; align-items: center !important; justify-content: center !important; animation: cp-chev-in 80ms cubic-bezier(0.23, 1, 0.32, 1) both; transition: transform 100ms cubic-bezier(0.23, 1, 0.32, 1); }
${ROW_ICON}[data-cp-chev] svg { width: 9px !important; height: 9px !important; }
${ROW_ICON}[data-cp-chev] + div { padding-right: 24px !important; }
[data-cp-part="row-label"] > [dir]:first-child { color: var(--cp-fg) !important; }
/* Row icons hidden per kind (Paseo's groups count as merged rows, its single calls as tool calls): the slot collapses; an open or hovered row keeps its chevron at the row's end. */
${([["tool-call-group", "steps"], ["turn-summary", "steps"], ["tool-call-badge", "tool"]] as const)
  .map(([testid, kind]) => {
    const slot = `:root[data-cp-rt-icon-${kind}="hide"] [data-testid="${testid}"] > ${ROW_ICON}`;
    return `${slot} { width: 0 !important; margin-right: 0 !important; }\n${slot}:not([data-cp-chev]) > svg, ${slot}[data-cp-chev]::before { display: none !important; }`;
  })
  .join("\n")}
/* Running rows draw a shimmer from a transparent copy of the labels laid over them: type changes go to both so they stay aligned. */
[data-cp-part="row-label"] [dir]:first-child { font-weight: 500 !important; }
[data-testid="tool-call-badge"] > ${ROW_HEAD} > button > [data-cp-part="row-label"] [dir]:nth-child(2) { font-family: var(--cp-mono) !important; font-size: calc(var(--cp-code) + 1px) !important; }
/* Same pitch as the plugin's rows (TIGHT in views.tsx): 36 between rows, 20 to the reply text on either side. */
[data-testid="tool-call-group"] { margin-top: var(--cp-d-row-top) !important; margin-bottom: var(--cp-d-row-bottom) !important; }
/* From Paseo 0.22.5 a plugin row in place of a step gets a step's gap (0, or 4px before text), not the 16px TIGHT is set against. Not the
   last row or one with its turn's footer (Paseo leaves no gap there), nor one on an opened turn's rail. */
[data-history-row-id^='["paseo-chat-polish",']:not(:last-child):not([data-cp-on-rail]) > div:only-child:not(:has(> [data-cp-indent])) { margin-bottom: 16px !important; }
/* The open-file button Paseo adds on hover is taller than the label; keep it from growing the row. */
[data-testid="tool-call-open-file"] { margin-top: -4px !important; margin-bottom: -4px !important; }
/* Expanded rows read like the plugin's: no filled header, children behind a 1px rule, details in a sunken block. */
${ROW_HEAD} { background-color: transparent !important; border-color: transparent !important; border-radius: 6px !important; }
:root[data-cp-rt-steps="full"] ${ROW_HEAD}:hover { background-color: var(--cp-raised) !important; }
/* Rows step back so the reply reads first: faded until hovered or opened (an open row's details follow its button), with no hover fill. Plugin rows do the same in views.tsx. */
:root:not([data-cp-rt-steps="full"]) ${ROW_HEAD}:last-child:not(:hover) { opacity: var(--cp-quiet); }
/* Loading rows (tagParts: data-cp-running) look like the plugin's running rows: full strength, the label at full color under the plugin's
   light sweep (data-cp-running-label, plugin-views.ts) in place of Paseo's gradient copy, and each new step's label rising in
   (data-cp-swap, as useSwap: from 0.25 and 4px below, 240ms). */
${ROW}[data-cp-running] > ${ROW_HEAD} { opacity: 1 !important; }
[data-cp-running-label] > [dir] { opacity: 1 !important; }
[data-cp-running-label] > div:not([dir]) { display: none !important; }
@keyframes cp-step-a { from { opacity: 0.25; transform: translateY(4px); } }
@keyframes cp-step-b { from { opacity: 0.25; transform: translateY(4px); } }
[data-cp-running-label][data-cp-swap="a"] > [dir] { animation: cp-step-a 240ms cubic-bezier(0.23, 1, 0.32, 1) both; }
[data-cp-running-label][data-cp-swap="b"] > [dir] { animation: cp-step-b 240ms cubic-bezier(0.23, 1, 0.32, 1) both; }
@media (prefers-reduced-motion: reduce) { [data-cp-running-label] > [dir] { animation: none !important; } }
/* An open turn summary's rows are list rows of their own, so its button is still the last child; tagParts marks it open. */
${ROW}[data-cp-open] > ${ROW_HEAD} { opacity: 1 !important; }
/* Collapse turns' summary is that display's merged steps row, so it reads like the plugin's: its ListTree icon (in the chosen icon set,
   drawn where Paseo's sits), and its spacing. The plugin row gets that from TIGHT plus Paseo's 16px between timeline items; the summary
   shares its prompt's item, so it adds both. Open, it sits on its rail with no gap. */
${SUMMARY_ICON} { --cp-row-icon: ${LIST_TREE_MASK} !important; position: relative; }
/* Idle, drawn where the hover rule (ROW_ICON[data-cp-chev]) puts it, 2px and 2.5px into the slot, so hovering doesn't move it. */
${SUMMARY_ICON}:not([data-cp-chev]) > div { opacity: 0; }
${SUMMARY_ICON}:not([data-cp-chev])::before { content: ""; position: absolute; left: 2px; top: 2.5px; width: 15px; height: 15px; background-color: var(--cp-muted); -webkit-mask: var(--cp-row-icon) center / 15px no-repeat; mask: var(--cp-row-icon) center / 15px no-repeat; }
:root[data-cp-rt-icon-steps="hide"] ${SUMMARY_ICON}::before { display: none !important; }
[data-testid="turn-summary"] { margin-top: calc(16px + var(--cp-d-row-top)) !important; }
[data-testid="turn-summary"]:not([data-cp-open]) { margin-bottom: calc(16px + var(--cp-d-row-bottom)) !important; }
/* An opened turn reads like the plugin's open merged row (StepsItem's Expand): its rail (tagParts: data-cp-indent) 9px in, in the rule
   color, rows 15px past it and flush, 3px from the summary (the tail, Paseo's 16px spacer under it). */
[data-cp-indent] { margin-left: 9px !important; padding-left: 15px !important; border-left-color: var(--cp-rule) !important; }
[data-cp-indent="tail"] { padding-bottom: 3px !important; }
[data-cp-indent] > [data-testid="tool-call-badge"] { margin-bottom: 0 !important; }
/* After the last row the rail runs 3px on and the reply follows as it does the plugin's open group; nothing follows on the rail, so a margin is safe. */
[data-cp-indent-end] { padding-bottom: 3px !important; margin-bottom: calc(16px + var(--cp-d-row-bottom)) !important; }
/* On the rail the plugin's rows sit flush, as in its own open group: no TIGHT margins (views.tsx), which space rows in the timeline. */
[data-cp-indent] > [data-cp-view] > * { margin-top: 0 !important; margin-bottom: 0 !important; }
[data-cp-merged-away] { display: none !important; }
/* A row Paseo keeps off an opened turn's rail (tagParts: data-cp-on-rail) draws the rail's line through its whole height, inside
   Paseo's 8px row inset and 9px in like the rail; only while the next row still sits on a rail, so a turn just closed drops it.
   Paseo's 16px gaps around it (no line could cross them) go: its own top margin and action row space it from the steps. */
${ON_RAIL} { overflow: hidden; }
${ON_RAIL} > div { position: relative; margin-bottom: 0 !important; }
${ON_RAIL} > div::before { content: ""; position: absolute; left: 17px; top: 0; bottom: -100px; border-left: 1px solid var(--cp-rule); pointer-events: none; }
[data-cp-before-rail]:has(+ [data-cp-on-rail] + [data-history-row-id] > div > [data-cp-indent]) > div { margin-bottom: 0 !important; } /* ON_RAIL's row before it (tagParts marks it: a :has on every row costs a restyle around each row that mounts); :has can't nest */
/* Text between the turn's rows is one more step of the list: close to the rows on both sides, the same gap above and below
   (msg-item, here the rail, holds the gap below). */
[data-cp-indent] > [data-testid="assistant-message"] { padding-top: 0 !important; padding-bottom: 0 !important; margin-top: calc(2 * var(--cp-d-pad)) !important; }
[data-cp-indent][data-cp-part="msg-item"] { padding-bottom: calc(2 * var(--cp-d-pad)) !important; }
/* A turn just opened: its rows (tagParts: data-cp-enter) rise in top-down, a few ms apart. Opacity and transform on the row's content, so the rail's
   line stays put: a plugin view's display: contents wrapper has no box to move, so its child does, and the steps the plugin lists in
   an opened turn (MergedSteps: data-cp-turn-steps) each take their turn. */
@keyframes cp-enter { from { opacity: 0; transform: translateY(-4px); } }
:is([data-cp-indent][data-cp-enter] > :not([data-cp-view]), [data-cp-indent][data-cp-enter] > [data-cp-view] > :not([data-cp-turn-steps]), [data-cp-indent][data-cp-enter] [data-cp-turn-steps] > *) { animation: cp-enter 160ms cubic-bezier(0.23, 1, 0.32, 1) calc(var(--cp-enter-delay, 0ms) + var(--cp-enter-step, 0ms)) both; }
${[2, 3, 4, 5, 6].map((n) => `[data-cp-turn-steps] > :nth-child(${n}) { --cp-enter-step: ${(n - 1) * 15}ms; }`).join("\n")}
[data-cp-turn-steps] > :nth-child(n + 7) { --cp-enter-step: 75ms; }
:is([data-cp-part="badge-body"], [data-cp-part="group-body"])[data-cp-enter] { animation: cp-enter 140ms cubic-bezier(0.23, 1, 0.32, 1) both; }
@media (prefers-reduced-motion: reduce) { [data-cp-indent][data-cp-enter] > *, [data-cp-indent][data-cp-enter] > * > *, [data-cp-turn-steps] > *, [data-cp-enter], ${ROW_ICON}[data-cp-chev] > div { animation: none !important; transition: none !important; } }
/* Paseo's own tools (tagParts: tool-section) as the plugin's input/output block: a small caps title, then label/value fields in the
   code font, 9/12 padding, sections split by the rule. */
[data-cp-part="badge-body"] > div { gap: 0 !important; }
[data-cp-part="tool-section"] { padding: 9px 12px !important; gap: 4px !important; border-color: var(--cp-rule) !important; }
[data-cp-part="tool-section"]:last-child { border-bottom-width: 0 !important; }
[data-cp-part="tool-section"] > [dir]:first-child { font-size: 10px !important; font-weight: 600 !important; letter-spacing: 0.8px; text-transform: uppercase; color: var(--cp-muted) !important; }
[data-cp-part="tool-section"] > [dir]:last-child { font-size: 13px !important; }
/* Long values scroll inside, as the plugin's block does past 320px. */
[data-cp-part="tool-section"] > div:not([dir]) { gap: 4px !important; max-height: 320px; overflow: auto; }
[data-cp-part="tool-section"] > div:not([dir]) > div { gap: 12px !important; }
[data-cp-part="tool-section"] > div:not([dir]) > div > [dir]:first-child { width: 96px !important; font-size: 12px !important; line-height: 18px !important; color: var(--cp-muted) !important; }
[data-cp-part="tool-section"] > div:not([dir]) > div > [dir]:last-child { font-family: var(--cp-mono) !important; font-size: var(--cp-code) !important; line-height: 18px !important; }
[data-testid="tool-call-badge"] > ${ROW_HEAD} > button > [data-cp-part="row-label"] > [dir]:nth-child(2) { color: var(--cp-muted) !important; }
[data-cp-part="group-body"] > div { max-height: none !important; }
[data-cp-part="group-body"] > div > div { padding: 4px 13px 0 41px !important; position: relative !important; }
[data-cp-part="group-body"] > div > div::before { content: ""; position: absolute; left: 22px; top: 6px; bottom: 12px; width: 1px; background: var(--cp-rule); }
/* Paseo 0.14 draws its own rail around a group's rows (a lone child; before 0.14 the rows sat here directly, two or more); the line above replaces it. */
[data-cp-part="group-body"] > div > div > div:only-child { margin-left: 0 !important; padding-left: 0 !important; border-left-width: 0 !important; }
[data-testid="tool-call-badge"] > div:nth-child(2) { margin: 6px 13px 4px 41px !important; border: 1px solid var(--cp-rule) !important; border-radius: 8px !important; background-color: var(--cp-sunken) !important; }
[data-cp-part="badge-body"] > div > div > div { background-color: transparent !important; }
/* Paseo nests a horizontal scroller inside the vertical one, so long lines showed their scrollbar only below the last line. One box scrolls both ways instead. */
[data-cp-part="detail-scroll"] { max-height: 320px !important; overflow: auto !important; }
[data-cp-part="detail-scroll"] div { overflow: visible !important; }
[data-testid="tool-call-badge"] { margin-bottom: 10px !important; }

${BUBBLE} { padding: 10px 14px !important; border-radius: 16px !important; }
@supports (corner-shape: squircle) { ${BUBBLE} { border-radius: 28px !important; corner-shape: squircle; } }
/* Paseo 0.14: "Sent by" over a prompt from another agent reads as a caption, and Show more under a long prompt as a quiet link. */
[data-testid="user-message"] > div > button { align-self: flex-end !important; min-height: 0 !important; height: auto !important; padding: 0 4px 4px !important; gap: 6px !important; }
[data-testid="user-message"] > div > button > [dir] { font-size: 12px !important; }
[data-testid="user-message"] > div > button svg { width: 13px !important; height: 13px !important; }
${BUBBLE} > button { margin-top: 8px !important; }
${BUBBLE} > button > [dir] { font-size: 12px !important; font-weight: 500 !important; color: var(--cp-muted, var(--colors-foreground-muted)) !important; }
/* Paseo's preview measures rows and text together, so beside attachments its cap, fade and Show more go; the plugin clamps the text alone. */
[data-cp-attach-clip] { max-height: none !important; }
[data-cp-attach-body] + div, [data-cp-attach] > button { display: none !important; }
/* Prompts take at most 60% of the chat (never under 360px, so they stay readable in a narrow pane). */
[data-testid="user-message"] > div { max-width: max(60%, min(100%, 360px)) !important; }
/* Attachments leave the bubble: thumbnails and file cards stack above it, right-aligned, and the bubble wraps only the text.
   tagParts marks the bubble (data-cp-attach) and each row: att-images (thumbnails) or att-files (issues, PRs, reviews, text). */
[data-cp-attach] { display: flex !important; flex-direction: column !important; align-items: flex-end !important; gap: 6px; padding: 0 !important; border-radius: 0 !important; background-color: transparent !important; }
[data-cp-attach-body] { display: flex !important; flex-direction: column !important; align-items: flex-end !important; gap: 6px; }
[data-cp-attach] [data-message-text] { padding: 10px 14px; border-radius: 16px; background-color: var(--colors-surface3); }
@supports (corner-shape: squircle) { [data-cp-attach] [data-message-text] { border-radius: 28px; corner-shape: squircle; } }
[data-cp-attach] :is([data-cp-part="att-images"], [data-cp-part="att-files"]) { justify-content: flex-end !important; gap: 6px !important; margin: 0 !important; }
[data-cp-part="att-images"] > * { width: 104px !important; height: 104px !important; border-radius: 12px !important; border: 1px solid var(--cp-rule) !important; transition: filter 120ms; }
[data-cp-part="att-images"] > :only-child { width: 240px !important; height: 160px !important; }
[data-cp-part="att-images"] > *:hover { filter: brightness(1.08); }
[data-cp-part="att-images"] > * > div, [data-cp-part="att-images"] > * > div > * { width: 100% !important; height: 100% !important; }
[data-cp-part="att-files"] > * { border-radius: 10px !important; border: 1px solid var(--cp-rule) !important; }
[data-cp-part="att-files"] > * > div { height: 48px !important; max-width: 280px !important; padding: 0 14px 0 8px !important; gap: 10px !important; background-color: var(--cp-raised) !important; }
[data-cp-part="att-icon"] { width: 32px !important; height: 32px !important; border-radius: 8px; background-color: var(--cp-control); }
[data-cp-part="att-files"] > * > div > :last-child > :first-child { font-size: 13px !important; font-weight: 500 !important; color: var(--cp-fg) !important; }
[data-cp-part="att-files"] > * > div > :last-child > :last-child { font-size: 12px !important; color: var(--cp-muted) !important; }
/* Density (Prefs.density) and faded row strength (Prefs.steps) as variables the rules below read; views.tsx matches them (TIGHT, QUIET). */
:root { --cp-d-item: 6px; --cp-d-pad: 4px; --cp-d-row-top: 2px; --cp-d-row-bottom: -8px; --cp-d-footer: 16px; --cp-d-prompt: 8px; --cp-d-li: 6px; --cp-quiet: 0.45; }
:root[data-cp-rt-density="compact"] { --cp-d-item: 2px; --cp-d-pad: 2px; --cp-d-row-top: 0px; --cp-d-row-bottom: -12px; --cp-d-footer: 12px; --cp-d-prompt: 0px; --cp-d-li: 3px; }
:root[data-cp-rt-density="spacious"] { --cp-d-item: 12px; --cp-d-pad: 6px; --cp-d-row-top: 5px; --cp-d-row-bottom: -3px; --cp-d-footer: 22px; --cp-d-prompt: 18px; --cp-d-li: 10px; }
:root[data-cp-rt-steps="dim"] { --cp-quiet: 0.3; }
:root[data-cp-rt-steps="soft"] { --cp-quiet: 0.65; }
/* Chat rhythm (15px text): 18 between paragraphs, 20 between text and step rows, ~21 to the turn footer, 28 from a prompt to its
   reply, 46 between turns. Paseo stacks three spacings per reply block (its item's 12/16 margin, 12 padding at a reply's ends,
   12 under each paragraph), which left 28 between paragraphs and pushed rows and prompts apart. */
/* As padding: in an opened turn (Paseo 0.14) the item is the turn's rail, and a margin would break its line. */
[data-cp-part="msg-item"] { margin-bottom: 0 !important; padding-bottom: var(--cp-d-item) !important; }
[data-testid="assistant-message"] { padding-top: var(--cp-d-pad) !important; padding-bottom: var(--cp-d-pad) !important; }
/* The timestamp and rewind row under a prompt only shows on hover; let it overlap the gap below instead of adding 32px to it. */
[data-testid="user-message-trailing-row"] { margin-top: 2px !important; margin-bottom: -5px !important; }
/* The turn footer, and the working line while the agent runs (it has the same fork button): close under reply text, which ends
   with spare padding, and about 20 under a step row, whose -8 bottom margin (TIGHT) would otherwise pull it in. */
[data-cp-part="footer-gap"] { margin-top: var(--cp-d-footer) !important; }
[data-cp-part="footer-gap"][data-cp-tight] { margin-top: 2px !important; }
[data-testid="user-message"] { margin-top: var(--cp-d-prompt) !important; }
[data-testid="user-message"] [data-message-text] { line-height: 1.55 !important; }

${MSG} span { line-height: 1.6 !important; }
${CODE_BLOCK} { background: var(--cp-sunken) !important; border-color: var(--cp-rule) !important; border-radius: 8px !important; padding: 12px 14px !important; }
${CODE_BLOCK} :is(div, span) { line-height: 1.5 !important; }
/* Code block A: the language in a header strip, with Paseo's copy button in it. B floats the language instead; C has none. */
:root:not([data-cp-rt-code="b"]):not([data-cp-rt-code="c"]) ${CODE_BLOCK}${LANG} { padding-top: 0 !important; }
:root:not([data-cp-rt-code="b"]):not([data-cp-rt-code="c"]) ${CODE_BLOCK}${LANG}::before { content: attr(data-paseo-markdown-language); margin: 0 -14px 10px; padding: 7px 14px; border-bottom: 1px solid var(--cp-rule); font-family: var(--cp-mono); font-size: 12px; line-height: 18px; color: var(--cp-muted); }
:root:not([data-cp-rt-code="b"]):not([data-cp-rt-code="c"]) ${CODE_BLOCK}${LANG} > :is(button[aria-label="Copy code"], [data-paseo-markdown-ignore]) { top: 5px !important; }
${[":not(:hover)", ":hover"].map((state, i) => `:root:not([data-cp-rt-code="b"]):not([data-cp-rt-code="c"]) ${CODE_BLOCK}${LANG} > button[aria-label="Copy code"]${state}, :root:not([data-cp-rt-code="b"]):not([data-cp-rt-code="c"]) ${CODE_BLOCK}${LANG} > [data-paseo-markdown-ignore] > button[aria-label="Copy code"]${state} { opacity: ${i ? 1 : 0.6} !important; }`).join("\n")}
/* Mermaid: the diagram itself is themed inside its frame (themeMermaid); the card matches code blocks, its zoom controls faint until hover. */
[data-testid="mermaid-viewport"] { background-color: var(--cp-sunken) !important; border-color: var(--cp-rule) !important; border-radius: 8px !important; }
[data-testid="mermaid-viewport"] [data-testid="zoomable-viewport-toolbar"] { opacity: 0.6; transition: opacity 0.15s; }
[data-testid="mermaid-viewport"]:hover [data-testid="zoomable-viewport-toolbar"] { opacity: 1; }
[data-testid="mermaid-viewport"]:not(:hover):not(:focus-within) [data-testid="zoomable-viewport-toolbar"] > button:disabled { opacity: 0 !important; }
/* Over a diagram's source, Paseo puts its "View diagram" button where the code block's copy button is; it sits beside it instead. */
[data-cp-part="diagram-toggle"] { right: 34px !important; opacity: 0.6; }
[data-cp-part="diagram-toggle"]:hover { opacity: 1; }
:root:not([data-cp-rt-code="b"]):not([data-cp-rt-code="c"]) [data-cp-part="diagram-toggle"] { top: 5px !important; }
/* Redraw (redrawDiagram) takes the toggle's spot; when Paseo adds its toggle after it, the toggle moves one further left. */
[data-cp-redraw] { display: none; position: absolute; top: 8px; right: 34px; width: 22px; height: 22px; padding: 0; border: 0; cursor: pointer; opacity: 0.6; background-color: var(--cp-muted); -webkit-mask: ${REDRAW_MASK} center / 14px no-repeat; mask: ${REDRAW_MASK} center / 14px no-repeat; }
:root:not([data-cp-rt-code="b"]):not([data-cp-rt-code="c"]) [data-cp-redraw] { top: 5px; }
${MERMAID_SOURCE} ~ [data-cp-redraw] { display: block; }
[data-cp-redraw]:hover { opacity: 1; }
[data-cp-redraw="failed"] { background-color: var(--cp-warn); opacity: 1; }
[data-cp-part="diagram-toggle"] ~ [data-cp-redraw], [data-cp-redrawn] > :is([data-paseo-markdown-language], [data-cp-redraw], [data-cp-part="diagram-toggle"]) { display: none !important; }
[data-cp-redraw] ~ [data-cp-part="diagram-toggle"] { right: 58px !important; }
[data-cp-redraw-card] { display: flex; justify-content: center; padding: 12px; cursor: zoom-in; border: 1px solid var(--cp-rule); border-radius: 8px; background-color: var(--cp-sunken); }
[data-cp-redraw-card] > iframe { display: block; width: 100%; height: 120px; border: 0; background: transparent; pointer-events: none; opacity: 0; transition: opacity 160ms cubic-bezier(0.23, 1, 0.32, 1); }
[data-cp-redrawn] [data-cp-redraw-card] > iframe { opacity: 1; }
[data-cp-diagram-full] { position: fixed; inset: 0; z-index: 2147483000; padding: 32px; background-color: var(--cp-sunken); cursor: zoom-out; }
[data-cp-diagram-full] > iframe { display: block; width: 100%; height: 100%; border: 0; background: transparent; pointer-events: none; }
/* Opens like Paseo's own diagram viewer next to it: a fade, the drawing settling from 0.98. Closing stays instant. */
[data-cp-diagram-full] { transition: opacity 200ms cubic-bezier(0.23, 1, 0.32, 1); }
[data-cp-diagram-full] > iframe { transition: transform 200ms cubic-bezier(0.23, 1, 0.32, 1); }
@starting-style { [data-cp-diagram-full] { opacity: 0; } [data-cp-diagram-full] > iframe { transform: scale(0.98); } }
@media (prefers-reduced-motion: reduce) { [data-cp-diagram-full] > iframe { transition: none; } }
:root { --cp-thumb-w: 200px; --cp-thumb-h: 128px; }
:root[data-cp-rt-images="large"] { --cp-thumb-w: 320px; --cp-thumb-h: 200px; }
:root[data-cp-rt-images="xlarge"] { --cp-thumb-w: 480px; --cp-thumb-h: 300px; }

/* The same design on Paseo 0.12's renderer. A whole reply is one block now, so the gap between paragraphs is its children's
   margin: the 0.11 spacing (item margin plus padding on both ends), with the 1.6 line height's leading on top. */
${DOC_MD} > * { margin-bottom: calc(var(--cp-d-item) + 2 * var(--cp-d-pad)) !important; }
${DOC_MD} > :last-child, ${DOC_MD} :is(blockquote, .enrm-admonition, li) > p:last-child { margin-bottom: 0 !important; }
${DOC_MD} :is(p, li, blockquote) { line-height: 1.6 !important; }
/* Paseo colors links with the accent, which a light theme tunes to 3:1 for fills; as text it needs 4.5:1, so it leans toward the text color. */
:root:is(.light, .pluginLight) ${DOC_MD} a { color: color-mix(in srgb, var(--cp-accent) 70%, var(--cp-fg)) !important; }
${DOC_MD} code { border-radius: 4px !important; padding: 1px 4px !important; border-width: 0 !important; }
${DOC_MD} strong { font-weight: 600 !important; }
${DOC_MD} h1 { font-size: 24px !important; line-height: 1.3 !important; letter-spacing: -0.02em; }
${DOC_MD} h2 { font-size: 20px !important; line-height: 1.3 !important; letter-spacing: -0.02em; }
${DOC_MD} h3 { font-size: 16px !important; line-height: 1.3 !important; }
${DOC_MD} li { margin-top: 0 !important; }
${DOC_MD} li:not(:last-child) { margin-bottom: var(--cp-d-li) !important; }
${DOC_MD} ol > li::marker { font-family: var(--cp-mono); font-size: calc(var(--cp-code) + 1px); }
${DOC_MD} blockquote { background: transparent !important; border-inline-start: 2px solid var(--cp-accent) !important; border-radius: 0 !important; padding: 2px 0 2px 14px !important; }
${DOC_MD} blockquote p { font-style: italic !important; color: var(--cp-muted) !important; }
${DOC_MD} table { border-collapse: separate !important; border-spacing: 0 !important; border: 1px solid var(--cp-rule) !important; border-radius: 8px !important; overflow: hidden !important; }
${DOC_MD} > div:not(.enrm-admonition) { border-radius: 8px !important; }
${DOC_MD} :is(th, td) { padding: 9px 14px !important; border-width: 0 0 1px !important; border-color: var(--cp-rule) !important; line-height: 1.45 !important; }
${DOC_MD} tbody > tr:last-child > td { border-bottom-width: 0 !important; }
${DOC_MD} tbody > tr { background: transparent !important; }
${DOC_MD} td { font-size: calc(var(--cp-content) - 1px) !important; }
${DOC_MD} th { background: var(--cp-raised) !important; font-size: 12px !important; font-weight: 600 !important; color: var(--cp-muted) !important; }
${DOC_MD} hr { border-top-color: var(--cp-rule) !important; }
:root:not([data-cp-rt-images="native"]) ${MD} img { width: var(--cp-thumb-w) !important; height: var(--cp-thumb-h) !important; object-fit: cover !important; border: 1px solid var(--cp-rule) !important; border-radius: 8px !important; background-color: var(--cp-raised) !important; margin: 6px 8px 10px 0 !important; }
${CHAT_CHROME_CSS}`;
