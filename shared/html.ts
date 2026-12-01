import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

/**
 * The MCP server the daemon gives new agents (server/html.ts): one tool shows an HTML page in the chat (client/html.ts), the other only lays
 * one out for the agent to look at.
 */
export const HTML_SERVER = "chat_polish";
export const HTML_TOOL = "html_render";
export const HTML_PREVIEW_TOOL = "html_preview";

/** The tool as each provider names it: "mcp__server__tool" (Claude CLI), "server.tool" (Codex), the alias an MCP bridge registers for it
 * (omp's "mcp_server__tool_<alias>"), or the human label a host publishes in its place ("server / tool"). Only the words are compared, so a
 * separator or an alias suffix can't hide the page. */
export const isHtmlTool = (name: string) => {
  const words = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, "_")
    .replace(/^_+|_+$/gu, "")
    .replace(/^mcpx?_/u, "");
  const target = `${HTML_SERVER}_${HTML_TOOL}`;
  // A bridge picks the alias, so drop the suffix by its digit rather than its alphabet: the tool's own last word ("render") has none.
  return words === target || words.replace(/_[a-z0-9]*\d[a-z0-9]*$/u, "") === target;
};

// The page's height at each width the daemon laid it out at, on the last line of html_render's answer: the chat reads it back from the
// call's output, so a page's frame starts at its size without the daemon keeping anything.
const HEIGHTS = /Page height by width: ((?:\d+:\d+ ?)+)/;
export const heightsLine = (heights: ReadonlyArray<readonly [number, number]>) => `Page height by width: ${heights.map(([width, height]) => `${width}:${height}`).join(" ")}`;
/** The heights in a call's output, in whatever shape the provider keeps it; undefined without them. */
export function readHeights(output: unknown): Array<[number, number]> | undefined {
  const line = HEIGHTS.exec(JSON.stringify(output) ?? "")?.[1];
  return line ? line.trim().split(" ").map((pair) => pair.split(":").map(Number) as [number, number]) : undefined;
}

// The id html_render stored the page under (its sha256), on a line of its answer. Paseo 0.15 cuts any tool call over about 64 KB, the page
// in its input included, so the chat loads a page that was cut from the daemon by this id.
const PAGE_ID = /Page id: ([0-9a-f]{64})/;
export const pageIdLine = (id: string) => `Page id: ${id}`;
export const readPageId = (output: unknown) => PAGE_ID.exec(JSON.stringify(output) ?? "")?.[1];
/** A page html_render stored, by its id; null once it's gone from the plugin's cache. */
export const storedPage = defineRpc({ name: "html.page", input: z.object({ id: z.string().regex(/^[0-9a-f]{64}$/) }), output: z.object({ html: z.string().nullable() }) });

/** The browser that lays pages out before they show: Chrome for Testing's headless shell, which the user can download from the dashboard. */
export const browserStatusSchema = z.object({
  /** "unsupported": no build for this platform. */
  state: z.enum(["missing", "downloading", "installed", "failed", "unsupported"]),
  version: z.string(),
  /** Missing, but an older version is in the cache: the dashboard offers the new one and downloads it only when asked. */
  stale: z.boolean().optional(),
  /** Bytes received so far, while it downloads. */
  received: z.number().optional(),
  /** Bytes in all, when the server sends a Content-Length. */
  total: z.number().optional(),
  /** Why the last download failed, in the failed state. */
  error: z.string().optional(),
});
export type BrowserStatus = z.output<typeof browserStatusSchema>;
export const browserStatus = defineRpc({ name: "browser.status", input: z.object({}), output: browserStatusSchema });
/** Starts the download, if it isn't installed or under way; poll browser.status for its progress. */
export const installBrowser = defineRpc({ name: "browser.install", input: z.object({}), output: browserStatusSchema });
/** Deletes the headless shell from the plugin's cache: pages show unchecked until it's downloaded again. */
export const removeBrowser = defineRpc({ name: "browser.remove", input: z.object({}), output: browserStatusSchema });

