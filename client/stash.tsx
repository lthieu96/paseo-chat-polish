// Prompt stash: set the composer's text aside and bring it back later (t3code's Cmd+S). Kept on the daemon, so every client of the host shares it.
import { useComposer, type PluginClientContext, type PluginComposer } from "@getpaseo/plugin/client";
import { Action, Combobox } from "@getpaseo/plugin/client/ui";
import { useEffect, useRef, useSyncExternalStore, type RefObject } from "react";
import { View } from "react-native";
import { dropStash, listStash, pushStash, stashImages, type StashItem } from "../shared/composer";
import { shiftImageRefs } from "../shared/user-markdown";
import { t, useT } from "./i18n";
import { usePrefs } from "./prefs";
import { addComposerImages, bridgeComposer, composerImageCount, markStashTrigger, readComposerImages, removeComposerImages, subscribeComposerImages } from "./web";

type Rpc = PluginClientContext["rpc"];
let rpc: Rpc | undefined;
let items: StashItem[] = [];
let loaded = false;
const listeners = new Set<() => void>();
const set = ({ items: next }: { items: StashItem[] }) => ((items = next), (loaded = true), listeners.forEach((l) => l()));
const subscribe = (l: () => void) => (listeners.add(l), () => void listeners.delete(l));

export function bindStash(call: Rpc) {
  rpc = call;
  return () => void (rpc = undefined);
}
const refresh = () => rpc?.(listStash, {}).then(set, (error: unknown) => console.warn("[chat-polish] Prompt stash unavailable", error));

/**
 * Stashes the prompt, this plugin's own attachments (agent and model references) and, on web, the images Paseo attached (`node`, an
 * element in the composer, finds them). Files Paseo attached stay in the composer: plugins can neither read nor re-add them.
 * With nothing to stash, restores the newest.
 */
export async function toggleStash(composer: PluginComposer, node?: unknown): Promise<"saved" | "restored" | undefined> {
  if (!rpc) return;
  const text = composer.prompt;
  const attachments = composer.attachments.map(({ sourceId, item }) => ({ sourceId, item }));
  const images = (await readComposerImages(node, text)) ?? [];
  if (text.trim() || attachments.length || images.length) {
    set(await rpc(pushStash, { text, attachments, images }));
    composer.setPrompt("");
    for (const { sourceId, item } of attachments) composer.removeAttachment({ sourceId, itemId: item.id });
    await removeComposerImages(images.length ? node : undefined);
    return "saved";
  }
  if (!items[0]) return;
  await restore(composer, items[0], node);
  return "restored";
}

async function restore(composer: PluginComposer, item: StashItem, node?: unknown) {
  if (!rpc) return;
  // Images first: if Paseo won't take them (a phone, a disconnected host), the stash stays as it is.
  const before = composerImageCount(node);
  const images = item.images.length ? (await rpc(stashImages, { id: item.id })).images : [];
  if (images.length !== item.images.length || !(await addComposerImages(node, images))) throw new Error("[chat-polish] Couldn't attach the stashed images; the prompt stays stashed");
  // Its images join after any already attached, so its references move on by that many.
  const text = shiftImageRefs(item.text, before);
  // Kept in front of anything typed since, so a restore never loses text.
  composer.setPrompt(composer.prompt.trim() ? `${text}\n\n${composer.prompt}` : text);
  for (const attachment of item.attachments) composer.addAttachment(attachment);
  set(await rpc(dropStash, { id: item.id }));
  await composer.focus({ selection: { start: text.length, end: text.length } }).catch(() => undefined);
}

const ago = (at: number) => {
  const minutes = Math.round((Date.now() - at) / 60_000);
  if (minutes < 1) return t("stash.now");
  if (minutes < 60) return t("stash.minutes", { n: minutes });
  const hours = Math.round(minutes / 60);
  return hours < 24 ? t("stash.hours", { n: hours }) : t("stash.days", { n: Math.round(hours / 24) });
};
const firstLine = (item: StashItem) => (item.text.trim().split("\n")[0] || [...item.attachments.map((a) => a.item.title), ...item.images.map((image) => image.name)].join(", ")).slice(0, 80);

/** "Stash prompt" while there's text; "Stashed (n)" with a searchable list when the composer is empty and something is stashed. */
export function StashControl() {
  const composer = useComposer();
  const tr = useT();
  const on = usePrefs().stash === "on";
  const list = useSyncExternalStore(subscribe, () => items);
  // In the composer, so the stash finds the images Paseo attached there.
  const marker = useRef<View>(null);
  // Paseo's images aren't in the composer handle; on web they're counted from the composer's DOM (0 elsewhere).
  const images = useSyncExternalStore(subscribeComposerImages, () => composerImageCount(marker.current));
  useEffect(() => void (loaded || refresh()), []);
  if (composer.context === "new-workspace" || !on) return null;
  if (composer.prompt.trim() || composer.attachments.length || images)
    return (
      <>
        <StashMarker key="save" node={marker} />
        <Action title={tr("stash.save")} icon="Archive" onPress={() => void toggleStash(composer, marker.current).catch((error: unknown) => console.warn("[chat-polish] Prompt stash failed", error))} />
      </>
    );
  // Still in the composer, so the images can be counted when some arrive.
  if (!list.length) return <StashMarker key="idle" node={marker} />;
  return (
    <>
      <StashMarker key="restore" node={marker} count={list.length} />
      <Combobox
        title={tr("stash.restore", { n: list.length })}
        icon="ArchiveRestore"
        value={null}
        search={async ({ query }) =>
          list
            .filter((item) => `${item.text} ${firstLine(item)}`.toLowerCase().includes(query.trim().toLowerCase()))
            .map((item) => ({ id: item.id, label: firstLine(item), description: ago(item.at) }))
        }
        onSelect={({ item }) => {
          const picked = list.find((entry) => entry.id === item.id);
          return picked ? restore(composer, picked, marker.current) : undefined;
        }}
      />
    </>
  );
}

/**
 * Paseo draws a plugin's Action round and its Combobox as a labelled pill; on web this marks the control after it so the CSS in
 * client/web draws it like the toolbar's icon buttons (Fast mode and the like), with the stashed count as a badge when given.
 * Phones show it as a row in the controls sheet.
 */
function StashMarker({ count, node }: { count?: number; node: RefObject<View | null> }) {
  // Keyed by the control it marks, so switching between Stash and Restore marks the new button.
  useEffect(() => markStashTrigger(node.current, count), [count, node]);
  return <View ref={node} style={{ display: "none" }} />;
}

/** Renders nothing visible; on web it tells the @ popup, Cmd+S and Quote which composer an input belongs to (drafts included). */
export function ComposerBridge() {
  const composer = useComposer();
  const ref = useRef<View>(null);
  useEffect(() => bridgeComposer(ref.current, composer), [composer]);
  return <View ref={ref} style={{ display: "none" }} />;
}
