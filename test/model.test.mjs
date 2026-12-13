import assert from "node:assert/strict";
import { test } from "node:test";
import { errorText, hideableKind, imageData, noticeData, toolData, toolSchema } from "../client/model.ts";

const tool = (detail, extra = {}) => ({ type: "tool_call", callId: "1", name: "Bash", status: "completed", error: null, detail, ...extra });

test("shell: tense follows status, nonzero exit is flagged", () => {
  const running = toolData(tool({ type: "shell", command: "npm test\n--watch" }, { status: "running" }));
  assert.equal(running.verb, "Running");
  assert.equal(running.target, "npm test");
  const failed = toolData(tool({ type: "shell", command: "npm test", exitCode: 1, output: "FAIL" }, { status: "failed", error: { message: "x" } }));
  assert.equal(failed.verb, "Ran");
  assert.equal(failed.meta, "exit 1");
  assert.equal(failed.metaTone, "danger");
  assert.equal(failed.detail.kind, "output");
});

test("edit: counts come from old/new strings when no unified diff", () => {
  const d = toolData(tool({ type: "edit", filePath: "/a/b/c/d/e.ts", oldString: "x\ny", newString: "z" }));
  assert.equal(d.meta, "+1 −2");
  assert.equal(d.target, "…/c/d/e.ts");
  assert.deepEqual(d.detail.lines.map((l) => l.sign), ["-", "-", "+"]);
});

test("edit: unified diff headers are dropped, hunk headers give line numbers", () => {
  const d = toolData(tool({ type: "edit", filePath: "a.ts", unifiedDiff: "--- a\n+++ b\n@@ -12,2 +12 @@\n-old\n+new\n same" }));
  assert.deepEqual(d.detail.lines, [{ sign: "-", text: "old", n: 12 }, { sign: "+", text: "new", n: 12 }, { sign: " ", text: "same", n: 13 }]);
});

test("canceled overrides verb and icon; every output passes the renderer schema", () => {
  const d = toolData(tool({ type: "read", filePath: "a.ts" }, { status: "canceled" }));
  assert.equal(d.verb, "Canceled");
  assert.equal(d.icon, "CircleSlash");
  for (const detail of [
    { type: "search", query: "q", numMatches: 1, numFiles: 2, filePaths: ["a"] },
    { type: "search", query: "q", toolName: "web_search", webResults: [{ title: "T", url: "https://x.dev" }] },
    { type: "fetch", url: "https://x.dev", code: 200, bytes: 2048 },
    { type: "worktree_setup", worktreePath: "/w", branchName: "b", log: "", commands: [{ index: 0, command: "npm ci", cwd: "/w", log: "", status: "completed", exitCode: 0 }] },
    { type: "sub_agent", subAgentType: "explore", log: "", actions: [{ index: 0, toolName: "Read" }] },
    { type: "plain_text", label: "Spoke", icon: "mic_vocal" },
    { type: "unknown", input: { id: 1 }, output: null },
  ]) {
    toolSchema.parse(JSON.parse(JSON.stringify(toolData(tool(detail)))));
  }
  assert.equal(toolData(tool({ type: "search", query: "q", numMatches: 1, numFiles: 2 })).meta, "1 match · 2 files");
  assert.equal(toolData(tool({ type: "plain_text", icon: "mic_vocal" })).icon, "MicVocal");
});

test("task notifications drop raw XML and keep the summary", () => {
  const d = toolData(tool({ type: "plain_text", label: "Fix ids", icon: "wrench", text: "<task-notification>…" }, { name: "task_notification" }));
  assert.equal(d.verb, "Background task");
  assert.equal(d.target, "Fix ids");
  assert.equal(d.detail, undefined);
});

test("notices", () => {
  assert.equal(noticeData({ type: "compaction", status: "completed", trigger: "manual", preTokens: 182400 }).text, "Context manually compacted · 182K tokens");
  assert.equal(noticeData({ type: "compaction", status: "loading" }).pulsing, true);
  assert.equal(noticeData({ type: "error", message: "boom" }).variant, "inline");
});

test("image-only assistant messages become thumbnails; mixed text stays native", () => {
  assert.deepEqual(imageData("![Image](file:///a.png)![](file:///b.png)\n"), {
    images: [{ alt: "Image", url: "file:///a.png" }, { alt: "Image", url: "file:///b.png" }],
  });
  assert.equal(imageData("Here it is: ![Image](file:///a.png)"), undefined);
  assert.equal(imageData("no images"), undefined);
});

test("errors read as one line: message first, never a lone brace", () => {
  assert.equal(errorText({ message: "Command failed\nstack…" }), "Command failed");
  assert.equal(errorText({ code: 1 }), '{"code":1}');
  assert.equal(errorText("\n  boom  \n"), "boom");
  assert.equal(errorText(null), undefined);
});

test("claude shell failures: exit code goes to meta, tool_result content becomes output", () => {
  const d = toolData(tool({ type: "shell", command: "rg x" }, { status: "failed", error: { type: "tool_result", content: "Exit code 2\nline one\nline two" } }));
  assert.equal(d.meta, "exit 2");
  assert.equal(d.error, undefined);
  assert.equal(d.detail.text, "line one\nline two");
  assert.equal(errorText({ type: "tool_result", content: [{ type: "text", text: "\nPermission denied" }] }), "Permission denied");
});

test("highlight colors code tokens and keeps every character", async () => {
  const { highlight } = await import("../client/highlight.ts");
  const line = 'const user = await verifyToken(req.headers.auth) // 401 if "missing"';
  const spans = highlight(line);
  assert.equal(spans.map((s) => s.text).join(""), line);
  const kind = (t) => spans.find((s) => s.text === t)?.kind;
  assert.equal(kind("const"), "keyword");
  assert.equal(kind("await"), "keyword");
  assert.equal(kind("verifyToken"), "function");
  assert.equal(kind("="), "operator");
  assert.equal(kind("// 401 if \"missing\""), "comment");
  assert.equal(highlight('{ "id": 12, "ok": true }').filter((s) => s.kind).map((s) => s.kind).join(" "), "punctuation string operator number punctuation string operator constant punctuation");
});

