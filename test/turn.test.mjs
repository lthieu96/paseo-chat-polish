import assert from "node:assert/strict";
import { test } from "node:test";

const timeline = (entries) => ({ refetch: async () => ({ entries }) });
const row = (seqStart, type, turnId) => ({ seqStart, turnId, item: { type } });

test("turn: a recap is late when the queued prompt of a newer turn landed before it", async () => {
  const { latestTurn, newerPromptBefore } = await import("../server/turn.ts");
  const ended = [row(1, "user_message", "t3"), row(2, "assistant_message", "t3")];
  assert.deepEqual((await latestTurn(timeline(ended), null)).turnId, "t3");
  // In time: the recap (seq 3) follows its own turn.
  assert.equal(await newerPromptBefore(timeline([...ended, row(3, "plugin")]), "t3", 3), false);
  // Late: the queued prompts (seq 3, 4) start turn t4 before the recap (seq 5).
  const queued = [row(3, "user_message", "t4"), row(4, "user_message", "t4"), row(5, "plugin")];
  assert.equal(await newerPromptBefore(timeline(queued), "t3", 5), true);
  // A prompt sent after the recap leaves it alone.
  assert.equal(await newerPromptBefore(timeline([row(4, "plugin"), row(5, "user_message", "t4")]), "t3", 4), false);
});
