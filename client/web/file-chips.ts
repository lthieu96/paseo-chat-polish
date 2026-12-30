// File paths in replies drawn as files: Pierre's icon for the type, the name as a link, then its folder and lines (no badge).
// Paseo's own link stays (it opens the file on click); the plugin only adds attributes, and CSS draws the chip from them.
import { Platform } from "react-native";
import { parseFilePath } from "../../shared/user-markdown";
import { watchDom, within, type DomElement, type WebDocument } from "./dom";
import { fileIconRules, fileIconToken } from "./pierre-icons";

declare const document: WebDocument;

const PATHS = ":is(code, a)";
const IN_REPLY = '[data-testid="assistant-message"]';
// The text last looked at, so a streamed reply re-reads only the elements whose text changed.
const SRC = "data-cp-file-src";
const UI = "var(--fontFamily-ui, system-ui, sans-serif)";
// Outranks the restyle's rules for reply code: the base one (padding, border) and the Rich text inline variants (padding, background,
// a ring), the strongest at :root[data-cp-rt-inline] [reply] .enrm-text code.
// Off in the dashboard (File paths as links): the root's data-cp-rt-filelinks="off" leaves the paths as Paseo draws them.
const CHIP = ":root:not([data-cp-rt-filelinks]) body :is(code, a)[data-cp-file][data-cp-ft][data-cp-file-src]";
// No gap: Paseo's own text, shrunk to nothing, sits between the name and the folder and would take one;
// line-height: 0 keeps that hidden text from inheriting a fixed pixel line-height (e.g. Paseo's native 26px) and dropping the icon.
const CSS = `
${CHIP} { display: inline-flex !important; align-items: baseline; margin: 0 1px; padding: 3px 0 3px 18px !important; border: 0 !important; border-radius: 0 !important; box-shadow: none !important; background: var(--cp-ft-img) no-repeat 0 center / 14px 14px !important; font-size: 0 !important; line-height: 0 !important; text-decoration: none !important; white-space: nowrap; cursor: pointer; }
/* The name reads as a link (Paseo's link color, underlined on hover), in the reply's own size; folder and lines follow, muted. */
/* Trimmed to the cap height, so the icon (centered on the chip) centers on the capitals whatever the font's ascent; the chip's
   baseline is the name's, so the name still sits on the line. */
${CHIP}::before { content: attr(data-cp-file); font: var(--cp-content, 15px)/1 ${UI}; text-box: trim-both cap alphabetic; color: var(--cp-link); text-underline-offset: 3px; }
${CHIP}:hover::before { text-decoration: underline; }
${CHIP}[data-cp-file-meta]::after { content: attr(data-cp-file-meta); margin-left: 5px; font: 12px/1 ${UI}; text-box: trim-both cap alphabetic; color: var(--colors-foreground-muted); }
:root { --cp-link: var(--cp-accent, var(--colors-accent)); }
/* As in the restyle's links: on a light theme the accent leans toward the text color to read as text. */
:root:is(.light, .pluginLight) { --cp-link: color-mix(in srgb, var(--cp-accent, var(--colors-accent)) 70%, var(--cp-fg, var(--colors-foreground))); }
/* The plugin's own icons (prompt references, the @ list): the type's icon painted in its color. */
i[data-cp-ft] { display: inline-block; flex-shrink: 0; width: 16px; height: 16px; background-color: var(--cp-ft-color); -webkit-mask: var(--cp-ft-icon) center / 14px no-repeat; mask: var(--cp-ft-icon) center / 14px no-repeat; }
`;

type Sheet = { insertRule(rule: string, index: number): number; cssRules: { length: number } };
let sheet: DomElement | undefined;
const ruled = new Set<string>();

/** The icon token for a file name, with its CSS in place: an element with data-cp-ft="<token>" then carries the icon. */
export function fileIcon(fileName: string): string {
  const token = fileIconToken(fileName);
  if (Platform.OS !== "web" || typeof document === "undefined") return token;
  if (!sheet) {
    sheet = document.createElement("style");
    sheet.textContent = CSS;
    document.head.appendChild(sheet);
  }
  if (!ruled.has(token)) {
    ruled.add(token);
    // Added as rules, not text: rewriting the text re-parses every icon's rule before it.
    const css = (sheet as unknown as { sheet: Sheet }).sheet;
    for (const rule of fileIconRules(token)) css.insertRule(rule, css.cssRules.length);
  }
  return token;
}

const known = (name: string) => fileIconToken(name) !== "default";
// A long folder keeps its last two parts.
const shortDir = (dir: string) => {
  const parts = dir.split("/").filter(Boolean);
  return parts.length > 2 ? `…/${parts.slice(-2).join("/")}` : dir;
};
const ATTRS = ["data-cp-file", "data-cp-ft", "data-cp-file-meta"];

function mark(el: DomElement) {
  // A link around code: the code is the chip. Checked before the text cache: a streamed path can be linked as plain text first
  // (and chipped), then get its code inside the same link with the same text, which drew two chips.
  if (el.tagName === "A" && el.querySelector("code")) {
    for (const name of ATTRS) el.removeAttribute(name);
    return;
  }
  // Only code Paseo wrapped in a link opens on click; a name it couldn't resolve (a bare file outside the workspace) stays plain code,
  // or the chip reads as a dead link. Read as "" so a later wrap in a link changes the cached text and re-marks it.
  const text = el.tagName === "CODE" && !el.closest("a") ? "" : el.textContent ?? "";
  if (el.getAttribute(SRC) === text) return;
  el.setAttribute(SRC, text);
  const path = parseFilePath(text, known);
  if (!path) {
    for (const name of ATTRS) el.removeAttribute(name);
    return;
  }
  el.setAttribute("data-cp-ft", fileIcon(path.name));
  el.setAttribute("data-cp-file", path.name);
  const meta = [shortDir(path.dir), path.lines].filter(Boolean).join(" · ");
  if (meta) el.setAttribute("data-cp-file-meta", meta);
  else el.removeAttribute("data-cp-file-meta");
}

/** Returns cleanup. */
export function fileChips() {
  const visit = (roots: DomElement[]) => {
    for (const el of within(roots, PATHS)) if (!el.closest("pre") && el.closest(IN_REPLY)) mark(el);
  };
  return watchDom({ added: visit, settled: visit }, () => {
    for (const el of Array.from(document.querySelectorAll(`[${SRC}]`))) for (const name of [SRC, ...ATTRS]) el.removeAttribute(name);
    sheet?.remove();
    sheet = undefined;
    ruled.clear();
  });
}