test("shell highlighting: commands after pipes and &&, flags, variables, strings, comments", async () => {
  const { highlightShell } = await import("../client/highlight.ts");
  const line = `F=$(rg -l "export" src) && cat $F | head -20 2>&1; sudo npm test # run`;
  const spans = highlightShell(line);
  assert.equal(spans.map((s) => s.text).join(""), line);
  const kinds = Object.fromEntries(spans.filter((s) => s.kind).map((s) => [s.text, s.kind]));
  assert.equal(kinds.F, "variable");
  assert.equal(kinds.rg, "function");
  assert.equal(kinds["-l"], "parameter");
  assert.equal(kinds['"export"'], "string");
  assert.equal(kinds.cat, "function");
  assert.equal(kinds.$F, "variable");
  assert.equal(kinds.head, "function");
  assert.equal(kinds["2>&1"], "operator");
  assert.equal(kinds.sudo, "keyword");
  assert.equal(kinds.npm, "function");
  assert.equal(kinds["# run"], "comment");
  assert.equal(kinds.test, undefined);
});

test("shell blocks: heredoc bodies are code, the terminator closes them, each line starts a command", async () => {
  const { highlightShellBlock } = await import("../client/highlight.ts");
  const text = "python3 - <<'EOF'\nimport json\nEOF\necho done";
  const spans = highlightShellBlock(text);
  assert.equal(spans.map((s) => s.text).join(""), text);
  const kinds = spans.filter((s) => s.kind).map((s) => `${s.text}:${s.kind}`);
  assert.ok(kinds.includes("python3:function"));
  assert.ok(kinds.includes("import:keyword"));
  assert.ok(kinds.includes("EOF:keyword"));
  assert.ok(kinds.includes("echo:function"));
});

