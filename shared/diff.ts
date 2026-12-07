import type { ToolCallDetail } from "@getpaseo/protocol/agent-types";

export type DiffLine = { sign: " " | "+" | "-"; text: string; n?: number; gap?: boolean };

type EditDetail = Extract<ToolCallDetail, { type: "edit" }>;

const CONTEXT_LINES = 3;
// Bounds worst-case Myers memory (~4 MiB) and time (~10 ms) on complete rewrites of large files.
const MAX_EDIT_DISTANCE = 1024;
// Paseo's limitAgentTimelineItemContent cuts long strings with `…[truncated <size>]`.
const TRUNCATED_SUFFIX = /…\[truncated(?: \d+(?:\.\d+)? (?:B|KB|MB))?\]$/;
const HUNK_HEADER = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))?/;
const GIT_HEADER = /^(?:diff --git |index |old mode |new mode |new file mode |deleted file mode |rename (?:from|to) |copy (?:from|to) |(?:dis)?similarity index |Binary files |GIT binary patch)/;
const TRUNCATED_LINE = /^(?:…|\.\.\.)\[.+\]$/;
const GAP: DiffLine = { sign: " ", text: "…", gap: true };

type NormalizedText = { lines: string[]; truncated: boolean; endedWithNewlineBeforeTrunc: boolean };

function normalizeLines(raw: string | undefined): NormalizedText {
  if (!raw) return { lines: [], truncated: false, endedWithNewlineBeforeTrunc: false };
  const normalized = raw.replace(/\r\n?/g, "\n");
  const match = TRUNCATED_SUFFIX.exec(normalized);
  const truncated = match !== null;
  const body = match ? normalized.slice(0, match.index) : normalized;
  if (!body) return { lines: [], truncated, endedWithNewlineBeforeTrunc: false };
  const endedWithNewlineBeforeTrunc = truncated && body.endsWith("\n");
  const trimmed = body.endsWith("\n") ? body.slice(0, -1) : body;
  return { lines: trimmed.split("\n"), truncated, endedWithNewlineBeforeTrunc };
}

/** True when `raw` looks like a real unified diff rather than plain error/status prose (e.g. failed ACP edits). */
function isUnifiedDiff(raw: string, hasOldOrNew: boolean): boolean {
  const normalized = raw.replace(/\r\n?/g, "\n");
  // Paseo turns Codex `apply_patch` into a diff whose hunk headers carry no line numbers (`@@` or `@@ fn foo`).
  if (/^@@(?:\s|$)/m.test(normalized)) return true;
  // When oldString/newString are available, prefer computing a real line diff over a hunkless text block.
  if (hasOldOrNew) return false;
  const lines = (normalized.endsWith("\n") ? normalized.slice(0, -1) : normalized).split("\n");
  let sawFileHeader = false;
  let sawAddOrDel = false;
  for (const line of lines) {
    if (!line || line.startsWith("\\") || GIT_HEADER.test(line)) continue;
    if (line.startsWith("--- ") || line.startsWith("+++ ")) {
      sawFileHeader = true;
      continue;
    }
    if (line[0] === "+" || line[0] === "-") {
      sawAddOrDel = true;
      continue;
    }
    if (line[0] === " ") continue;
    return false;
  }
  return sawFileHeader && sawAddOrDel;
}

function parseUnifiedDiff(raw: string): DiffLine[] {
  const normalized = raw.replace(/\r\n?/g, "\n");
  const trimmed = normalized.endsWith("\n") ? normalized.slice(0, -1) : normalized;
  if (!trimmed) return [];
  const rawLines = trimmed.split("\n");
  const out: DiffLine[] = [];
  let oldNo = 0;
  let newNo = 0;
  let oldRem = 0;
  let newRem = 0;
  let inHunk = false;
  let hasLineNumbers = false;
  for (let i = 0; i < rawLines.length; i++) {
    const l = rawLines[i]!;
    const hunk = HUNK_HEADER.exec(l);
    if (hunk) {
      if (out.length > 0) out.push(GAP);
      oldNo = Number(hunk[1]);
      oldRem = hunk[2] !== undefined ? Number(hunk[2]) : 1;
      newNo = Number(hunk[3]);
      newRem = hunk[4] !== undefined ? Number(hunk[4]) : 1;
      inHunk = true;
      hasLineNumbers = true;
      continue;
    }
    if (/^@@(?:\s|$)/.test(l)) {
      if (out.length > 0) out.push(GAP);
      inHunk = true;
      hasLineNumbers = false;
      continue;
    }
    // Paseo separates files of a Codex patch with a blank line.
    if (!l && rawLines[i + 1]?.startsWith("diff --git ")) continue;
    if (l.startsWith("diff --git ")) {
      inHunk = false;
      hasLineNumbers = false;
      continue;
    }
    if (l.startsWith("\\")) continue;
    if (!inHunk) {
      if (!l || l.startsWith("+++") || l.startsWith("---") || GIT_HEADER.test(l)) continue;
    } else {
      if (TRUNCATED_LINE.test(l)) {
        oldRem = 0;
        newRem = 0;
        out.push({ sign: " ", text: l, gap: true });
        continue;
      }
      if (
        oldRem <= 0 &&
        newRem <= 0 &&
        l.startsWith("--- ") &&
        rawLines[i + 1]?.startsWith("+++ ") &&
        HUNK_HEADER.test(rawLines[i + 2] ?? "")
      ) {
        inHunk = false;
        hasLineNumbers = false;
        continue;
      }
    }
    const sign = l[0] === "+" || l[0] === "-" ? l[0] : " ";
    const n =
      sign === "-"
        ? (oldRem--, oldNo++)
        : sign === "+"
          ? (newRem--, newNo++)
          : (oldRem--, newRem--, oldNo++, newNo++);
    out.push({ sign, text: l.slice(1), n: hasLineNumbers ? n : undefined });
  }
  return out;
}

