// Code in the user's own messages (fenced blocks and inline code, the two that read badly as plain text), the attachments a prompt
// names, and file paths in replies.

/** An attachment named in the prompt: `[#2 shot.png]` (the composer numbers images, which reach the agent in order and without their names) or `[results.csv]`. */
export type UserRef = { name: string; image?: number };
export type UserInline = { text: string; code?: true; ref?: UserRef };

// Not followed by "(": that's a Markdown link. A file reference ends in an extension, optionally a line or range.
const REF = /\[(?:#(\d+) ([^\]\n]+)|([^[\]\n]+?\.[A-Za-z][A-Za-z0-9]{0,9}(?::\d+(?:-\d+)?)?))\](?!\()/g;

/** The text the composer puts at the caret for an attachment. */
export const attachmentRef = ({ name, image }: UserRef) => (image ? `[#${image} ${name}]` : `[${name}]`);

/**
 * The prompt once image `n` is gone from the attachments: its references removed (with the space beside each), and the images after
 * it renumbered, so every reference still names the image Paseo sends at that position.
 */
export function dropImageRef(prompt: string, n: number): string {
  return prompt
    .replace(new RegExp(`^\\[#${n} [^\\]\\n]+\\][ \\t]?|[ \\t]?\\[#${n} [^\\]\\n]+\\]`, "gm"), "")
    .replace(/\[#(\d+) ([^\]\n]+)\]/g, (all, k: string, name: string) => (Number(k) > n ? `[#${Number(k) - 1} ${name}]` : all));
}

/** Moves every image reference `by` places on ([#1 a.png] → [#3 a.png] for 2): for a prompt whose images join after others. */
export const shiftImageRefs = (prompt: string, by: number) => (by ? prompt.replace(/\[#(\d+) ([^\]\n]+)\]/g, (_, k: string, name: string) => `[#${Number(k) + by} ${name}]`) : prompt);

/** Splits the references out of plain text. */
export function splitRefs(text: string): UserInline[] {
  const parts: UserInline[] = [];
  let at = 0;
  for (const m of text.matchAll(REF)) {
    if (m.index! > at) parts.push({ text: text.slice(at, m.index) });
    parts.push({ text: m[0], ref: m[1] ? { name: m[2]!.trim(), image: Number(m[1]) } : { name: m[3]! } });
    at = m.index! + m[0].length;
  }
  if (at < text.length) parts.push({ text: text.slice(at) });
  return parts;
}

export type FilePath = { name: string; dir: string; lines: string };
// An optional folder (relative, ./, ../, ~/ or absolute), a name, then an optional :12, :12-20, :12:5 or #L12-L20.
const FILE_PATH = /^((?:~|\.{1,2})?\/?(?:[\w@.+-]+\/)*)([\w@+-][\w@.+-]*)(?::(\d+)(?:-(\d+))?(?::\d+)?|#L(\d+)(?:-L?(\d+))?)?$/;

/**
 * A file path written in a reply, for drawing it as a file: null for anything else. A name alone counts only when `known` knows its
 * type (`index.ts`, `package.json`), so `item.id` and `client.rpc` stay code; with a folder, any name with an extension does.
 */
export function parseFilePath(text: string, known: (name: string) => boolean): FilePath | null {
  const m = FILE_PATH.exec(text.trim());
  if (!m) return null;
  const [, dir = "", name = ""] = m;
  if (dir ? !/.\.[A-Za-z]/.test(name) && !known(name) : !known(name)) return null;
  const from = m[3] ?? m[5];
  const to = m[4] ?? m[6];
  return { name, dir: dir.replace(/\/$/, ""), lines: from ? `L${from}${to ? `–${to}` : ""}` : "" };
}
export type UserBlock = { kind: "text"; parts: UserInline[] } | { kind: "code"; lang: string; code: string };

// CommonMark: up to three spaces, then 3+ backticks or 3+ tildes, then an info string (which may not hold a backtick after backticks).
const OPEN = /^ {0,3}(`{3,}|~{3,})[ \t]*(\S*)(.*)$/;

/**
 * Splits a message into text and fenced code blocks, and marks inline code and attachment references in the text; `code` and `refs`
 * (each on unless false) choose which. Returns null when the message has none of them, so plain prompts stay exactly as Paseo draws
 * them. An unclosed fence runs to the end, as in CommonMark.
 */
export function parseUserMarkdown(source: string, { code = true, refs = true }: { code?: boolean; refs?: boolean } = {}): UserBlock[] | null {
  const hasCode = code && (source.includes("`") || source.includes("~~~"));
  if (!hasCode && !(refs && source.search(REF) >= 0)) return null;
  if (!code) return [{ kind: "text", parts: splitRefs(source) }];
  const blocks: UserBlock[] = [];
  const lines = source.split(/\r?\n/);
  let prose: string[] = [];
  const flush = () => {
    // The blank line between prose and a fence is the block gap, not text.
    const text = prose.join("\n").replace(/^\n+|\n+$/g, "");
    if (text) blocks.push({ kind: "text", parts: inlineCode(text).flatMap((part) => (part.code || !refs ? [part] : splitRefs(part.text))) });
    prose = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const open = OPEN.exec(lines[i]!);
    if (!open || (open[1]![0] === "`" && (open[2]! + open[3]!).includes("`"))) {
      prose.push(lines[i]!);
      continue;
    }
    const fence = open[1]!;
    const indent = lines[i]!.length - lines[i]!.trimStart().length;
    const close = new RegExp(`^ {0,3}${fence[0] === "`" ? "`" : "~"}{${fence.length},}[ \\t]*$`);
    const body: string[] = [];
    let j = i + 1;
    for (; j < lines.length && !close.test(lines[j]!); j++) body.push(indent ? lines[j]!.replace(new RegExp(`^ {0,${indent}}`), "") : lines[j]!);
    flush();
    blocks.push({ kind: "code", lang: open[2] ?? "", code: body.join("\n") });
    i = j;
  }
  flush();
  return blocks.some((b) => b.kind === "code" || b.parts.some((p) => p.code || p.ref)) ? blocks : null;
}

/** Inline code: a run of n backticks up to the next run of exactly n; one space padding both ends is dropped (CommonMark). */
export function inlineCode(text: string): UserInline[] {
  const parts: UserInline[] = [];
  let plain = "";
  let i = 0;
  while (i < text.length) {
    if (text[i] !== "`") {
      plain += text[i++];
      continue;
    }
    let n = 0;
    while (text[i + n] === "`") n++;
    const run = "`".repeat(n);
    let close = -1;
    for (let k = text.indexOf(run, i + n); k !== -1; k = text.indexOf(run, k + 1)) {
      let m = 0;
      while (text[k + m] === "`") m++;
      if (m === n && text[k - 1] !== "`") {
        close = k;
        break;
      }
      k += m - 1;
    }
    if (close === -1) {
      plain += run;
      i += n;
      continue;
    }
    let code = text.slice(i + n, close).replace(/\n/g, " ");
    if (code.length > 2 && code.startsWith(" ") && code.endsWith(" ") && code.trim()) code = code.slice(1, -1);
    if (plain) parts.push({ text: plain });
    plain = "";
    parts.push({ text: code, code: true });
    i = close + n;
  }
  if (plain) parts.push({ text: plain });
  return parts;
}
