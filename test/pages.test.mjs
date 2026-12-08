import assert from "node:assert/strict";
import { test } from "node:test";

const tool = (detail, extra = {}) => ({ type: "tool_call", callId: "1", name: "Bash", status: "completed", error: null, detail, ...extra });
const page = (callId, title) => tool({ type: "unknown", input: { title, html: `<p>${title}</p>` }, output: { output: "Shown" } }, { callId, name: "mcp__chat_polish__html_render" });
const reply = (text) => ({ type: "assistant_message", text });

test("pagesBefore: a reply takes its turn's pages back to the reply before it, not the previous turn's", async () => {
  const { followAgent, pagesBefore, setReplyFolding } = await import("../client/steps.ts");
  const entries = [
    { item: { type: "user_message", text: "first" }, turnId: "t1" },
    { item: page("old", "Old"), turnId: "t1" },
    { item: reply("First answer."), turnId: "t1" },
    { item: { type: "user_message", text: "second" }, turnId: "t2" },
    { item: page("p1", "One"), turnId: "t2" },
    { item: reply("Halfway."), turnId: "t2" },
    { item: tool({ type: "shell", command: "ls" }, { callId: "s" }), turnId: "t2" },
    { item: page("p2", "Two"), turnId: "t2" },
    { item: tool({ type: "shell", command: "pwd" }, { callId: "s2" }), turnId: "t2" },
    { item: reply("Done."), turnId: "t2" },
  ].map((e, i) => ({ ...e, timestamp: new Date(i * 1000).toISOString() }));
  let ready;
  const subscription = Object.assign(() => {}, { ready: new Promise((r) => (ready = r)) });
  const paseo = { agents: { ref: () => ({ timeline: { refetch: async () => ({ entries, endCursor: { seq: 0 } }), subscribe: () => subscription } }) } };
  const ids = (pages) => pages.map((p) => p.callId);
  const stop = followAgent(paseo, "pages-agent");
  ready();
  await new Promise((r) => setTimeout(r, 0));
  // Merge off: a reply stops the walk, so each reply shows the pages since the last one, within its turn.
  assert.deepEqual(ids(pagesBefore(reply("Done."))), ["p2"]);
  assert.deepEqual(ids(pagesBefore(reply("Halfway."))), ["p1"]);
  assert.deepEqual(ids(pagesBefore(reply("First answer."))), ["old"]);
  // Collapse turns with merging: "Halfway." folds into the run, so the turn's last reply shows both pages.
  setReplyFolding(true);
  assert.deepEqual(ids(pagesBefore(reply("Done."))), ["p1", "p2"]);
  setReplyFolding(false);
  // A reply no followed timeline has shows no pages.
  assert.deepEqual(pagesBefore(reply("Never seen.")), []);
  stop();
});