/** Myers O(ND) shortest edit script on two line arrays, bounded by `maxDistance`. Returns null if exceeded. */
function myersDiff(a: readonly string[], b: readonly string[], maxDistance: number): DiffLine[] | null {
  const n = a.length;
  const m = b.length;
  if (n === 0) return b.map((text) => ({ sign: "+", text }));
  if (m === 0) return a.map((text) => ({ sign: "-", text }));
  const max = Math.min(n + m, maxDistance);
  const v = new Int32Array(2 * max + 1);
  const trace: Int32Array[] = [];
  for (let d = 0; d <= max; d++) {
    trace.push(v.slice(max - d, max + d + 1));
    for (let k = -d; k <= d; k += 2) {
      let x =
        k === -d || (k !== d && v[max + k - 1]! < v[max + k + 1]!)
          ? v[max + k + 1]!
          : v[max + k - 1]! + 1;
      let y = x - k;
      while (x < n && y < m && a[x] === b[y]) {
        x++;
        y++;
      }
      v[max + k] = x;
      if (x >= n && y >= m) {
        const ops: DiffLine[] = [];
        let cx = n;
        let cy = m;
        for (let bd = d; bd > 0; bd--) {
          const prev = trace[bd]!;
          const ck = cx - cy;
          const prevK =
            ck === -bd || (ck !== bd && prev[bd + ck - 1]! < prev[bd + ck + 1]!)
              ? ck + 1
              : ck - 1;
          const prevX = prev[bd + prevK]!;
          const prevY = prevX - prevK;
          while (cx > prevX && cy > prevY) {
            ops.push({ sign: " ", text: a[cx - 1]! });
            cx--;
            cy--;
          }
          if (cx === prevX) {
            ops.push({ sign: "+", text: b[cy - 1]! });
            cy--;
          } else {
            ops.push({ sign: "-", text: a[cx - 1]! });
            cx--;
          }
        }
        while (cx > 0 && cy > 0) {
          ops.push({ sign: " ", text: a[cx - 1]! });
          cx--;
          cy--;
        }
        return ops.reverse();
      }
    }
  }
  return null;
}

/**
 * When Paseo truncates oldString/newString at its per-item byte cap, an edit earlier in the file shifts where the
 * cutoff lands, producing phantom deletions/additions at the very tail. Drop that tail hunk when one side's cut
 * boundary matches the other side's lines, or drop a trailing cut partial line adjacent to a real edit.
 */
function stripTruncationTail(ops: DiffLine[], oldText: NormalizedText, newText: NormalizedText, suffix: number): DiffLine[] {
  if (suffix > 0 || (!oldText.truncated && !newText.truncated) || ops.length === 0) return ops;
  let tailStart = ops.length;
  while (tailStart > 0 && ops[tailStart - 1]!.sign !== " ") tailStart--;
  if (tailStart === ops.length) return ops;
  const tail = ops.slice(tailStart);
  const dels = tail.filter((o) => o.sign === "-");
  const adds = tail.filter((o) => o.sign === "+");
  const newCutTail =
    newText.truncated &&
    ((adds.length === 1 && dels.length >= 1 && adds[0]!.text.length > 0 && dels[0]!.text.startsWith(adds[0]!.text)) ||
      (newText.endedWithNewlineBeforeTrunc && adds.length === 0 && dels.length >= 1));
  const oldCutTail =
    oldText.truncated &&
    ((dels.length === 1 && adds.length >= 1 && dels[0]!.text.length > 0 && adds[0]!.text.startsWith(dels[0]!.text)) ||
      (oldText.endedWithNewlineBeforeTrunc && dels.length === 0 && adds.length >= 1));
  if (newCutTail || oldCutTail) return ops.slice(0, tailStart);

  // If a real edit reached right up to the cutoff line, drop only the final cut partial-line pair.
  if (dels.length >= 1 && adds.length >= 1) {
    const lastDel = dels.at(-1)!;
    const lastAdd = adds.at(-1)!;
    const cutLastPair =
      (newText.truncated && lastAdd.text.trim().length > 0 && lastDel.text.startsWith(lastAdd.text)) ||
      (oldText.truncated && lastDel.text.trim().length > 0 && lastAdd.text.startsWith(lastDel.text));
    if (cutLastPair) {
      const delIdx = ops.lastIndexOf(lastDel);
      const addIdx = ops.lastIndexOf(lastAdd);
      return ops.filter((_, idx) => idx !== delIdx && idx !== addIdx);
    }
  }
  return ops;
}

