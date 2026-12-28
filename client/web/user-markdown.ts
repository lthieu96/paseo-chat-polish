import { parseUserMarkdown, type UserRef } from "../../shared/user-markdown";
import { watchDom, within, type DomElement, type WebDocument } from "./dom";
import { fileIcon } from "./file-chips";

declare const document: WebDocument;

const TEXT = '[data-testid="user-message"] [data-message-text]';
const DONE = "data-cp-md";
// Paseo's own code font first, so code in a prompt matches code in the reply below it.
const MONO = "var(--fontFamily-mono, var(--cp-mono, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace))";
const WELL = "color-mix(in srgb, var(--colors-foreground) 8%, transparent)";
// Long code lines wrap rather than scroll: a line that can't break would set the bubble's minimum width and push it off a phone.
const CSS = `
[${DONE}] > [data-cp-md-text] { display: block; white-space: pre-wrap; }
[${DONE}] > pre { display: block; margin: 8px 0; padding: 8px 10px; border-radius: 8px; background: ${WELL}; font-family: ${MONO}; font-size: var(--cp-code, 12.5px); line-height: 1.5; white-space: pre-wrap; overflow-wrap: anywhere; tab-size: 2; cursor: text; }
[${DONE}] > :first-child { margin-top: 0; }
[${DONE}] > :last-child { margin-bottom: 0; }
/* The language as a header strip over the code (as reply code blocks show it), so it doesn't read as the code's first line. */
[${DONE}] > pre[data-cp-md-lang]::before { content: attr(data-cp-md-lang); display: block; margin: -8px -10px 8px; padding: 4px 10px; border-bottom: 1px solid color-mix(in srgb, var(--colors-foreground) 10%, transparent); font-size: 11px; line-height: 16px; color: var(--colors-foreground-muted); }
[${DONE}] code[data-cp-md-inline] { font-family: ${MONO}; font-size: 0.88em; padding: 1px 4px; border-radius: 5px; background: ${WELL}; overflow-wrap: anywhere; }
/* An attachment the prompt names: its thumbnail (an image found in the message) or its type's icon, then its name. */
[${DONE}] [data-cp-ref] { display: inline-flex; align-items: center; gap: 5px; height: 22px; box-sizing: border-box; margin: 0 1px; padding: 0 6px 0 3px; vertical-align: -2px; border-radius: 6px; background: ${WELL}; font-weight: 500; white-space: nowrap; }
[${DONE}] [data-cp-ref] > i[data-cp-thumb] { width: 16px; height: 16px; flex-shrink: 0; border-radius: 3px; background: center / cover no-repeat; }
/* On a light bubble 8% reads close to a button. */
:root:is(.light, .pluginLight) [${DONE}] code[data-cp-md-inline] { background: color-mix(in srgb, var(--colors-foreground) 6%, transparent); }
`;

const CHILD_CALLS = ["appendChild", "insertBefore", "removeChild"] as const;
type OwnNode = { textContent: string | null };
type ChildCalls = { [name in (typeof CHILD_CALLS)[number]]?: (...args: unknown[]) => unknown };

// The message's attached images, in order: [#2 …] is the second.
const images = (el: DomElement) => Array.from(el.closest('[data-testid="user-message"]')?.querySelectorAll("img") ?? []);

function refChip(el: DomElement, source: string, ref: UserRef) {
  const chip = document.createElement("span");
  chip.setAttribute("data-cp-ref", "");
  chip.setAttribute("title", source);
  const icon = document.createElement("i");
  const src = ref.image ? images(el)[ref.image - 1]?.getAttribute("src") : null;
  if (src) {
    icon.setAttribute("data-cp-thumb", "");
    icon.style.setProperty("background-image", `url("${src.replace(/["\\]/g, "\\$&")}")`);
  } else icon.setAttribute("data-cp-ft", fileIcon(ref.name.replace(/:\d+(?:-\d+)?$/, "").split("/").pop()!));
  chip.appendChild(icon);
  const name = document.createElement("span");
  name.textContent = ref.name;
  chip.appendChild(name);
  return chip;
}

/**
 * Draws fenced code blocks, inline code and attachment references in the user's own messages, which Paseo shows as plain text,
 * while `enabled()`.
 * Paseo's text element keeps its place (so rewind, copy, the timestamp, attachments and the clamps keep working); only its
 * children are swapped for formatted ones, and its own are kept to put back. Messages without code are left untouched.
 * React still holds the nodes taken out. A message that is one string it overwrites wholesale, which `settled` notices and redraws;
 * from Paseo 0.22.5 it also adds and removes single nodes, so the message is handed back first (see `handBack`). Returns cleanup.
 */
