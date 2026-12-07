import assert from "node:assert/strict";
import { test } from "node:test";
import { diffLines } from "../shared/diff.ts";
import { recapData } from "../shared/recap.ts";
import { toolData, toolSchema, turnMarkdown } from "../client/model.ts";

const edit = (detail) => ({ type: "edit", filePath: "/repo/src/file.ts", ...detail });
const tool = (detail, extra = {}) => ({ type: "tool_call", callId: "1", name: "Edit", status: "completed", error: null, detail, ...extra });

test("diffLines: full-file old/new edits compute minimal diff with 3-line context and gap folds", () => {
  const lines = Array.from({ length: 600 }, (_, i) => `const line${i} = ${i};`);
  const next = [...lines];
  next[250] = "const line250 = 'updated';";

  const dl = diffLines(edit({ oldString: lines.join("\n"), newString: next.join("\n") }));
  assert.deepEqual(
    dl.map((l) => [l.gap ? "gap" : l.sign, l.text]),
    [
      ["gap", "…"],
      [" ", "const line247 = 247;"],
      [" ", "const line248 = 248;"],
      [" ", "const line249 = 249;"],
      ["-", "const line250 = 250;"],
      ["+", "const line250 = 'updated';"],
      [" ", "const line251 = 251;"],
      [" ", "const line252 = 252;"],
      [" ", "const line253 = 253;"],
      ["gap", "…"],
    ],
  );
  // Edits past line 200 appear directly in toolData().detail.lines with true +1 −1 counts.
  const td = toolData(tool(edit({ oldString: lines.join("\n"), newString: next.join("\n") })));
  assert.equal(td.meta, "+1 −1");
  assert.ok(toolSchema.parse(td).detail?.kind === "diff");
  assert.equal(td.detail.lines.some((l) => l.text === "const line250 = 'updated';"), true);
});

test("diffLines: merges hunks separated by 6 unchanged lines and splits 7+ with a gap", () => {
  const mk = (gap) => {
    const a = ["h1", ...Array.from({ length: gap }, (_, i) => `u${i}`), "h2"];
    const b = ["h1_new", ...Array.from({ length: gap }, (_, i) => `u${i}`), "h2_new"];
    return diffLines(edit({ oldString: a.join("\n"), newString: b.join("\n") }));
  };
  const merged = mk(6);
  assert.equal(merged.some((l) => l.gap), false);
  assert.equal(merged.filter((l) => l.sign === " ").length, 6);

  const split = mk(7);
  assert.deepEqual(
    split.map((l) => (l.gap ? "…" : `${l.sign}:${l.text}`)),
    ["-:h1", "+:h1_new", " :u0", " :u1", " :u2", "…", " :u4", " :u5", " :u6", "-:h2", "+:h2_new"],
  );
});

test("diffLines: handles identical text, CRLF normalization, pure additions, deletions, and snippets", () => {
  assert.deepEqual(diffLines(edit({ oldString: "a\r\nb\r\n", newString: "a\nb\n" })), []);
  assert.deepEqual(diffLines(edit({ oldString: "same\n" })), [{ sign: "-", text: "same" }]);
  assert.deepEqual(diffLines(edit({ oldString: "", newString: "a\nb\n" })), [
    { sign: "+", text: "a" },
    { sign: "+", text: "b" },
  ]);
  // Snippet edits keep shared context as unchanged space lines rather than counting them as + and -.
  const snippet = diffLines(edit({ oldString: "before\nold()\nafter", newString: "before\nnew()\nafter" }));
  assert.deepEqual(snippet, [
    { sign: " ", text: "before" },
    { sign: "-", text: "old()" },
    { sign: "+", text: "new()" },
    { sign: " ", text: "after" },
  ]);
});