/** Collapse unchanged spans beyond `CONTEXT_LINES` around each edit into `…` gap rows. */
function foldContext(prefix: readonly string[], midOps: readonly DiffLine[], suffix: readonly string[]): DiffLine[] {
  let firstChange = -1;
  let lastChange = -1;
  for (let i = 0; i < midOps.length; i++) {
    if (midOps[i]!.sign !== " ") {
      if (firstChange < 0) firstChange = i;
      lastChange = i;
    }
  }
  if (firstChange < 0) return [];

  const out: DiffLine[] = [];
  const leadCount = prefix.length + firstChange;
  if (leadCount > CONTEXT_LINES) out.push(GAP);
  const leadStart = Math.max(0, leadCount - CONTEXT_LINES);
  for (let i = leadStart; i < leadCount; i++) {
    const text = i < prefix.length ? prefix[i]! : midOps[i - prefix.length]!.text;
    out.push({ sign: " ", text });
  }

  let i = firstChange;
  while (i <= lastChange) {
    if (midOps[i]!.sign !== " ") {
      out.push(midOps[i]!);
      i++;
      continue;
    }
    const start = i;
    while (i <= lastChange && midOps[i]!.sign === " ") i++;
    const runLen = i - start;
    if (runLen <= CONTEXT_LINES * 2) {
      for (let j = start; j < i; j++) out.push(midOps[j]!);
    } else {
      for (let j = start; j < start + CONTEXT_LINES; j++) out.push(midOps[j]!);
      out.push(GAP);
      for (let j = i - CONTEXT_LINES; j < i; j++) out.push(midOps[j]!);
    }
  }

  const midTailCount = midOps.length - 1 - lastChange;
  const trailCount = midTailCount + suffix.length;
  const keepTrail = Math.min(trailCount, CONTEXT_LINES);
  for (let j = 0; j < keepTrail; j++) {
    const text = j < midTailCount ? midOps[lastChange + 1 + j]!.text : suffix[j - midTailCount]!;
    out.push({ sign: " ", text });
  }
  if (trailCount > CONTEXT_LINES) out.push(GAP);
  return out;
}

function diffStrings(oldRaw: string | undefined, newRaw: string | undefined): DiffLine[] {
  const oldText = normalizeLines(oldRaw);
  const newText = normalizeLines(newRaw);
  const a = oldText.lines;
  const b = newText.lines;
  let prefix = 0;
  while (prefix < a.length && prefix < b.length && a[prefix] === b[prefix]) prefix++;
  let suffix = 0;
  while (
    suffix < a.length - prefix &&
    suffix < b.length - prefix &&
    a[a.length - 1 - suffix] === b[b.length - 1 - suffix]
  ) {
    suffix++;
  }
  if (prefix + suffix === a.length && prefix + suffix === b.length) return [];

  const midOld = a.slice(prefix, a.length - suffix);
  const midNew = b.slice(prefix, b.length - suffix);
  const rawMid =
    myersDiff(midOld, midNew, MAX_EDIT_DISTANCE) ?? [
      ...midOld.map((text): DiffLine => ({ sign: "-", text })),
      ...midNew.map((text): DiffLine => ({ sign: "+", text })),
    ];
  const midOps = stripTruncationTail(rawMid, oldText, newText, suffix);
  return foldContext(a.slice(0, prefix), midOps, a.slice(a.length - suffix));
}

type CacheEntry = { unifiedDiff?: string; oldString?: string; newString?: string; lines: DiffLine[] };
const cache = new WeakMap<EditDetail, CacheEntry>();

/** Diff rows with line numbers from `@@` hunk headers, or a contextual line diff computed from old/new strings. */
export function diffLines(d: EditDetail): DiffLine[] {
  const hit = cache.get(d);
  if (hit && hit.unifiedDiff === d.unifiedDiff && hit.oldString === d.oldString && hit.newString === d.newString) {
    return hit.lines;
  }
  const hasOldOrNew = d.oldString !== undefined || d.newString !== undefined;
  const lines =
    d.unifiedDiff && isUnifiedDiff(d.unifiedDiff, hasOldOrNew)
      ? parseUnifiedDiff(d.unifiedDiff)
      : hasOldOrNew
        ? diffStrings(d.oldString, d.newString)
        : [];
  cache.set(d, { unifiedDiff: d.unifiedDiff, oldString: d.oldString, newString: d.newString, lines });
  return lines;
}