export function renderUserMarkdown(options: () => { code: boolean; refs: boolean }) {
  // Paseo's own nodes of each drawn message, put back as they were (React still holds them), and the text they had when drawn.
  const sources = new Map<DomElement, { nodes: OwnNode[]; text: string }>();
  let style: DomElement | undefined;
  const restore = (el: DomElement) => {
    const own = sources.get(el);
    if (!own) return;
    sources.delete(el);
    for (const name of CHILD_CALLS) delete (el as unknown as ChildCalls)[name];
    el.removeAttribute(DONE);
    const parts = Array.from(el.querySelectorAll(":scope > [data-cp-md-part]"));
    // No part left: React wrote the message anew, and the old nodes would double it.
    if (!parts.length) return;
    for (const part of parts) part.remove();
    (el as unknown as { prepend(...nodes: unknown[]): void }).prepend(...own.nodes);
  };
  // React changes a message's children through these calls on the element, and throws (taking the whole chat down) if a node it holds isn't
  // there. So a drawn message gets its own nodes back just before the call; `draw` then looks at it again.
  const handBack = (el: DomElement) => {
    const calls = el as unknown as ChildCalls;
    for (const name of CHILD_CALLS) {
      calls[name] = (...args) => {
        restore(el);
        return calls[name]!(...args);
      };
    }
  };
  const release = () => {
    for (const el of [...sources.keys()]) restore(el);
  };
  // The switches the drawn messages were drawn with: a change redraws them all.
  let drawn = "";
  const draw = (els: DomElement[]) => {
    const choice = options();
    if (!choice.code && !choice.refs) return (drawn = ""), release();
    const key = `${choice.code}${choice.refs}`;
    if (key !== drawn) {
      release();
      drawn = key;
      els = Array.from(document.querySelectorAll(TEXT));
    }
    for (const [el] of sources) if (!el.isConnected) restore(el);
    for (const el of els) {
      // From Paseo 0.22.5 files, commands and skills in a sent prompt are pills React keeps updating, and they can come after we drew.
      // shortcut: such a message stays as Paseo draws it, code included; draw around the pills if that is missed.
      if (el.querySelector("[data-token-source]")) {
        restore(el);
        continue;
      }
      // Still ours: drawn, and React hasn't replaced the children since, nor written to a text node we took out.
      const own = sources.get(el);
      if (own && el.querySelector(":scope > [data-cp-md-part]") && own.nodes.map((node) => node.textContent).join("") === own.text) continue;
      restore(el);
      const source = el.textContent ?? "";
      const blocks = parseUserMarkdown(source, choice);
      if (!blocks) continue;
      if (!style) {
        style = document.createElement("style");
        style.textContent = CSS;
        document.head.appendChild(style);
      }
      const nodes = Array.from((el as unknown as { childNodes: ArrayLike<OwnNode> }).childNodes);
      el.textContent = "";
      for (const block of blocks) {
        if (block.kind === "code") {
          const pre = document.createElement("pre");
          pre.setAttribute("data-cp-md-part", "");
          // The restyle sets the UI font on everything but [data-pmono].
          pre.setAttribute("data-pmono", "");
          if (block.lang) pre.setAttribute("data-cp-md-lang", block.lang);
          pre.textContent = block.code;
          el.appendChild(pre);
          continue;
        }
        const text = document.createElement("div");
        text.setAttribute("data-cp-md-part", "");
        text.setAttribute("data-cp-md-text", "");
        for (const part of block.parts) {
          if (part.ref) {
            text.appendChild(refChip(el, part.text, part.ref));
            continue;
          }
          const span = document.createElement(part.code ? "code" : "span");
          if (part.code) {
            span.setAttribute("data-cp-md-inline", "");
            span.setAttribute("data-pmono", "");
          }
          span.textContent = part.text;
          text.appendChild(span);
        }
        el.appendChild(text);
      }
      el.setAttribute(DONE, "");
      sources.set(el, { nodes, text: source });
      handBack(el);
    }
  };
  return watchDom(
    {
      added: (roots) => draw(within(roots, TEXT).concat(roots.flatMap((root) => (root.closest(TEXT) ? [root.closest(TEXT)!] : [])))),
      // React resets the text as plain text nodes, which `added` never sees; a pref switch lands here too.
      settled: () => draw(Array.from(document.querySelectorAll(TEXT))),
      removed: () => {
        for (const [el] of sources) if (!el.isConnected) restore(el);
      },
    },
    () => {
      release();
      style?.remove();
      style = undefined;
    },
  );
}