test("diffLines: strips shifted tail hunks from Paseo 64 KiB truncation while preserving real edits", () => {
  const base = Array.from({ length: 40 }, (_, i) => `const item_${i} = "value_${i}_padding";`);
  const inserted = [...base.slice(0, 10), "const insertedOne = true;", "const insertedTwo = true;", ...base.slice(10)];

  // Earlier insertions push later lines out of newString's byte cap; tail ends mid-line.
  const oldTruncShift = [...base, "const tailComplete = 123;", "const tailPartial = 'abcdefg'"].join("\n") + "…[truncated 34.3 KB]";
  const newTruncMid = [...inserted, "const tailComplete = 123;", "const tailPart"].join("\n") + "…[truncated 34.3 KB]";
  const resMid = diffLines(edit({ oldString: oldTruncShift, newString: newTruncMid }));
  assert.equal(resMid.filter((l) => l.sign === "+").length, 2);
  assert.equal(resMid.filter((l) => l.sign === "-").length, 0);

  // Cutoff right on a newline boundary on newString leaves extra - lines from oldString.
  const newTruncNl = [...inserted].join("\n") + "\n…[truncated 32.0 KB]";
  const resNl = diffLines(edit({ oldString: oldTruncShift, newString: newTruncNl }));
  assert.equal(resNl.filter((l) => l.sign === "+").length, 2);
  assert.equal(resNl.filter((l) => l.sign === "-").length, 0);

  // Opposite shift (deletion earlier means oldString stops earlier than newString).
  const oldCutEarlier = [...base, "const tailEar"].join("\n") + "…[truncated 16.0 KB]";
  const newCutLater = [...base.slice(0, 5), ...base.slice(7), "const tailEarlier = 1;", "const afterTail = 2;"].join("\n") + "…[truncated 16.4 KB]";
  const resDel = diffLines(edit({ oldString: oldCutEarlier, newString: newCutLater }));
  assert.equal(resDel.filter((l) => l.sign === "+").length, 0);
  assert.equal(resDel.filter((l) => l.sign === "-").length, 2);

  // Only cutoff shift with no earlier diff returns [] instead of phantom +1 -1.
  const shiftOnly = diffLines(
    edit({
      oldString: "a\nb\nc\nconst partialLine = true…[truncated 10 B]",
      newString: "a\nb\nc\nconst partial…[truncated 20 B]",
    }),
  );
  assert.deepEqual(shiftOnly, []);

  // Adjacent edit right before a shifted cutoff line drops only the cut partial line.
  const adj = diffLines(
    edit({
      oldString: "ctx\nx = 1\nfoo(arg1, arg2…[truncated 1.2 KB]",
      newString: "ctx\nx = 2000\nfoo(arg1, ar…[truncated 1.2 KB]",
    }),
  );
  assert.deepEqual(adj, [
    { sign: " ", text: "ctx" },
    { sign: "-", text: "x = 1" },
    { sign: "+", text: "x = 2000" },
  ]);

  // Genuine additions appended after an untruncated oldString are preserved.
  const appended = diffLines(
    edit({
      oldString: "const a = 1;\n}",
      newString: "const a = 1;\n}\nconst added = 2;\nconst more = '…[truncated 1.0 KB]",
    }),
  );
  assert.deepEqual(appended, [
    { sign: " ", text: "const a = 1;" },
    { sign: " ", text: "}" },
    { sign: "+", text: "const added = 2;" },
    { sign: "+", text: "const more = '" },
  ]);
});

test("diffLines and toolData: ignore plain error prose in unifiedDiff on failed ACP edits", () => {
  const msg = "no edits were applied; fix these and send all the edits again:\n- edit 1: target content not found";
  assert.deepEqual(diffLines(edit({ unifiedDiff: msg })), []);
  const failed = toolData(tool(edit({ unifiedDiff: msg }), { status: "failed", error: { message: msg } }));
  assert.equal(failed.meta, "failed");
  assert.equal(failed.detail, undefined);
  assert.equal(failed.error, "no edits were applied; fix these and send all the edits again:");

  // Plain prose starting with dashes without file headers still fails validation.
  assert.deepEqual(diffLines(edit({ unifiedDiff: "- edit 1: not found\n- edit 2: not found" })), []);

  // When oldString/newString are available and unifiedDiff is prose, fall back to diffStrings.
  const fallback = diffLines(edit({ oldString: "a\nb", newString: "a\nc", unifiedDiff: "applied" }));
  assert.deepEqual(fallback, [
    { sign: " ", text: "a" },
    { sign: "-", text: "b" },
    { sign: "+", text: "c" },
  ]);
});

