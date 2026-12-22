/** Paseo's DOM as the restyle knows it: testIDs, markdown marks and the parts tagParts tags. One place to fix when Paseo's markup moves. */

export const TAG = "data-chat-polish";
// Assistant replies, plus the plan body Paseo renders with the same markdown (tagged in tagParts: a positional pseudo-class here
// would be tested on every ancestor of every markdown node).
export const MSG = ':is([data-testid="assistant-message"], [data-cp-plan-md])';
// MSG plus a .md file open in the file pane, which Paseo draws with the same markdown renderer. The rich-text design applies
// to all three; image sizing stays on MSG, so pictures in a file keep their size.
export const DOC = ':is([data-testid="assistant-message"], [data-cp-plan-md], [data-testid="markdown-preview-frame"])';
// Paseo 0.14's collapsed turn summary is the same badge as a tool group.
export const ROW = ':is([data-testid="tool-call-group"], [data-testid="tool-call-badge"], [data-testid="turn-summary"])';
// A prompt's bubble. From Paseo 0.14 a prompt another agent sent leads with a "Sent by" button, so the bubble isn't the first child.
export const BUBBLE = '[data-testid="user-message"] > div > div:not([data-testid])';
// From Paseo 0.16 a row's button sits in a header that carries the badge's background and border; tagParts tags it.
export const ROW_HEAD = '[data-cp-part="row-head"]';
export const ROW_ICON = `${ROW_HEAD} > button > div:first-child`;
// Parts Paseo marks only through a child, and containers whose every descendant is restyled, are tagged by tagParts.
// :has(), and "X *" where X is only known by data-testid (on nearly every ancestor), re-match the whole timeline
// on every node a scroll mounts, which made fast scrolling stutter.
// Paseo marks code fences for its copy-as-markdown feature (pre around the block, code inside); the restyle keys on those marks.
export const md = (tag: string) => `[data-paseo-markdown-tag="${tag}"]`;
export const CODE_BLOCK = `${DOC} ${md("pre")}`;
// Everything else in a reply is plain HTML (p, h1, li, table, …) inside .enrm-text, styled inline.
export const MD = `${MSG} .enrm-text`;
export const DOC_MD = `${DOC} .enrm-text`;
export const TASK_BOX = `${DOC_MD} li > span > input[type="checkbox"]`;
export const ADMONITION = `${DOC_MD} .enrm-admonition`;
// A diagram's source block (Paseo shows it while the diagram can't draw, or on View source).
export const MERMAID_SOURCE = '[data-paseo-markdown-tag="pre"][data-paseo-markdown-language="mermaid"]';
// Fences that name a language (```ts); Paseo leaves the attribute off otherwise.
export const LANG = '[data-paseo-markdown-language]:not([data-paseo-markdown-language=""])';
export const SLASH = '[data-testid="composer-autocomplete-popover"]';
export const SLASH_GLIDE_MS = 140;
// The Agent settings dialog (narrow composers) gives its whole mode list the mode chip's id.
export const CHIP = ':is([data-testid="combined-model-selector"], [data-testid="agent-thinking-selector"], [data-testid="mode-control"]:not([data-testid="agent-controls-settings-list"] *))';
export const PERMISSION = '[data-cp-part="permission"]';
export const PLAN = '[data-testid="permission-plan-card"]';
export const CTX = '[data-cp-part="context"]';
export const CTX_HEAD = `${CTX} > div:first-child`;
export const USAGE = `${CTX} > [data-testid^="usage-report-"]`;
export const LIMIT = '[data-cp-part="usage-limits"] > div';
export const QUESTION = '[data-testid="question-form-card"]';
export const PRIMARY = ':is([data-testid="permission-request-accept"], [data-testid="question-form-primary-action"])';
export const SECONDARY = ':is([data-testid="permission-request-deny"], [data-testid="question-form-dismiss"], [data-testid="agent-timeline-sync-retry"])';
// Other permission actions, such as "Implement with Auto" on plans (Paseo 0.13) or OpenCode's "Allow once"; either variant.
export const ACTION = '[data-testid^="permission-request-action-"]';
export const WORKING_BOX = '[data-cp-part="loader"]';
// Paseo 0.20 wraps a search picker's options in a listbox inside the picker: that one is part of the picker, not a surface of its own.
// The plugin's @ list (composer-mentions) is one too. :where keeps the specificity of a bare [role=listbox], which the @ list's own rules beat.
export const LISTBOX = '[role="listbox"]:where(:not([data-testid="combobox-desktop-container"] [role="listbox"], [data-cp-mention-group]))';
export const SURFACE = `:is([data-testid="combobox-desktop-container"], [data-cp-part="menu"], [role="menu"], ${LISTBOX}, [data-testid="command-center-panel"])`;
// A SURFACE as an ancestor, tagged by tagParts. Its testIDs and roles sit on most ancestors, so `${SURFACE} x` walked every ancestor of
// every x in the page; a rare attribute lets the browser reject them at once (plugin CSS cost of a full style recalc: ~9ms to ~4ms at 1.8k nodes).
export const IN_SURFACE = "[data-cp-surface]";
export const SETTINGS_PANE = '[data-testid="settings-detail-pane"]';
// The panels the composer's subagent and task pills open (Paseo 0.14 rows light an inset child).
export const TRACK_PANEL = ':is([data-testid="subagents-track-header-panel"], [data-testid="agent-task-list-header-panel"], [data-testid="background-work-panel"])';
// The panel the composer's background tasks pill opens (Paseo 0.16): a MenuSurface whose rows are plain views.
export const BG_PANEL = '[data-testid="background-work-panel"]';
export const POP ='[data-testid="combobox-desktop-container"]';
// Every modal Paseo centers over the window (Add project, Usage, Keyboard shortcuts, What's new, Import session, …).
export const MODAL = '[role="dialog"][aria-modal="true"]:not([data-testid="combobox-desktop-container"])';
