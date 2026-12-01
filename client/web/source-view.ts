// The file pane's Source view (Paseo's CodeMirror editor) and the bar over it: one quiet info line, a gutter without a rule,
// the cursor's line as a band, a 20px rhythm and scrollbars that show on hover.
import { within, type DomElement } from "./dom";

const EDITOR = '[data-testid="file-source-editor"]';
const BAR = '[data-testid="file-panel-bar"]';
const META = '[data-cp-src="meta"]';
const BAND = "color-mix(in srgb, var(--cp-raised, var(--colors-surface1)) 70%, var(--colors-surface0))";

export const SOURCE_VIEW_CSS = `
/* The bar shares the tab row's rule instead of drawing a second one. Markdown and HTML panes keep their Preview | Source switch in it. */
${BAR} { height: 30px !important; border-bottom-color: transparent !important; }
${META} { gap: 6px !important; }
${META}[data-cp-lang]::before { content: attr(data-cp-lang); font-size: 12px; color: var(--colors-foreground-muted); }
${META} > div:not(:first-child)::before, ${META}[data-cp-lang] > div:first-child::before { content: "·"; margin-right: 6px; opacity: 0.6; }

${EDITOR} .cm-scroller { line-height: 20px !important; scrollbar-width: thin; scrollbar-color: transparent transparent; }
${EDITOR} .cm-scroller:hover { scrollbar-color: color-mix(in srgb, var(--colors-foreground) 22%, transparent) transparent; }
${EDITOR} .cm-content { padding: 6px 0 16px !important; }
${EDITOR} .cm-line { padding: 0 24px 0 4px !important; }
${EDITOR} .cm-gutters { border-right-width: 0 !important; }
${EDITOR} .cm-lineNumbers .cm-gutterElement { padding: 0 16px 0 12px !important; color: color-mix(in srgb, var(--colors-foreground-muted) 50%, transparent); }
/* Code side only: Paseo leaves out CodeMirror's active-line gutter marker, and the opaque sticky gutter hides anything drawn under it. */
${EDITOR} .cm-activeLine { background-color: ${BAND} !important; }
`;

// shortcut: common extensions only; an unknown one shows no language, add it here when it comes up.
const LANGUAGES: Record<string, string> = {
  ts: "TypeScript", tsx: "TypeScript", mts: "TypeScript", cts: "TypeScript", js: "JavaScript", jsx: "JavaScript", mjs: "JavaScript", cjs: "JavaScript",
  json: "JSON", jsonc: "JSON", md: "Markdown", mdx: "MDX", html: "HTML", css: "CSS", scss: "SCSS", py: "Python", rb: "Ruby", go: "Go", rs: "Rust",
  swift: "Swift", kt: "Kotlin", java: "Java", c: "C", h: "C", cc: "C++", cpp: "C++", hpp: "C++", cs: "C#", php: "PHP", sh: "Shell", bash: "Shell",
  zsh: "Shell", sql: "SQL", yml: "YAML", yaml: "YAML", toml: "TOML", xml: "XML", svg: "SVG", vue: "Vue", svelte: "Svelte", lua: "Lua", dart: "Dart",
};

/** The language of a path's extension, if it is a common one. */
export const languageOf = (path: string) => LANGUAGES[/\.([^./]+)$/.exec(path)?.[1]?.toLowerCase() ?? ""];

const metaOf = (bar: DomElement | null | undefined) => bar?.firstElementChild?.firstElementChild;

/** Tags each file bar's size and lines, and names the language there once the Source editor (which carries the path) mounts. */
export function tagSourceView(roots: DomElement[]) {
  for (const bar of within(roots, BAR)) metaOf(bar)?.setAttribute("data-cp-src", "meta");
  for (const editor of within(roots, EDITOR)) {
    // Its aria-label is "Source editor for <path>" (not translated); the bar sits a few levels up, beside the editor's frame.
    const lang = languageOf(editor.getAttribute("aria-label") ?? "");
    let pane = editor.parentElement;
    for (let i = 0; pane && i < 6 && !pane.querySelector(BAR); i++) pane = pane.parentElement;
    const meta = metaOf(pane?.querySelector(BAR));
    if (!meta) continue;
    meta.setAttribute("data-cp-src", "meta");
    if (lang) meta.setAttribute("data-cp-lang", lang);
    else meta.removeAttribute("data-cp-lang");
  }
}