test("diffLines: unifiedDiff handles git headers, multiple hunks, SQL comment deletions, and hunkless diffs", () => {
  const multi = [
    "diff --git a/a.sql b/a.sql",
    "index 1111111..2222222 100644",
    "--- a/a.sql",
    "+++ b/a.sql",
    "@@ -5,2 +5,2 @@",
    " SELECT 1;",
    "--- removed SQL comment",
    "+++ added plus line",
    "@@ -20,2 +20,2 @@",
    "-SELECT 2;",
    "+SELECT 3;",
    "…[truncated 128 B]",
    "--- b.sql",
    "+++ b.sql",
    "@@ -1 +1 @@",
    "-OLD;",
    "+NEW;",
  ].join("\n");
  assert.deepEqual(diffLines(edit({ unifiedDiff: multi })), [
    { sign: " ", text: "SELECT 1;", n: 5 },
    { sign: "-", text: "-- removed SQL comment", n: 6 },
    { sign: "+", text: "++ added plus line", n: 6 },
    { sign: " ", text: "…", gap: true },
    { sign: "-", text: "SELECT 2;", n: 20 },
    { sign: "+", text: "SELECT 3;", n: 20 },
    { sign: " ", text: "…[truncated 128 B]", gap: true },
    { sign: " ", text: "…", gap: true },
    { sign: "-", text: "OLD;", n: 1 },
    { sign: "+", text: "NEW;", n: 1 },
  ]);

  // A unified diff without @@ headers does not invent incrementing line numbers starting at 1.
  const hunkless = "--- a.ts\n+++ b.ts\n-one\n-two\n+three";
  assert.deepEqual(diffLines(edit({ unifiedDiff: hunkless })), [
    { sign: "-", text: "one", n: undefined },
    { sign: "-", text: "two", n: undefined },
    { sign: "+", text: "three", n: undefined },
  ]);
});

test("diffLines: Codex patches with unnumbered hunk headers keep their rows, without line numbers", () => {
  // The shape Paseo's applyPatchToUnifiedDiff makes from a two-file Codex apply_patch.
  const unifiedDiff = [
    "diff --git a/src/a.ts b/src/a.ts", "--- a/src/a.ts", "+++ b/src/a.ts", "@@ function foo", " const a = 1;", "-const b = 2;", "+const b = 3;",
    "", "diff --git a/src/b.ts b/src/b.ts", "--- /dev/null", "+++ b/src/b.ts", "@@", "+export {};",
  ].join("\n");
  assert.deepEqual(
    diffLines(edit({ unifiedDiff })).map((l) => [l.gap ? "gap" : l.sign, l.text, l.n]),
    [[" ", "const a = 1;", undefined], ["-", "const b = 2;", undefined], ["+", "const b = 3;", undefined], ["gap", "…", undefined], ["+", "export {};", undefined]],
  );
});

test("diffLines: bounds worst-case edit distance cleanly on complete rewrites", () => {
  const a = Array.from({ length: 1200 }, (_, i) => `old_${i}`);
  const b = Array.from({ length: 1200 }, (_, i) => `new_${i}`);
  const dl = diffLines(edit({ oldString: a.join("\n"), newString: b.join("\n") }));
  assert.equal(dl.filter((l) => l.sign === "-").length, 1200);
  assert.equal(dl.filter((l) => l.sign === "+").length, 1200);
});

test("recapData and turnMarkdown report true +/− counts for full-file old/new edits", () => {
  const oldLines = Array.from({ length: 300 }, (_, i) => `line ${i}`);
  const newLines = [...oldLines];
  newLines.splice(150, 1, "changed 1", "added 2");
  const timeline = [
    { type: "user_message", text: "update line 150" },
    { type: "assistant_message", text: "Updated." },
    tool({ type: "edit", filePath: "/w/src/big.ts", oldString: oldLines.join("\n"), newString: newLines.join("\n") }),
  ];
  assert.deepEqual(recapData(timeline, "/w"), {
    files: [{ path: "src/big.ts", added: 2, removed: 1 }],
    commands: 0,
    failed: [],
  });
  assert.equal(
    turnMarkdown(timeline, "/w"),
    "> update line 150\n\nUpdated.\n\n**Changes** · 1 file +2 −1\n- `src/big.ts` +2 −1",
  );
});