/** Saves a page (already themed by the client) where the plugin's local server (the one serving the tool) serves it on the daemon's localhost, for the system browser. */
export const openHtml = defineRpc({ name: "html.open", input: z.object({ html: z.string().min(1).max(5_000_000) }), output: z.object({ url: z.string() }) });

// An image on the daemon machine, by absolute path (or file:// URL) in quotes or a CSS url(): the server checks it exists when the page is
// published, and the client swaps in its data when it shows the page, since a sandboxed frame can't load files. The image.read RPC's types.
const LOCAL_IMAGE = /(["'`])((?:file:\/\/)?(?:\/(?!\/)|[a-z]:[\\/])(?:(?!\1)[^\r\n]){0,2048}?\.(?:png|jpe?g|gif|webp))\1|url\(\s*((?:file:\/\/)?(?:\/(?!\/)|[a-z]:[\\/])[^\s"'`()]{0,2048}?\.(?:png|jpe?g|gif|webp))\s*\)/gi;

// Where a page can name an image: a tag (its attributes), or a script or style element. Comments come first so their contents are skipped,
// and text between tags never matches, so a path the page only prints ("saved to /a/shot.png") stays text.
const IMAGE_CONTEXT = /<!--[\s\S]*?(?:-->|$)|<(script|style)(?=[\s/>])(?:[^"'>]|"[^"]*"|'[^']*')*>[\s\S]*?(?:<\/\1\s*>|$)|<[a-z](?:[^"'>]|"[^"]*"|'[^']*')*>/gi;
// shortcut: only the references a path plausibly holds, not HTML's whole named set; add names if a page needs them.
const ENTITIES: Record<string, string> = { amp: "&", quot: '"', apos: "'", lt: "<", gt: ">" };
const decodeEntities = (text: string) =>
  text.replace(/&(?:#(\d+)|#x([0-9a-f]+)|([a-z]+));/gi, (ref, dec?: string, hex?: string, name?: string) =>
    dec || hex ? String.fromCodePoint(Number.parseInt((dec ?? hex)!, dec ? 10 : 16)) : (ENTITIES[name!.toLowerCase()] ?? ref),
  );
/** The file a reference names, as the frame would load it: a file:// URL or a path, percent-decoded (`my%20shot.png` is `my shot.png`). */
function filePath(reference: string) {
  const path = reference.replace(/^file:\/\/(?:localhost)?(?=\/)/i, "").replace(/^\/([a-z]:[\\/])/i, "$1");
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}

/** Where a page names local images, in order: `start`/`end` span the reference as written, `path` is the file it names. */
export function localImages(html: string) {
  const images: Array<{ start: number; end: number; path: string }> = [];
  for (const context of html.matchAll(IMAGE_CONTEXT)) {
    if (context[0].startsWith("<!--")) continue;
    const tag = context[1] === undefined;
    for (const m of context[0].matchAll(LOCAL_IMAGE)) {
      const raw = (m[2] ?? m[3])!;
      const start = context.index! + m.index! + m[0].indexOf(raw);
      // Character references only mean something in attributes; a script or style keeps `&amp;` as written.
      const path = filePath(tag ? decodeEntities(raw) : raw);
      // A decoded `//host/…` (or `\\host\…`) is a network share, which reading would reach out to.
      if (/^(?:\/\/|\\\\)/.test(path) || path.includes("\0")) continue;
      images.push({ start, end: start + raw.length, path });
    }
  }
  return images;
}

/** The page with each local image it names replaced by the data in `uris`; images missing from `uris` keep their path. */
export function inlineImages(html: string, uris: ReadonlyMap<string, string>) {
  let out = "";
  let at = 0;
  for (const { start, end, path } of localImages(html)) {
    const uri = uris.get(path);
    if (uri === undefined) continue;
    out += html.slice(at, start) + uri;
    at = end;
  }
  return out + html.slice(at);
}
