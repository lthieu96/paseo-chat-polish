import { defineRpc, PluginAttachmentItemSchema, PluginAttachmentSearchPayloadSchema } from "@getpaseo/plugin";
import { z } from "zod";

/**
 * Composer extras: other agents and models to reference in a prompt (attachment sources, also behind the web composer's @ popup),
 * and a stash of prompts set aside for later.
 */
const search = z.object({ query: z.string() });
export const searchAgents = defineRpc({ name: "composer.agents", input: search, output: PluginAttachmentSearchPayloadSchema });
export const searchModels = defineRpc({ name: "composer.models", input: search, output: PluginAttachmentSearchPayloadSchema });
export const AGENT_SOURCE = "agents";
export const MODEL_SOURCE = "models";

// This plugin's own attachments (agent and model references) go with the prompt, and on web the images Paseo attached (read from
// their previews, pasted back on restore). The list names the images; their bytes are files on the daemon, fetched on restore.
const stashAttachment = z.object({ sourceId: z.string(), item: PluginAttachmentItemSchema });
const stashImage = z.object({ name: z.string(), type: z.string(), data: z.string() });
export type StashImage = z.output<typeof stashImage>;
const stashImageName = z.object({ name: z.string(), type: z.string() });
export const stashItemSchema = z.object({ id: z.string(), text: z.string(), at: z.number(), attachments: z.array(stashAttachment).default([]), images: z.array(stashImageName).default([]) });
export type StashItem = z.output<typeof stashItemSchema>;
const stashList = z.object({ items: z.array(stashItemSchema) });
const stashEntry = z
  .object({ text: z.string(), attachments: z.array(stashAttachment).default([]), images: z.array(stashImage).default([]) })
  .refine((entry) => entry.text.trim() || entry.attachments.length || entry.images.length, "Nothing to stash");
export const listStash = defineRpc({ name: "stash.list", input: z.object({}), output: stashList });
export const pushStash = defineRpc({ name: "stash.push", input: stashEntry, output: stashList });
export const dropStash = defineRpc({ name: "stash.drop", input: z.object({ id: z.string() }), output: stashList });
/** A stashed prompt's images, base64 (data), in order. */
export const stashImages = defineRpc({ name: "stash.images", input: z.object({ id: z.string() }), output: z.object({ images: z.array(stashImage) }) });
/** Newest first; t3code keeps 100 too. */
export const STASH_LIMIT = 100;

const squash = (s: string) => s.toLowerCase().replace(/\s+/g, "");
/**
 * How well a row's label matches the typed @query, lower is better: the whole label, its start, a word's start, anywhere, or only in
 * the row's other fields. Spaces are ignored, since the @ token can't hold one ("opus5.5" finds "Opus 5.5").
 */
export function mentionRank(query: string, label: string) {
  const q = squash(query);
  const l = squash(label);
  if (!q) return 0;
  if (l === q) return 0;
  if (l.startsWith(q)) return 1;
  // A word's start: right after a space, slash, dot, dash, underscore or bracket.
  const words = [...label.matchAll(/(?<=[\s/._\-·(])[^\s/._\-·(]/g)].map((m) => squash(label.slice(m.index)));
  if (words.some((word) => word.startsWith(q))) return 2;
  return l.includes(q) ? 3 : 4;
}
