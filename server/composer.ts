import type { PluginAttachmentItem, PluginAttachmentSearchPayload } from "@getpaseo/plugin";
import type { PluginHandlerContext } from "@getpaseo/plugin/server";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { mentionRank, STASH_LIMIT, stashItemSchema, type StashImage, type StashItem } from "../shared/composer.ts";
import { cacheDir } from "./icons.ts";

type Paseo = PluginHandlerContext["paseo"];
const LIMIT = 12;
const matches = (query: string, ...fields: Array<string | null | undefined>) => {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const hay = fields.filter(Boolean).join(" ").toLowerCase();
  const squashed = hay.replace(/\s+/g, "");
  return words.every((word) => hay.includes(word) || squashed.includes(word));
};
// Best match first; ties keep their order (agents: most recent first).
const best = <T extends { title: string }>(query: string, items: T[], limit: number) =>
  items
    .map((item, i) => [mentionRank(query, item.title), i, item] as const)
    .sort((a, b) => a[0] - b[0] || a[1] - b[1])
    .slice(0, limit)
    .map(([, , item]) => item);

// Each keystroke asks for agents and models at once, both needing the providers: one snapshot serves a few seconds of typing.
const PROVIDERS_TTL = 5_000;
let providers: { at: number; snapshot: ReturnType<Paseo["providers"]["snapshot"]> } | undefined;
const providerLabels = async (paseo: Paseo) => {
  if (!providers || Date.now() - providers.at > PROVIDERS_TTL) {
    const snapshot = paseo.providers.snapshot();
    providers = { at: Date.now(), snapshot };
    snapshot.catch(() => providers?.snapshot === snapshot && (providers = undefined));
  }
  const { entries } = await providers.snapshot;
  return { entries, label: (id: string) => entries.find((e) => e.provider === id)?.label ?? id };
};

/** Other agents on this host, newest first. The attachment is a reference: the agent reads the conversation itself when it needs it. */
export async function searchAgentItems({ query }: { query: string }, { paseo }: PluginHandlerContext): Promise<PluginAttachmentSearchPayload> {
  const [{ entries }, providers] = await Promise.all([paseo.agents.list({ sort: [{ key: "updated_at", direction: "desc" }] }), providerLabels(paseo)]);
  const found = entries.flatMap(({ agent }) => {
    const title = agent.title?.trim() || "Untitled agent";
    const provider = providers.label(agent.provider);
    return matches(query, title, provider, basename(agent.cwd), agent.id) ? [{ title, provider, agent }] : [];
  });
  // Items built only for the matches kept.
  const items = best(query, found, LIMIT).map(({ title, provider, agent }): PluginAttachmentItem => ({
      id: agent.id,
      identifier: `@${agent.id.slice(0, 8)}`,
      title,
      subtitle: [provider, basename(agent.cwd), agent.status].filter(Boolean).join(" · "),
      url: `paseo://agent/${agent.id}`,
      resourceType: "agent",
      text: [
        `The user is referring to another Paseo agent (a separate conversation on this host): "${title}".`,
        `Agent id: ${agent.id}. Provider: ${provider}${agent.model ? `, model ${agent.model}` : ""}. Folder: ${agent.cwd}. Status: ${agent.status}.`,
        `Its conversation isn't included here. Read it when you need it, with the Paseo MCP tools if you have them (get_agent_activity with this agent id); send_agent_prompt messages it.`,
      ].join("\n"),
  }));
  return { items };
}

/** Every selectable model of the enabled providers, named with its provider. Mentioning one doesn't switch this conversation's model. */
export async function searchModelItems({ query }: { query: string }, { paseo }: PluginHandlerContext): Promise<PluginAttachmentSearchPayload> {
  const { entries } = await providerLabels(paseo);
  const found = entries.flatMap((entry) => {
    if (entry.enabled === false) return [];
    const provider = entry.label ?? entry.provider;
    return (entry.models ?? []).flatMap((model) =>
      model.isSelectable === false || !matches(query, model.label, model.id, provider, entry.provider)
        ? []
        : // Model first, its provider in brackets: several providers can serve a model of the same name ("Sonnet 5 (Claude)", "Claude Sonnet 5 (Pi)").
          [{ title: `${model.label} (${provider})`, provider, entry, model }],
    );
  });
  const items = best(query, found, LIMIT * 2).map(({ title, provider, entry, model }): PluginAttachmentItem => ({
        id: `${entry.provider}/${model.id}`,
        identifier: `@${title}`,
        title,
        url: `paseo://model/${encodeURIComponent(entry.provider)}/${encodeURIComponent(model.id)}`,
        resourceType: "model",
        text: [
          `The user mentions a model: ${model.label} from the provider ${provider} (Paseo provider "${entry.provider}", model id "${model.id}").`,
          `Use it where the prompt asks for it, for example for a subagent (Paseo create_agent with that provider and model). It doesn't change the model of this conversation.`,
        ].join("\n"),
  }));
  return { items };
}

// The stash lives on the daemon, so every client of this host sees the same prompts.
const stashFile = () => join(cacheDir(), "stash.json");
async function readStash(): Promise<StashItem[]> {
  try {
    return stashItemSchema.array().parse(JSON.parse(await readFile(stashFile(), "utf8")));
  } catch {
    return [];
  }
}
async function writeStash(items: StashItem[]) {
  await mkdir(cacheDir(), { recursive: true });
  await writeFile(stashFile(), JSON.stringify(items));
  return { items };
}
// One write at a time: two quick stashes would otherwise read the same file and drop one.
let queue: Promise<unknown> = Promise.resolve();
const serial = <T>(work: () => Promise<T>) => {
  const next = queue.then(work, work);
  queue = next.catch(() => undefined);
  return next;
};

// Each stashed prompt's images, one file per image (named by its place), in a folder named by the prompt's id.
const imageDir = (id: string) => join(cacheDir(), "stash-images", basename(id));
const dropImages = (items: StashItem[]) => Promise.all(items.map((item) => rm(imageDir(item.id), { recursive: true, force: true })));

export const listStashItems = async () => ({ items: await readStash() });
export const pushStashItem = ({ text, attachments = [], images = [] }: { text: string; attachments?: StashItem["attachments"]; images?: StashImage[] }) =>
  serial(async () => {
    const id = randomUUID();
    if (images.length) {
      await mkdir(imageDir(id), { recursive: true });
      await Promise.all(images.map((image, i) => writeFile(join(imageDir(id), String(i)), Buffer.from(image.data, "base64"))));
    }
    const all = [{ id, text, at: Date.now(), attachments, images: images.map(({ name, type }) => ({ name, type })) }, ...(await readStash())];
    await dropImages(all.slice(STASH_LIMIT));
    return writeStash(all.slice(0, STASH_LIMIT));
  });
export const dropStashItem = ({ id }: { id: string }) =>
  serial(async () => {
    const items = await readStash();
    await dropImages(items.filter((item) => item.id === id));
    return writeStash(items.filter((item) => item.id !== id));
  });
export async function readStashImages({ id }: { id: string }): Promise<{ images: StashImage[] }> {
  const item = (await readStash()).find((entry) => entry.id === id);
  if (!item) return { images: [] };
  const images = await Promise.all(item.images.map(async (image, i) => ({ ...image, data: (await readFile(join(imageDir(id), String(i)))).toString("base64") })));
  return { images };
}
