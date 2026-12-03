import type { AgentTimelineItem } from "@getpaseo/protocol/agent-types";

type Entry = { item: AgentTimelineItem; turnId?: string; seqStart: number };
type Timeline = { refetch(options: { direction: "tail"; limit: number; projection: "canonical"; wholeTurns: true }): Promise<{ entries: Entry[] }> };

const tail = (timeline: Timeline) => timeline.refetch({ direction: "tail", limit: 1, projection: "canonical", wholeTurns: true });

/**
 * The latest turn's id and items: one tail page with wholeTurns (Paseo 0.16+), which keeps the last turn whole, filtered to `turnId` (or
 * the newest entry's turn when it's null). No items when a newer turn started first. Plugin rows, like earlier recaps, carry no turnId.
 */
export async function latestTurn(timeline: Timeline, turnId: string | null): Promise<{ turnId?: string; items: AgentTimelineItem[] }> {
  const { entries } = await tail(timeline);
  const target = turnId ?? entries.findLast((e) => e.turnId)?.turnId;
  return { turnId: target, items: target ? entries.filter((e) => e.turnId === target).map((e) => e.item) : [] };
}

/** Whether a newer turn's prompt sits before the row at `seq`: Paseo 0.19 sends queued messages the moment a turn ends, so they can win. */
export async function newerPromptBefore(timeline: Timeline, turnId: string | undefined, seq: number): Promise<boolean> {
  const { entries } = await tail(timeline);
  return entries.some((e) => e.item.type === "user_message" && e.turnId !== turnId && e.seqStart < seq);
}
