import { defineRpc, defineSettings } from "@getpaseo/plugin";
import { z } from "zod";

/** Completed tool calls (and todo-list updates) the dashboard can leave out of the timeline. */
export const HIDEABLE = ["read", "search", "fetch", "task", "todo"] as const;
export type Hideable = (typeof HIDEABLE)[number];

/** Markdown elements with a choice of style. */
export const RICH_TEXT = ["quote", "table", "code", "inline", "heading", "list", "callout", "rule"] as const;
export type RichText = (typeof RICH_TEXT)[number];

const variant = z.enum(["a", "b", "c"]).default("a");
const shown = z.enum(["show", "hide"]).default("show");
/** Working indicators the turn footer can show; "dots" is Paseo's own grid. */
export const LOADERS = ["dots", "sparkle", "spokes", "dotring", "orb", "matrix", "snake"] as const;
export type Loader = (typeof LOADERS)[number];

/** Icon sets beside Lucide; the daemon downloads each from its npm package the first time it's picked (server/icons.ts). */
export const ICON_SETS = ["untitled", "hugeicons"] as const;

/** Rows whose leading icon can be hidden. */
export const ICON_KINDS = ["steps", "tool", "thought"] as const;
export type IconKind = (typeof ICON_KINDS)[number];
// Tables have a fourth style, "d" (grid).
const tableVariant = z.enum(["a", "b", "c", "d"]).default("a");