test("every highlight theme colors every token kind; presets point at real highlight themes", async () => {
  const { SYNTAX_THEMES } = await import("../client/highlight.ts");
  const { PRESETS, themeSchema } = await import("../shared/theme.ts");
  for (const t of SYNTAX_THEMES) {
    assert.equal(Object.keys(t.colors).length, 10, t.id);
    for (const c of Object.values(t.colors)) assert.match(c, /^#[0-9a-f]{6}$/, t.id);
  }
  for (const p of PRESETS) assert.ok(SYNTAX_THEMES.some((t) => t.id === p.syntax && t.appearance === p.appearance), p.id);
  assert.equal(themeSchema.parse({}).syntax, "one-dark-darker-mariana");
});

test("accent text: dark presets keep Paseo's page color, light ones take whichever of text and white reads best", async () => {
  const { PRESETS, onAccent, contrast } = await import("../shared/theme.ts");
  for (const { id, appearance, colors: c } of PRESETS) {
    const fg = onAccent(c.accent, c.background, c.foreground);
    if (appearance === "dark") assert.equal(fg, c.background, id);
    assert.ok(contrast(fg, c.accent) >= 4.5, `${id} ${fg} on ${c.accent}`);
  }
  assert.equal(onAccent("rgb(1, 2, 3)", "#000000", "#ffffff"), "#000000");
});

test("hideable kinds: only completed reads, searches, fetches and background tasks", async () => {
  const { prefsSchema } = await import("../shared/timeline.ts");
  assert.equal(hideableKind(tool({ type: "read", filePath: "a.ts" })), "read");
  assert.equal(hideableKind(tool({ type: "search", query: "x" })), "search");
  assert.equal(hideableKind(tool({ type: "plain_text", label: "Done" }, { name: "task_notification" })), "task");
  assert.equal(hideableKind(tool({ type: "read", filePath: "a.ts" }, { status: "failed" })), undefined);
  assert.equal(hideableKind(tool({ type: "read", filePath: "a.ts" }, { status: "running" })), undefined);
  assert.equal(hideableKind(tool({ type: "shell", command: "ls" })), undefined);
  assert.deepEqual(prefsSchema.parse({}), { reasoning: "paseo", toolDetails: "collapsed", commandColors: "expanded", diffWrap: "off", hidden: [], userMessages: "clamp", userMarkdown: "on", steps: "faded", selectionCopy: "on", mentions: "on", stash: "on", fileRefs: "on", fileLinks: "on", uiTracking: 0, codeTracking: 0, density: "normal", rowIcons: { steps: "show", tool: "show", thought: "show" }, merge: "on", phoneChat: "on", iconSet: "lucide", loader: "dots", loaderSize: "s", nativeStyle: "design", windowStyle: "flat", recap: "on", diagrams: "pele", html: "off", images: "small", imageStacks: "off", imageStackOpen: "hover", richText: { quote: "a", table: "a", code: "a", inline: "a", heading: "a", list: "a", callout: "a", rule: "a" } });
  assert.equal(prefsSchema.parse({ diffWrap: "on" }).diffWrap, "on");
  assert.equal(prefsSchema.parse({ iconSet: "solar" }).iconSet, "lucide");
  // Image stack choices round-trip; a bad saved value falls back for that pref alone instead of failing the whole parse.
  const stacks = prefsSchema.parse({ images: "xlarge", imageStacks: "on", imageStackOpen: "click", diffWrap: "on" });
  assert.deepEqual([stacks.images, stacks.imageStacks, stacks.imageStackOpen], ["xlarge", "on", "click"]);
  const bad = prefsSchema.parse({ images: "huge", imageStacks: "yes", imageStackOpen: "drag", diffWrap: "on" });
  assert.deepEqual([bad.images, bad.imageStacks, bad.imageStackOpen, bad.diffWrap], ["small", "off", "hover", "on"]);
  // A saved single choice from before icons were per kind applies to all three.
  assert.deepEqual(prefsSchema.parse({ rowIcons: "hide" }).rowIcons, { steps: "hide", tool: "hide", thought: "hide" });
  // Saved prefs from before rich text variants still load, with each element on its base style.
  assert.equal(prefsSchema.parse({ images: "large" }).richText.callout, "a");
  assert.equal(prefsSchema.parse({ richText: { table: "c" } }).richText.table, "c");
  // Only tables have a fourth style.
  assert.equal(prefsSchema.parse({ richText: { table: "d" } }).richText.table, "d");
  assert.equal(prefsSchema.parse({ steps: "merged" }).steps, "faded");
  assert.equal(prefsSchema.safeParse({ richText: { quote: "d" } }).success, false);
});

test("turn recap: files with +/− relative to cwd, failed commands with exit codes, nothing for read-only turns", async () => {
  const { recapData } = await import("../shared/recap.ts");
  const timeline = [
    { type: "user_message", text: "earlier turn" },
    tool({ type: "shell", command: "make" }, { status: "failed", error: { message: "x" } }),
    { type: "user_message", text: "this turn" },
    tool({ type: "edit", filePath: "/w/src/a.ts", unifiedDiff: "@@ -1,2 +1,2 @@\n-old\n+new\n same" }),
    tool({ type: "edit", filePath: "/w/src/a.ts", oldString: "x", newString: "y\nz" }),
    tool({ type: "write", filePath: "/w/new.md", content: "a\nb\nc" }),
    tool({ type: "edit", filePath: "/w/skip.ts", oldString: "x", newString: "y" }, { status: "failed", error: { message: "no match" } }),
    tool({ type: "shell", command: "npm test\n--watch", exitCode: 1 }),
    tool({ type: "shell", command: "rg x" }, { status: "failed", error: { type: "tool_result", content: "Exit code 2\nboom" } }),
    tool({ type: "shell", command: "ls" }),
    tool({ type: "write", filePath: "/Users/kvy/notes/todo.md", content: "x" }),
  ];
  assert.deepEqual(recapData(timeline, "/w"), {
    files: [{ path: "src/a.ts", added: 3, removed: 2 }, { path: "new.md", added: 3, removed: 0 }, { path: "~/notes/todo.md", added: 1, removed: 0 }],
    commands: 3,
    failed: [{ command: "npm test", exit: 1 }, { command: "rg x", exit: 2 }],
  });
  assert.equal(recapData([tool({ type: "read", filePath: "/w/a.ts" }), tool({ type: "shell", command: "ls" })], "/w"), undefined);
});

test("latest turn: one whole-turn tail page, filtered to the turn, skipping plugin rows", async () => {
  const { latestTurn } = await import("../server/turn.ts");
  const shell = (command, turnId) => ({ item: tool({ type: "shell", command }), turnId });
  const recap = { item: { type: "plugin", kind: "chat-polish-recap" } };
  const all = [shell("old", "t-1"), recap, ...Array.from({ length: 450 }, (_, i) => shell(`c${i}`, "t-2")), recap, shell("now", "t-3")];
  const calls = [];
  // Paseo keeps the last turn whole: the page starts at the newest turn's first entry, plugin rows after it included.
  const timeline = {
    async refetch(options) {
      calls.push(options);
      const last = all.findLast((e) => e.turnId)?.turnId;
      return { entries: all.slice(all.findIndex((e) => e.turnId === last)) };
    },
  };
  assert.deepEqual((await latestTurn(timeline, "t-3")).items.map((i) => i.detail.command), ["now"]);
  // A null turnId falls back to the newest entry's turn.
  assert.deepEqual((await latestTurn(timeline, null)).items.map((i) => i.detail.command), ["now"]);
  // A newer turn started before the read: nothing to recap.
  assert.deepEqual((await latestTurn(timeline, "t-2")).items, []);
  all.splice(-2);
  const { items } = await latestTurn(timeline, "t-2");
  assert.equal(items.length, 450);
  assert.equal(items[0].detail.command, "c0");
  assert.deepEqual(calls.at(-1), { direction: "tail", limit: 1, projection: "canonical", wholeTurns: true });
});

test("turn as Markdown: quoted prompt, reply, then changes from the recap", async () => {
  const { turnMarkdown } = await import("../client/model.ts");
  const md = turnMarkdown(
    [
      { type: "user_message", text: "old" },
      { type: "user_message", text: "fix it\nplease" },
      { type: "assistant_message", text: "Fixed." },
      tool({ type: "edit", filePath: "/w/a.ts", oldString: "x", newString: "y" }),
      tool({ type: "shell", command: "npm test" }, { status: "failed", error: { message: "x" } }),
      { type: "assistant_message", text: "Done." },
    ],
    "/w",
  );
  assert.equal(md, "> fix it\n> please\n\nFixed.\n\nDone.\n\n**Changes** · 1 file +1 −1 · 1 command · 1 failed\n- `a.ts` +1 −1\n- ✗ `npm test`");
  assert.equal(turnMarkdown([{ type: "assistant_message", text: "hi" }], "/w"), undefined);
});

test("steps: runs split on replies, fold tool updates and thought chunks, skip hidden steps, time the run", async () => {
  const { applyItem, stepRuns, stepKey, stepSummary } = await import("../client/steps.ts");
  const list = [{ item: { type: "user_message", text: "go" }, at: 1000 }];
  let at = 1000;
  for (const item of [
    { type: "reasoning", text: "Let me " },
    { type: "reasoning", text: "look." },
    tool({ type: "shell", command: "ls" }, { callId: "a", status: "running" }),
    tool({ type: "unknown", input: null, output: null }, { callId: "a" }),
    tool({ type: "read", filePath: "x.ts" }, { callId: "b" }),
    { type: "assistant_message", text: "Done" },
    { type: "assistant_message", text: " here" },
    tool({ type: "edit", filePath: "x.ts", oldString: "a", newString: "b" }, { callId: "c" }),
  ]) applyItem(list, item, (at += 1000));
  assert.equal(list.length, 6);
  assert.equal(list[1].item.text, "Let me look.");
  assert.equal(list[2].item.detail.type, "shell");
  assert.equal(list[2].item.status, "completed");
  const runs = stepRuns(list, (item) => item.detail?.type === "read");
  assert.deepEqual(runs.map((r) => r.steps.map(stepKey)), [["r:Let me look.", "t:a"], ["t:c"]]);
  // From the user message (1s) to the shell call's completion (5s); the second run starts when the reply's last chunk arrived (8s).
  assert.deepEqual(runs.map((r) => r.ms), [4000, 1000]);
  // Only the run nothing has followed yet can still grow.
  assert.deepEqual(runs.map((r) => r.open), [false, true]);
  assert.equal(stepSummary(runs[0].steps), "Thought 1 time and ran 1 command");
  assert.equal(stepSummary(list.map((e) => e.item)), "Thought 1 time, edited 1 file, ran 1 command, and read 1 file");
  assert.equal(stepSummary([tool({ type: "unknown", input: null, output: null }, { name: "mcp__paseo__browser_click" }), tool({ type: "unknown", input: null, output: null }, { name: "WebSearch" })]), "Used 1 other tool and called Paseo 1 time");
});

test("steps: with Collapse turns, replies before a turn's last fold into its run; the last reply and the next turn stay out", async () => {
  const { stepRuns, stepKey, stepSummary, runHead } = await import("../client/steps.ts");
  const reply = (text) => ({ type: "assistant_message", text });
  const list = [
    { type: "user_message", text: "go" },
    tool({ type: "shell", command: "ls" }, { callId: "a" }),
    reply("Let me look."),
    tool({ type: "shell", command: "pwd" }, { callId: "b" }),
    reply("Done."),
    tool({ type: "shell", command: "date" }, { callId: "c" }),
    reply("![Image](file:///tmp/shot.png)"),
    tool({ type: "shell", command: "true" }, { callId: "d" }),
    { type: "user_message", text: "again" },
    reply("Only one."),
    reply("And the answer."),
  ].map((item, i) => ({ item, at: i * 1000 }));
  assert.deepEqual(stepRuns(list, () => false, true).map((r) => r.steps.map(stepKey)), [["t:a", "m:Let me look.", "t:b"], ["t:c", "m:![Image](file:///tmp/shot.png)", "t:d"], ["m:Only one."]]);
  // Without Collapse turns a reply ends a run, as before.
  assert.deepEqual(stepRuns(list, () => false, false).map((r) => r.steps.map(stepKey)), [["t:a"], ["t:b"], ["t:c"], ["t:d"]]);
  // The merged row stands on a run's first tool call or thought, never on a folded reply (Paseo 0.16 would fold it as a reply), unless only replies make the run.
  assert.deepEqual(stepRuns([list[0], list[2], list[1], list[4]], () => false, true).map((r) => runHead(r.steps)), ["t:a"]);
  assert.equal(runHead([reply("Only one.")]), "m:Only one.");
  // Another agent's notice steered into the running turn shares its id, so it doesn't end the turn: the reply before it still folds.
  const steered = [
    { item: { type: "user_message", text: "go" }, turn: "t1" },
    { item: tool({ type: "shell", command: "ls" }, { callId: "a" }), turn: "t1" },
    { item: reply("Waiting."), turn: "t1" },
    { item: tool({ type: "plain_text", text: "Agent x (X) finished." }, { callId: "n", name: "agent_message" }), turn: "t1" },
    { item: reply("All done."), turn: "t1" },
  ].map((e, i) => ({ ...e, at: i }));
  assert.deepEqual(stepRuns(steered, () => false, true).map((r) => r.steps.map(stepKey)), [["t:a", "m:Waiting."]]);
  // Without turn ids the notice starts a turn, as in Paseo.
  assert.deepEqual(stepRuns(steered.map(({ turn, ...e }) => e), () => false, true).map((r) => r.steps.map(stepKey)), [["t:a"]]);
  const shot = (n) => reply(`![Image](file:///var/folders/0k/cp7qlhsd4c75_t3910n0xxvm0000gp/T/paseo-attachments-amBgL7/${n}.png)`);
  assert.notEqual(stepKey(shot(1)), stepKey(shot(2)));
  assert.equal(stepSummary([reply("x")]), "Wrote 1 message");
  assert.equal(stepSummary([tool({ type: "shell", command: "ls" }), reply("x")]), "Ran 1 command");
});

test("an agent's finish notice reads as a row: its title, then only its reply", async () => {
  const { agentEventData } = await import("../client/model.ts");
  const notice = (event, text, title = "Fixture") => tool({ type: "plain_text", text, icon: "bot" }, { name: "agent_message", agentMessage: { event, sender: { id: "48a6", serverId: "srv_1", ...(title ? { title } : {}) }, text } });
  const done = agentEventData(notice("finished", "Agent 48a6 (Fixture) finished.\n\nServer: srv_1\n\n<agent-response>\nThe chart is a fixture.\n</agent-response>"));
  assert.deepEqual([done.verb, done.target, done.mono, done.status, done.detail], ["Agent finished", "Fixture", false, "completed", { kind: "prose", text: "The chart is a fixture." }]);
  const failed = agentEventData(notice("errored", "Agent 48a6 (Fixture) errored.\n\nServer: srv_1"));
  assert.deepEqual([failed.verb, failed.status, failed.detail], ["Agent errored", "failed", undefined]);
  // Paseo sends a canceled agent as errored; the status line keeps it a cancel.
  const canceled = agentEventData(notice("errored", "Agent 48a6 (Fixture) was canceled.\n\nServer: srv_1"));
  assert.deepEqual([canceled.icon, canceled.status], ["CircleSlash", "completed"]);
  // A host that dropped has no status line: the event names it and the body is the detail; no title falls back to the id.
  const lost = agentEventData(notice("errored", "Host srv_2 was removed or is unavailable.\n\nServer: srv_2", ""));
  assert.deepEqual([lost.verb, lost.target, lost.detail.text], ["Agent errored", "48a6", "Host srv_2 was removed or is unavailable."]);
  // A message from another agent, or a tool with no agentMessage, stays Paseo's.
  assert.equal(agentEventData(notice("message", "Please review the diff.")), undefined);
  assert.equal(agentEventData(tool({ type: "plain_text", text: "Agent 48a6 (Fixture) finished." }, { name: "agent_message" })), undefined);
  assert.ok(toolSchema.safeParse(done).success);
});

test("untyped tools read as words: MCP server › tool, known built-ins, labels as targets, search text", () => {
  const unknown = (name, input = null, output = null, extra = {}) => toolData(tool({ type: "unknown", input, output }, { name, ...extra }));
  assert.deepEqual([unknown("mcp__github__create_issue").target, unknown("mcp__github__create_issue").icon], ["github › Create issue", "Blocks"]);
  assert.deepEqual([unknown("mcp__paseo__create_agent").target, unknown("mcp__paseo__create_agent").icon], ["Create agent", "Bot"]);
  assert.deepEqual([unknown("mcp__paseo__browser_reload").icon, unknown("paseo.capture_terminal").icon, unknown("mcp__paseo__create_schedule").icon], ["AppWindow", "SquareTerminal", "CalendarClock"]);
  assert.equal(unknown("github.create_issue").target, "github › Create issue");
  const ask = unknown("AskUserQuestion", { description: "Pick one\nmore" }, null, { status: "running" });
  assert.deepEqual([ask.verb, ask.target, ask.icon], ["Asking", "Pick one", "MessageCircleQuestion"]);
  const speak = unknown("speak", "Hello there");
  assert.deepEqual([speak.verb, speak.target, speak.detail], ["Spoke", "Hello there", undefined]);
  assert.equal(unknown("SomeNewTool").target, "Some new tool");
  const skill = toolData(tool({ type: "plain_text", label: "paseo-plugin" }, { name: "Skill" }));
  assert.deepEqual([skill.verb, skill.target], ["Used skill", "paseo-plugin"]);
  const term = toolData(tool({ type: "plain_text", label: "npm test" }, { name: "terminal" }));
  assert.deepEqual([term.verb, term.target, term.shell], ["Ran", "npm test", true]);
  assert.equal(toolData(tool({ type: "plain_text", label: "Switching mode" }, { name: "switch_mode" })).verb, "Switch mode");
  const grep = toolData(tool({ type: "search", query: "foo", toolName: "grep", content: "a.ts:1: foo" }));
  assert.deepEqual(grep.detail, { kind: "text", text: "a.ts:1: foo" });
  for (const d of [ask, speak, skill, term, grep]) assert.ok(toolSchema.safeParse(d).success);
});

test("steps: Claude's task tools are passed over, todo-list calls and agent messages end a run", async () => {
  const { isTodo, stepRuns, stepKey } = await import("../client/steps.ts");
  const entries = [
    tool({ type: "unknown", input: null, output: null }, { callId: "t1", name: "TaskUpdate" }),
    tool({ type: "shell", command: "ls" }, { callId: "a" }),
    tool({ type: "unknown", input: null, output: null }, { callId: "t2", name: "TaskCreate" }),
    tool({ type: "read", filePath: "x.ts" }, { callId: "b" }),
    tool({ type: "unknown", input: null, output: null }, { callId: "w", name: "TodoWrite" }),
    tool({ type: "shell", command: "pwd" }, { callId: "c" }),
    tool({ type: "plain_text", text: "hi" }, { callId: "m", name: "agent_message" }),
    tool({ type: "plain_text", text: "tick" }, { callId: "h", name: "heartbeat" }),
    tool({ type: "shell", command: "date" }, { callId: "d" }),
    tool({ type: "plain_text", text: "checks passed" }, { callId: "cr", name: "change_request_update" }),
    tool({ type: "shell", command: "whoami" }, { callId: "e" }),
  ].map((item, i) => ({ item, at: i }));
  // Agent messages, heartbeats and PR watch updates start a turn in Paseo, so they end a run and never join one.
  assert.deepEqual(stepRuns(entries, () => false).map((r) => r.steps.map(stepKey)), [["t:a", "t:b"], ["t:c"], ["t:d"], ["t:e"]]);
  // Hidden todo lists (the call or the daemon's own todo item) are passed over, so the steps around them stay one run.
  const withTodo = [...entries.slice(0, 4), { item: { type: "todo", items: [] }, at: 4 }, ...entries.slice(5)];
  for (const list of [entries, withTodo]) assert.deepEqual(stepRuns(list, isTodo).map((r) => r.steps.map(stepKey)), [["t:a", "t:b", "t:c"], ["t:d"], ["t:e"]]);
});

test("steps: a provider subagent's pane id isn't followed (no daemon agent behind it)", async () => {
  const { followAgent } = await import("../client/steps.ts");
  const paseo = { agents: { ref: () => assert.fail("a provider: id has no timeline to fetch") } };
  followAgent(paseo, "provider:parent:child")();
});

// A followed agent whose host doesn't have it (the app loads one plugin copy per host, each seeing every host's tabs).
async function followWith({ refetch, ready = Promise.resolve() }) {
  const { followAgent } = await import("../client/steps.ts");
  const warned = [];
  const warn = console.warn;
  console.warn = (...args) => warned.push(args);
  let handler;
  let fetches = 0;
  let closes = 0;
  const subscription = Object.assign(() => closes++, { ready });
  const paseo = { agents: { ref: () => ({ timeline: { refetch: async () => (fetches++, refetch()), subscribe: (h) => ((handler = h), subscription) } }) } };
  try {
    const stop = followAgent(paseo, "other-host-agent");
    await new Promise((r) => setTimeout(r, 0));
    return { stop, warned, fetches: () => fetches, closes: () => closes, replace: async () => (handler({ event: { type: "replacement" } }), await new Promise((r) => setTimeout(r, 0))), restore: () => (console.warn = warn) };
  } catch (error) {
    console.warn = warn;
    throw error;
  }
}

test("steps: an agent the daemon doesn't know (another host's tab) is dropped quietly and not fetched again", async () => {
  const f = await followWith({ refetch: () => Promise.reject(new Error("Agent not found: other-host-agent")) });
  try {
    assert.equal(f.fetches(), 1);
    assert.deepEqual(f.warned, [], "no warning for another host's agent");
    assert.equal(f.closes(), 1, "the subscription is closed");
    await f.replace();
    assert.equal(f.fetches(), 1, "a later replacement event doesn't fetch again");
    f.stop();
    assert.equal(f.closes(), 1, "stopping after the drop doesn't unsubscribe twice");
  } finally {
    f.restore();
  }
});

test("steps: a subscription that fails with 'Agent not found' is dropped quietly too, and a plain string error counts", async () => {
  const f = await followWith({ refetch: () => assert.fail("never fetched"), ready: Promise.reject("rpc: Agent not found: x") });
  try {
    assert.deepEqual(f.warned, []);
    assert.equal(f.fetches(), 0);
    assert.equal(f.closes(), 1);
  } finally {
    f.restore();
  }
});

test("steps: other timeline failures still warn and keep following", async () => {
  const f = await followWith({ refetch: () => Promise.reject(new Error("socket closed")) });
  try {
    assert.equal(f.warned.length, 1);
    assert.match(String(f.warned[0][1]), /socket closed/);
    assert.equal(f.closes(), 0, "still subscribed, so a replacement can reload");
    await f.replace();
    assert.equal(f.fetches(), 2);
    f.stop();
    assert.equal(f.closes(), 1);
  } finally {
    f.restore();
  }
});

test("steps: a step transformed before its timeline catches up leads its run in place, with no re-transform", async () => {
  const { followAgent, onStaleSteps, onUnplacedStep, placeStep } = await import("../client/steps.ts");
  let handler;
  let resolveReady;
  const subscription = Object.assign(() => {}, { ready: new Promise((r) => (resolveReady = r)) });
  const paseo = {
    agents: {
      ref: () => ({
        timeline: {
          refetch: async () => ({ entries: [{ item: { type: "user_message", text: "go" }, timestamp: new Date(0).toISOString() }], endCursor: { seq: 0 } }),
          subscribe: (h) => ((handler = h), subscription),
        },
      }),
    },
  };
  let stale = 0;
  let unplaced = 0;
  onStaleSteps(() => stale++);
  onUnplacedStep(() => unplaced++);
  const stop = followAgent(paseo, "agent");
  resolveReady();
  await new Promise((r) => setTimeout(r, 0));
  const send = (item, seq) => handler({ seq, timestamp: new Date().toISOString(), event: { type: "timeline", item } });
  const a = tool({ type: "shell", command: "ls" }, { callId: "a", status: "running" });
  const b = tool({ type: "shell", command: "pwd" }, { callId: "b", status: "running" });
  // Paseo renders the first call before the plugin's own event arrives: it leads a run of one.
  assert.deepEqual(placeStep(a, "streaming"), { key: "t:a", as: "head" });
  assert.equal(unplaced, 1);
  send(a, 1);
  send(b, 2);
  // The second joins it; the first row grows into the merged row without Paseo transforming again.
  assert.deepEqual(placeStep(b, "streaming"), { key: "t:b", as: "none" });
  assert.equal(stale, 0);
  // A call that comes before its event while the run is growing waits for the event instead of flashing as a row of its own.
  const c = tool({ type: "shell", command: "id" }, { callId: "c", status: "running" });
  assert.equal(placeStep(c, "streaming").as, "none");
  send(c, 3);
  assert.equal(stale, 0);
  // After a reply nothing is growing, so the next run's first call leads at once.
  send({ type: "assistant_message", text: "done" }, 4);
  const d = tool({ type: "shell", command: "whoami" }, { callId: "d", status: "running" });
  assert.equal(placeStep(d, "streaming").as, "head");
  send(d, 5);
  assert.equal(stale, 0);
  // A call kept out that turns out to start a run is stale, so the re-transform shows it.
  const e = tool({ type: "shell", command: "date" }, { callId: "e", status: "running" });
  assert.equal(placeStep(e, "streaming").as, "none");
  send({ type: "assistant_message", text: "next" }, 6);
  send(e, 7);
  assert.equal(stale, 1);
  stop();
});

test("steps: a thought streaming into a growing run waits for its event instead of flashing as its own row", async () => {
  const { followAgent, onStaleSteps, placeStep } = await import("../client/steps.ts");
  let handler;
  const subscription = Object.assign(() => {}, { ready: Promise.resolve() });
  const paseo = { agents: { ref: () => ({ timeline: {
    refetch: async () => ({ entries: [{ item: { type: "user_message", text: "go" }, timestamp: new Date(0).toISOString() }], endCursor: { seq: 0 } }),
    subscribe: (h) => ((handler = h), subscription),
  } }) } };
  let stale = 0;
  onStaleSteps(() => stale++);
  const stop = followAgent(paseo, "thought-agent");
  await new Promise((r) => setTimeout(r, 0));
  const send = (item, seq) => handler({ seq, timestamp: new Date().toISOString(), event: { type: "timeline", item } });
  send(tool({ type: "shell", command: "ls" }, { callId: "th-a" }), 1);
  // Paseo streams the next thought before the plugin's event has it (or with fewer opening words): it stays out rather than showing alone.
  assert.equal(placeStep({ type: "reasoning", text: "Next I" }, "streaming").as, "none");
  const thought = { type: "reasoning", text: "Next I will check the file." };
  send(thought, 2);
  assert.equal(placeStep(thought, "complete").as, "none");
  assert.equal(stale, 0);
  // A finished thought the timeline never matches still shows, rather than staying hidden.
  assert.equal(placeStep({ type: "reasoning", text: "Words the daemon never sent" }, "complete").as, "head");
  stop();
  onStaleSteps(() => {});
});

test("steps: a turn's first thought growing past its opening words doesn't re-transform the timeline", async () => {
  const { followAgent, onStaleSteps, placeStep } = await import("../client/steps.ts");
  let handler;
  const subscription = Object.assign(() => {}, { ready: Promise.resolve() });
  const paseo = { agents: { ref: () => ({ timeline: {
    refetch: async () => ({ entries: [{ item: { type: "user_message", text: "go" }, timestamp: new Date(0).toISOString() }], endCursor: { seq: 0 } }),
    subscribe: (h) => ((handler = h), subscription),
  } }) } };
  let stale = 0;
  onStaleSteps(() => stale++);
  const stop = followAgent(paseo, "first-thought-agent");
  await new Promise((r) => setTimeout(r, 0));
  const send = (item, seq) => handler({ seq, timestamp: new Date().toISOString(), event: { type: "timeline", item } });
  // Seen live (Claude, Paseo 0.17): the first chunk is "I'", so the key changes with every chunk until it reaches 80 characters.
  send({ type: "reasoning", text: "I'" }, 1);
  assert.equal(placeStep({ type: "reasoning", text: "I'" }, "streaming").as, "head");
  send({ type: "reasoning", text: "m counting multiples" }, 2);
  assert.equal(placeStep({ type: "reasoning", text: "I'm counting multiples" }, "streaming").as, "head");
  assert.equal(stale, 0);
  stop();
  onStaleSteps(() => {});
});

test("css guard: positional selectors get a :where() precheck on their subject, others are left alone", async () => {
  const { guardPositional } = await import("../client/css-guard.ts");
  assert.equal(guardPositional('[data-x] > div'), '[data-x] > div');
  assert.equal(guardPositional('[data-x] > div > div:first-child'), '[data-x] > div > div:where([data-x] > div > div):first-child');
  // A compound of only positional pseudo-classes keeps its place as *: dropped, it merged two steps or left ">  >" (an invalid :where()).
  assert.equal(guardPositional('[data-x] > :last-child *'), '[data-x] > :last-child *:where([data-x] > * *)');
  assert.equal(guardPositional('[data-x] > div > :last-child > :not(:last-child)'), '[data-x] > div > :last-child > :where([data-x] > div > * > *):not(:last-child)');
  assert.equal(guardPositional('[data-x] div:nth-child(2)::before'), '[data-x] div:where([data-x] div):nth-child(2)::before');
  assert.equal(guardPositional('[data-x] > :first-child'), '[data-x] > :where([data-x] > *):first-child');
  assert.equal(guardPositional('[data-x] :last-child'), '[data-x] :where([data-x] *):last-child');
  assert.equal(guardPositional('[a="b c"] > p:not(:last-child)'), '[a="b c"] > p:where([a="b c"] > p):not(:last-child)');
});

test("todo updates: what changed, folded into the run around them, never leading it", async () => {
  const { followAgent, placeStep, runOf, stepKey, stepRuns, stepSummary, taskChanges, changesOfTodo } = await import("../client/steps.ts");
  const todo = (...s) => ({ type: "todo", items: s.map((status, i) => ({ text: `t${i}`, completed: status === "completed", status })) });
  const t0 = todo("in_progress", "pending");
  const t1 = todo("completed", "in_progress");
  assert.deepEqual(taskChanges([], t0.items), [{ type: "created", count: 2 }]);
  assert.deepEqual(taskChanges(t0.items, t1.items), [{ type: "completed", text: "t0" }, { type: "started", text: "t1" }]);
  assert.deepEqual(taskChanges(t1.items, [...t1.items, { text: "t2", completed: false }]), [{ type: "added", text: "t2" }]);

  const a = tool({ type: "shell", command: "ls" }, { callId: "a" });
  const b = tool({ type: "shell", command: "pwd" }, { callId: "b" });
  const reply = { type: "assistant_message", text: "ok" };
  const at = (items) => items.map((item, i) => ({ item, at: i }));
  // A todo update joins the run; one with no steps around it isn't a run.
  assert.deepEqual(stepRuns(at([t0, a, t1, b, reply, t1, reply]), () => false).map((r) => r.steps.map(stepKey)), [[stepKey(t0), "t:a", stepKey(t1), "t:b"]]);
  assert.equal(stepSummary([a, t1, b], () => [{ type: "completed", text: "t0" }]), "Ran 2 commands and completed 1 task");
  // The same list sent again isn't another step.
  assert.deepEqual(stepRuns(at([a, t1, t1, b]), () => false).map((r) => r.steps.map(stepKey)), [["t:a", stepKey(t1), "t:b"]]);

  // Placed: the run's first tool call heads the merged row, the todo updates around it are left out; a lone update stays on its own.
  const lone = todo("completed", "completed");
  const entries = at([{ type: "user_message", text: "go" }, t0, a, t1, b, reply, lone, reply]).map((e) => ({ item: e.item, timestamp: new Date(e.at).toISOString() }));
  let ready;
  const subscription = Object.assign(() => {}, { ready: new Promise((r) => (ready = r)) });
  const paseo = { agents: { ref: () => ({ timeline: { refetch: async () => ({ entries, endCursor: { seq: 0 } }), subscribe: () => subscription } }) } };
  const stop = followAgent(paseo, "todo-agent");
  ready();
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(placeStep(t0, "complete").as, "none");
  assert.equal(placeStep(a, "complete").as, "head");
  assert.equal(placeStep(t1, "complete").as, "none");
  assert.equal(placeStep(lone, "complete").as, "head");
  assert.deepEqual(runOf("t:a").steps.map((s) => stepKey(s.item)), [stepKey(t0), "t:a", stepKey(t1), "t:b"]);
  assert.deepEqual(changesOfTodo(stepKey(t1)), [{ type: "completed", text: "t0" }, { type: "started", text: "t1" }]);
  assert.equal(stepSummary(runOf("t:a").steps.map((s) => s.item)), "Ran 2 commands and completed 1 task");
  stop();
});

test("css: menu surfaces are never an ancestor by testID or role (every button in the page walked its ancestors)", async () => {
  const { readFileSync } = await import("node:fs");
  for (const file of ["restyle-css", "model-picker"]) {
    const source = readFileSync(new URL(`../client/web/${file}.ts`, import.meta.url), "utf8");
    // `${SURFACE} {` styles the surface itself; anything else after the space is a descendant.
    assert.doesNotMatch(source, /\$\{SURFACE\} (?!\{)/, `${file}: use IN_SURFACE (tagged by tagParts) as the ancestor`);
  }
});

test("css: the window restyle applies only while <html> has data-cp-rt-window (windowStyle flat or floating)", async () => {
  const { readFileSync } = await import("node:fs");
  const ts = (await import("typescript")).default;
  const { splitTop } = await import("../client/css-guard.ts");
  const { prefsSchema } = await import("../shared/timeline.ts");
  assert.equal(prefsSchema.parse({ windowStyle: "glass" }).windowStyle, "flat");
  const source = ts.transpileModule(readFileSync(new URL("../client/web/window.ts", import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports = {};
  new Function("exports", "require", source)(exports, () => ({ within: () => [] }));
  const css = exports.WINDOW_CSS.replace(/\/\*[\s\S]*?\*\//g, "");
  // Rule preludes: the text before each "{" since the last brace; an at-rule's prelude (@media) holds rules, the rest declarations.
  const selectors = [];
  let start = 0;
  for (let i = 0; i < css.length; i++) {
    if (css[i] === "{") selectors.push(css.slice(start, i).trim());
    if (css[i] === "{" || css[i] === "}") start = i + 1;
  }
  selectors.splice(0, selectors.length, ...selectors.filter((s) => s && !s.startsWith("@")));
  assert.ok(selectors.length > 40);
  for (const list of selectors) for (const selector of splitTop(list, (ch) => ch === ",")) assert.match(selector.trim(), /^:root\[data-cp-rt-window(="(flat|floating)")?\]/, selector);
  // Floating moves the desktop titlebar slot of the Explorer toggle by the panel's inset plus border; flat leaves it alone.
  assert.match(css, /:root\[data-cp-rt-window="floating"\] \[data-cp-win="titlebar"\] \{ margin-top: 9px; margin-right: 9px; \}/);
  assert.doesNotMatch(css, /data-cp-rt-window="flat"\] \[data-cp-win="titlebar"\]/);
});

test("Command Center toggles save through the settings RPCs, one at a time, each on the revision it just read", async () => {
  const { bindPrefsSaving, savePrefs, currentPrefs } = await import("../client/prefs.ts");
  const calls = [];
  let revision = 0;
  const unbind = bindPrefsSaving(async (contract, input) => {
    const kind = contract.name.split(".").pop();
    calls.push(kind === "read" ? "read" : `write@${input.revision}`);
    if (kind === "read") return { status: "ready", revision: `r${revision}`, values: {} };
    await new Promise((r) => setTimeout(r, 5));
    return { status: "saved", revision: `r${++revision}`, values: input.values };
  });
  savePrefs({ ...currentPrefs(), density: "compact" });
  await savePrefs({ ...currentPrefs(), density: "normal" });
  assert.deepEqual(calls, ["read", "write@r0", "read", "write@r1"]);
  assert.equal(currentPrefs().density, "normal");
  unbind();
});

test("steps: an html_render page stands alone, but a call the tool rejected is a step (else Collapse turns folds the page too)", async () => {
  const { stepKey } = await import("../client/steps.ts");
  const html = (callId, status, isError) => tool({ type: "unknown", input: { title: "T", html: "<p>x</p>" }, output: isError === undefined ? null : { isError } }, { callId, status, name: "mcp__chat_polish__html_render" });
  assert.equal(stepKey(html("page", "completed", false)), undefined);
  assert.equal(stepKey(html("live", "running")), undefined);
  assert.equal(stepKey(html("rejected", "completed", true)), "t:rejected");
  assert.equal(stepKey(html("failed", "failed")), "t:failed");
});

test("your messages' fill: Paseo's derived surface3 unless the theme sets bubble, which is sent as surface3", async () => {
  const { bubbleColor, deriveBubble, themeSchema, toContribution } = await import("../shared/theme.ts");
  // Values Paseo 0.20.3-0.21.2 renders (#90's Eva measurement; Paseo Light's own surface3 is #e4e4e7, derived lands a hair off).
  assert.equal(deriveBubble("#1d1f24", "#a8b1bf", "dark"), "#44484f");
  assert.equal(deriveBubble("#ffffff", "#1a1a1e", "light"), "#e4e4e4");
  const saved = themeSchema.parse({});
  assert.equal(saved.bubble, "");
  assert.equal(toContribution(saved).colors.surface3, undefined);
  assert.equal(bubbleColor(saved), deriveBubble(saved.colors.background, saved.colors.foreground, saved.appearance));
  const set = { ...saved, bubble: "#383f4c" };
  assert.equal(toContribution(set).colors.surface3, "#383f4c");
  assert.equal(bubbleColor(set), "#383f4c");
  assert.throws(() => themeSchema.parse({ bubble: "red" }));
});