export const prefsSchema = z.object({
  /** Initial state of reasoning rows; "paseo" follows Settings → Appearance → Always expand reasoning. */
  reasoning: z.enum(["paseo", "collapsed", "expanded"]).default("paseo"),
  /** Which tool rows start with their details open. */
  toolDetails: z.enum(["collapsed", "failed", "expanded"]).default("collapsed"),
  /** When the shell command in a row title is colored. */
  commandColors: z.enum(["expanded", "always"]).default("expanded"),
  /** Wrap long diff lines to the viewport, or keep them on one line with horizontal scrolling. */
  diffWrap: z.enum(["on", "off"]).default("off"),
  /** Completed tool calls left out of the timeline; running and failed calls always show. */
  hidden: z.array(z.enum(HIDEABLE)).default([]),
  /** Long user messages: clamped to six lines with a fade (desktop), or shown in full. */
  userMessages: z.enum(["clamp", "full"]).default("clamp"),
  /** Fenced code blocks and `inline code` in the user's own messages drawn as code (desktop and web), or left as Paseo's plain text. */
  userMarkdown: z.enum(["on", "off"]).default("on"),
  /** Thought and tool rows: faded (dim 30%, faded 45%, soft 65%) until hovered or opened, or full strength. An old "merged" value
   * (it hid items inside Paseo's virtualized list and crashed it) falls back to faded; merging is now `merge`, which removes items instead. */
  steps: z.enum(["dim", "faded", "soft", "full"]).catch("faded"),
  /** The "Copy  Text  Markdown" popup over text selected in a reply (desktop and web). */
  selectionCopy: z.enum(["on", "off"]).default("on"),
  /** Composer extras, each on until turned off: this host's agents and models in the @ list and the attach menu (`mentions`, desktop
   * and web for @); the prompt stash, its composer control and Cmd/Ctrl+S (`stash`); dropped files and pasted images named in the prompt
   * at the caret, renumbered when an image goes (`fileRefs`, desktop and web); file paths in replies drawn with their type's icon and
   * folder (`fileLinks`, desktop and web). */
  mentions: z.enum(["on", "off"]).catch("on"),
  stash: z.enum(["on", "off"]).catch("on"),
  fileRefs: z.enum(["on", "off"]).catch("on"),
  fileLinks: z.enum(["on", "off"]).catch("on"),
  /** Letter spacing in hundredths of the font size (2 is 0.02em; tenths allowed, 1.5 is 0.015em), for interface text and for code
   * (Paseo's [data-pmono] surfaces, code and pre); desktop and web. Set in the dashboard's Typography beside Paseo's fonts, but kept
   * here: Paseo has no such setting. */
  uiTracking: z.number().min(-5).max(10).catch(0),
  codeTracking: z.number().min(-5).max(10).catch(0),
  /** Space between replies, prompts and step rows, for Paseo's items (web/restyle-css.ts) and the plugin's rows (views.tsx). */
  density: z.enum(["compact", "normal", "spacious"]).default("normal"),
  /** The icon at the start of merged, tool call and thought rows, per kind; hidden, a failed row's verb turns red instead.
   * An older single "show" or "hide" applies to all three. */
  rowIcons: z.preprocess(
    (v) => (typeof v === "string" ? { steps: v, tool: v, thought: v } : v),
    z.object({ steps: shown, tool: shown, thought: shown }).prefault({}),
  ),
  /** Each run of thoughts and tool calls between two replies folded into one row that opens to the steps (desktop and web). */
  merge: z.enum(["on", "off"]).default("on"),
  /** The plugin's chat rows on phones (the iOS and Android apps, and web windows under 720pt). Off leaves the chat to Paseo there, with no
   * timeline transformers and no followed timelines, which opens long chats faster; themes, fonts and the dashboard still apply. */
  phoneChat: z.enum(["on", "off"]).catch("on"),
  /** Every icon, Paseo's own and the plugin's: Lucide (Paseo's set), or Untitled UI or Hugeicons wherever they have a twin (desktop and web).
   * An unknown saved set falls back to Lucide. */
  iconSet: z.enum(["lucide", ...ICON_SETS]).catch("lucide"),
  /** The working indicator in the turn footer: Paseo's six dots (animated smoothly) or another loader, and its size (14, 16 or 18pt).
   * Desktop and web, with Paseo's own items restyled. */
  loader: z.enum(LOADERS).default("dots"),
  loaderSize: z.enum(["s", "m", "l"]).default("s"),
  /** Paseo's own items (tool call groups, bubbles, markdown) restyled to the design on desktop, or left as Paseo draws them. */
  nativeStyle: z.enum(["design", "paseo"]).default("design"),
  /** The window chrome around the chat (sidebars, header, tabs, Explorer), restyled with nativeStyle "design" (desktop and web): the main
   * area flush with the sidebars, set apart only by their color ("flat"), or inset as a bordered panel ("floating"); "paseo" leaves it alone. */
  windowStyle: z.enum(["paseo", "flat", "floating"]).catch("flat"),
  /** A recap row the daemon adds after each turn that changed files or had a failing command. */
  recap: z.enum(["on", "off"]).default("on"),
  /** Mermaid diagrams in Paseo's own replies drawn by Pele (pele.run) in the theme's colors, or by Paseo's mermaid (desktop and web, with nativeStyle "design"). */
  diagrams: z.enum(["pele", "mermaid"]).default("pele"),
  /** New agents get an html_render tool and use it when asked for a visual; its pages show inline (desktop and web). Off until turned on (dashboard or Command Center); agents keep what they were created with. */
  html: z.enum(["on", "off"]).default("off"),
  /** Image-only replies as thumbnails, and the card size of image stacks; "native" leaves them to Paseo. */
  images: z.enum(["small", "large", "xlarge", "native"]).catch("small"),
  /** Two or more images in a row show as one stack that spreads into a row (imageStackOpen). Off until turned on. */
  imageStacks: z.enum(["on", "off"]).catch("off"),
  /** What spreads a stack into a row: hovering it, or clicking it (then a click on an image opens it). Leaving folds it either way, until an image is opened from the row; then only its fold button does. */
  imageStackOpen: z.enum(["hover", "click"]).catch("hover"),
  /** One style variant per markdown element in Paseo's own replies (desktop, with nativeStyle "design"); "a" is the base design. */
  richText: z.object({ quote: variant, table: tableVariant, code: variant, inline: variant, heading: variant, list: variant, callout: variant, rule: variant }).prefault({}),
});
export type Prefs = z.output<typeof prefsSchema>;

/** How timeline items render, edited from the dashboard. */
export const prefsSettings = defineSettings({ id: "timeline", scope: "host", version: 1, schema: prefsSchema });

/** Lets the client entry fetch saved prefs before the first timeline row renders. */
export const getPrefs = defineRpc({ name: "prefs.get", input: z.object({}), output: prefsSchema });

/** One icon set's twins, Lucide name → 24px SVG markup, fetched when the Icon set pref picks it. */
export const getIconSet = defineRpc({ name: "icons.get", input: z.object({ set: z.enum(ICON_SETS) }), output: z.record(z.string(), z.string()) });
