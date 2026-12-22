import type { PluginTimelineData } from "@getpaseo/plugin";
import type { PluginClientContext, PluginComposer, PluginSidebarItemProps, PluginSurfaceProps } from "@getpaseo/plugin/client";
import { copyText, useToast, type ToastApi } from "@getpaseo/plugin/client/ui";
import { SidebarRow } from "@getpaseo/plugin/client/ui";
import { expandProviderSnapshot } from "@getpaseo/protocol/provider-snapshot-codec";
import { useEffect } from "react";
import { Dimensions, Platform, View } from "react-native";
import { Dashboard } from "./client/dashboard";
import { clearImageCache } from "./client/images";
import { sidebarIcon } from "./client/mark";
import { agentEventData, hideableKind, imageData, turnMarkdown, imagesSchema, noticeData, noticeSchema, planSchema, hiddenSchema, replySchema, stepsSchema, thoughtSchema, todoData, todoSchema, toolData, toolSchema } from "./client/model";
import { claimPages, followAgent, isTodo, isTurnTrigger, onShownAgent, onStaleSteps, onUnplacedStep, pagesBefore, placeStep, resetClaims, resetMade, setReplyFolding, setStepSkip, stepKey, type Phase } from "./client/steps";
import { renderDiagram } from "./shared/diagram";
import { currentLanguage, followLocale, t } from "./client/i18n";
import { isPhone, polishesChat, rememberedPhoneChat, rememberPhoneChat } from "./client/phone";
import { bindPrefsSaving, currentPrefs, savePrefs, setPrefs, subscribePrefs } from "./client/prefs";
import { bindThemeRegistry, currentTheme, registerTheme, subscribeTheme } from "./client/theme-registry";
import { addIconSet, bindPromptKeys, centerControlText, clampUserMessages, renderUserMarkdown, iconTwins, jumpToPrompt, openAgentIds, paintSidebar, subagentPaneShown, tagWindow, redrawDiagrams, setCompactHandler, readHostAppearance, restyleNative, selectionCopyMenu, setLanguage, followThemeColors, stackImages, fileChips, setLetterSpacing, setRailProviders, setRichText, stylePluginViews, nativeIconSet, watchDom, composerMentions, composerNear } from "./client/web";
import { getTheme, THEME_CATALOG_ID, themeSchema } from "./shared/theme";
import { getIconSet, getPrefs, type Prefs } from "./shared/timeline";
import { HtmlItem, ImagesItem, NoticeItem, StackViewerHost, PlanItem, RecapItem, ReplyItem, StepsItem, ThoughtItem, TodoItem, ToolItem } from "./client/views";
import { htmlData, htmlSchema } from "./client/html";
import { recapSchema } from "./shared/recap";
import { AGENT_SOURCE, MODEL_SOURCE, searchAgents, searchModels } from "./shared/composer";
import { bindStash, ComposerBridge, StashControl, toggleStash } from "./client/stash";

const KIND = "chat-polish";

// Toasts come from a hook: every composer hosts an invisible item that lends its toast to Command Center callbacks.
const toasts: ToastApi[] = [];
function ToastLender() {
  const hostToast = useToast();
  useEffect(() => {
    toasts.push(hostToast);
    return () => void toasts.splice(toasts.indexOf(hostToast), 1);
  }, [hostToast]);
  return null;
}
const toast = () => toasts.at(-1);

/**
 * The dashboard inside Settings. Settings has its own sidebar, so the dashboard switches pages with its compact control rather than a
 * second sidebar beside it. Settings scrolls its pane, so the dashboard takes its content's height and scrolls with it; a fixed 760px
 * cut its last cards off and scrolled a second time inside the pane.
 */
function SettingsDashboard(props: PluginSurfaceProps) {
  return <Dashboard {...props} layout={{ ...props.layout, compact: true }} params={{}} />;
}

function DashboardItem({ currentScreen, openScreen }: PluginSidebarItemProps) {
  return (
    <>
      <SidebarRow icon={sidebarIcon} active={currentScreen?.screenId === "dashboard"} onPress={() => openScreen({ screenId: "dashboard" })} />
      {/* Mounted with this row (not while the sidebar is hidden), so it can show the viewer for image stacks in replies Paseo draws itself. */}
      <StackViewerHost />
    </>
  );
}

export default function contribute(client: PluginClientContext) {
  const unbindPrefsSaving = bindPrefsSaving((contract, input) => client.rpc(contract, input));
  // Rows, Command Center titles and injected strings follow Paseo's own language; React surfaces re-render through useT().
  const unfollowLocale = followLocale(client.i18n, () => {
    setLanguage(currentLanguage());
    retransform();
    addCommands();
    addToggles();
    addSources();
  });
  const unbindTheme = bindThemeRegistry(client);
  // Register the default right away, then swap in the theme saved from the dashboard.
  registerTheme(themeSchema.parse({}));
  client
    .rpc(getTheme, {})
    .then(registerTheme)
    .catch((error: unknown) => console.warn("[chat-polish] Saved theme unavailable, using the default", error));
  const unpaintSidebar = paintSidebar(() => {
    const theme = currentTheme();
    const active = readHostAppearance().pluginThemeId === THEME_CATALOG_ID;
    return active && theme ? { sidebar: theme.sidebar } : undefined;
  }, subscribeTheme);

  const unfollowColors = followThemeColors();
  const unrestyle = restyleNative(() => currentPrefs().nativeStyle === "design", { render: (source) => client.rpc(renderDiagram, { source }), on: () => currentPrefs().diagrams === "pele" });
  const unstylePluginViews = stylePluginViews();
  const uncenter = centerControlText();
  const unmarkdown = renderUserMarkdown(() => ({ code: currentPrefs().userMarkdown === "on", refs: currentPrefs().fileRefs === "on" }));
  const unfiles = fileChips();
  const unclamp = clampUserMessages(() => currentPrefs().userMessages === "clamp");
  const unselect = selectionCopyMenu(
    () => currentPrefs().selectionCopy === "on",
    async (text, reply) => {
      // The composer of the reply's own pane.
      const composer = composerNear<PluginComposer>(reply);
      if (!composer) return;
      const block = text.trim().split("\n").map((line) => (line.trim() ? `> ${line}` : ">")).join("\n");
      const prompt = composer.prompt.trim() ? composer.prompt.replace(/\n*$/, "\n\n") : "";
      const next = `${prompt}${block}\n\n`;
      composer.setPrompt(next);
      await composer.focus({ selection: { start: next.length, end: next.length } }).catch(() => undefined);
    },
  );
  // Other agents and models, from the composer's attach menu or (web) an @ popup beside Paseo's own @ file list.
  let removeSources: Array<() => void> = [];
  const addSources = () => {
    removeSources.forEach((remove) => void remove());
    removeSources = currentPrefs().mentions === "off" ? [] : [
      client.addAttachmentSource({ id: AGENT_SOURCE, title: t("composer.agentsTitle"), icon: "MessagesSquare", pickerTitle: t("composer.agentsPicker"), searchPlaceholder: t("composer.agentsSearch"), search: searchAgents }),
      client.addAttachmentSource({ id: MODEL_SOURCE, title: t("composer.modelsTitle"), icon: "Cpu", pickerTitle: t("composer.modelsPicker"), searchPlaceholder: t("composer.modelsSearch"), search: searchModels }),
    ];
  };
  addSources();
  const unbindStash = bindStash((contract, input) => client.rpc(contract, input));
  const unmentions = composerMentions<PluginComposer>({
    on: (feature) => currentPrefs()[feature] === "on",
    search: async (query) => {
      const [agents, models] = await Promise.all([client.rpc(searchAgents, { query }), client.rpc(searchModels, { query })]);
      return { agents: agents.items, models: models.items };
    },
    pick: ({ composer, sourceId, item, start, end }) => {
      // The typed @query becomes the name, so the prompt still reads naturally; the attachment carries the reference.
      const label = `@${item.title} `;
      composer.setPrompt(composer.prompt.slice(0, start) + label + composer.prompt.slice(end));
      composer.addAttachment({ sourceId, item });
      void composer.focus({ selection: { start: start + label.length, end: start + label.length } }).catch(() => undefined);
    },
    stash: (composer, node) => {
      toggleStash(composer, node).then(
        (done) => done === "saved" && toast()?.show?.(t("stash.saved")),
        (error: unknown) => console.warn("[chat-polish] Prompt stash failed", error),
      );
    },
  });
  const unstack = stackImages();
  const unicons = nativeIconSet(() => currentPrefs().iconSet);

  // The composer's model selector rail draws the providers Paseo's own rail offers, from this list.
  const loadProviders = () =>
    client.paseo.providers
      .snapshot()
      .then(({ entries, compactSnapshot }) =>
        setRailProviders(
          // After Paseo switches or remakes its connection, its client hands plugins the compact form with empty entries.
          (compactSnapshot ? expandProviderSnapshot(compactSnapshot) : entries)
            .filter((e) => e.enabled !== false)
            .map((e) => ({
              id: e.provider,
              label: e.label ?? e.provider,
              status: e.status,
              iconSvg: e.iconSvg,
              // Paseo's picker leaves out models that can't be selected; so does the rail's count.
              models: (e.models ?? []).filter((m) => m.isSelectable !== false).map((m) => ({
                label: m.label,
                thinking: (m.thinkingOptions ?? []).map((t) => ({ label: t.label, description: t.description, isDefault: t.id === m.defaultThinkingOptionId })),
              })),
            })),
        ),
      )
      .catch((error: unknown) => console.warn("[chat-polish] Provider list unavailable for the model selector", error));
  void loadProviders();
  const unsubscribeProviders = client.paseo.providers.subscribe(() => void loadProviders());

  // Round-trip through JSON so optional fields left undefined never reach the host as non-JSON.
  const one = (kind: string, data: object) => ({
    items: [{ type: "plugin" as const, kind: `${KIND}-${kind}`, version: 1, data: JSON.parse(JSON.stringify(data)) as PluginTimelineData }],
  });

  // Merged steps: the run's first step becomes one row, the rest leave the list; unknown steps render as before.
  // With Paseo's Collapse turns the replies before a turn's last join the run too, which leaves Paseo nothing to fold into its summary.
  // A provider subagent's pane can't be merged (no timeline to read), so while one shows every row stays as it would with merging off.
  // Read on DOM settle, not per transformed item.
  let subagentPane = false;
  // With Chat on phones off, a phone keeps Paseo's rows: no transformers, no followed timelines (read when they'd be added).
  // Until the saved prefs arrive, a browser goes by the choice it last saw.
  let earlyPhoneChat = rememberedPhoneChat();
  const chatOn = () => polishesChat({ phoneChat: earlyPhoneChat ?? currentPrefs().phoneChat }, isPhone(Platform.OS, Dimensions.get("window").width));
  const mergeOn = () => currentPrefs().merge === "on" && chatOn();
  const merging = () => mergeOn() && !subagentPane;
  const foldReplies = () => setReplyFolding(merging() && readHostAppearance().chatDisplay === "collapseTurns");
  const detailed = () => readHostAppearance().chatDisplay === "full";
  const stepRow = (item: Parameters<typeof placeStep>[0], phase: Phase) => {
    if (!merging()) return undefined;
    const placed = placeStep(item, phase);
    if (!placed) return undefined;
    if (placed.as === "head") return one("steps", { head: placed.key });
    // Collapse turns: Paseo 0.20 folds a turn and counts its summary from the steps plugin rows stand for, so a merged-away step keeps an
    // empty row (a reply doesn't: it isn't counted, and Paseo would take it for the turn's last reply).
    return readHostAppearance().chatDisplay === "collapseTurns" && item.type !== "assistant_message" ? one("hidden", {}) : { items: [] };
  };

  // A todo update on its own row. Paseo splits one update that completes a task and starts the next into two rows with the same list;
  // they are transformed one after the other in the same pass, so the second is left out. A later identical update (Paseo rewrites the row
  // in place) comes in another pass and still shows.
  let lastTodo: string | undefined;
  const ownTodo = (item: Parameters<typeof todoData>[0]) => {
    const key = stepKey(item);
    if (key === lastTodo) return { items: [] };
    if (lastTodo === undefined) queueMicrotask(() => (lastTodo = undefined));
    lastTodo = key;
    return one("todo", todoData(item));
  };

  // Transformers read prefs when they run; re-register when hiding or images change so Paseo re-transforms.
  const addTransformers = () => {
    if (!chatOn()) return () => {};
    const removers = [
      client.addTimelineTransformer({
        id: `${KIND}-tool`,
        query: { itemType: "tool_call" },
        transform: ({ item, phase }) => {
          // Paseo turns an agent's message into a prompt and folds a turn only under a native host, so those stay Paseo's.
          if (isTurnTrigger(item)) {
            const event = readHostAppearance().chatDisplay === "collapseTurns" && !merging() ? undefined : agentEventData(item, currentLanguage());
            return event ? one("tool", event) : undefined;
          }
          const page = htmlData(item);
          if (page) return one("html", { ...page, callId: item.callId });
          const kind = hideableKind(item);
          if (kind && currentPrefs().hidden.includes(kind)) return { items: [] };
          // Like Paseo: the approval card shows a pending plan, so the call itself stays out of the chat until resolved.
          if (item.name === "ExitPlanMode" || (item.name === "plan_approval" && item.status === "running")) return { items: [] };
          // Pending interactive tools (omp `ask`) render their decision form in Paseo's native tool row — leave them native until resolved, or the form is lost ("Waiting for output…" forever).
          if (item.name === "ask" && item.status === "running") return undefined;
          if (item.detail.type === "plan") return one("plan", { text: item.detail.text, phase });
          const merged = stepRow(item, phase);
          if (merged) return merged;
          // Collapsed chat display: leave calls native so Paseo can group them ("Ran 4 commands"); a plugin row would split the group.
          return detailed() ? one("tool", toolData(item, currentLanguage())) : undefined;
        },
      }),
      client.addTimelineTransformer({
        id: `${KIND}-reasoning`,
        query: { itemType: "reasoning" },
        // Paseo 0.14 groups reasoning with the calls around it too, unless Always expand reasoning is on.
        transform: ({ item, phase }) => stepRow(item, phase) ?? (detailed() || readHostAppearance().autoExpandReasoning ? one("thought", { text: item.text, phase }) : undefined),
      }),
      client.addTimelineTransformer({
        id: `${KIND}-images`,
        query: { itemType: "assistant_message" },
        transform: ({ item, phase }) => {
          const merged = stepRow(item, phase);
          if (merged) return merged;
          // Collapse turns folds a page's own row with the turn: the reply after it shows it (steps.ts pagesBefore).
          const pages = phase === "complete" && readHostAppearance().chatDisplay === "collapseTurns" ? pagesBefore(item) : [];
          if (pages.length) {
            claimPages(pages.map((p) => p.callId));
            return { items: [...pages.flatMap((p) => one("html", { ...htmlData(p)!, callId: p.callId, attached: true }).items), ...one("reply", { text: item.text }).items] };
          }
          const data = currentPrefs().images === "native" ? undefined : imageData(item.text, currentLanguage());
          return data ? one("images", data) : undefined;
        },
      }),
      // Todo updates fold into the merged row around them (what changed comes from the followed timeline); otherwise each is one row.
      client.addTimelineTransformer({
        id: `${KIND}-todo`,
        query: { itemType: "todo" },
        transform: ({ item, phase }) => {
          if (currentPrefs().hidden.includes("todo") || (merging() && placeStep(item, phase)?.as === "none")) return { items: [] };
          return ownTodo(item);
        },
      }),
      client.addTimelineTransformer({ id: `${KIND}-error`, query: { itemType: "error" }, transform: ({ item }) => one("notice", noticeData(item, currentLanguage())) }),
      // Collapse turns keeps only Paseo's own compaction marker outside a folded turn (Paseo 0.20); as a plugin row it would fold with the turn.
      client.addTimelineTransformer({ id: `${KIND}-compaction`, query: { itemType: "compaction" }, transform: ({ item }) => (readHostAppearance().chatDisplay === "collapseTurns" ? undefined : one("notice", noticeData(item, currentLanguage()))) }),
    ];
    return () => removers.forEach((r) => void r());
  };
  foldReplies();
  let removeTransformers = addTransformers();
  const inputs = () => [chatOn(), currentPrefs().images, currentPrefs().hidden.join(), merging(), readHostAppearance().chatDisplay, readHostAppearance().autoExpandReasoning, currentLanguage()].join("|");
  let transformedWith = inputs();
  const retransform = (force = false) => {
    if (!force && inputs() === transformedWith) return;
    transformedWith = inputs();
    foldReplies();
    removeTransformers();
    resetMade();
    resetClaims();
    removeTransformers = addTransformers();
  };
  // A step transformed before its run was known renders wrong until Paseo transforms again; batch those.
  let staleTimer: ReturnType<typeof setTimeout> | undefined;
  onStaleSteps(() => {
    staleTimer ??= setTimeout(() => {
      staleTimer = undefined;
      retransform(true);
    }, 50);
  });
  const skipHidden = () => setStepSkip((item) => (isTodo(item) ? currentPrefs().hidden.includes("todo") : item.type === "tool_call" && currentPrefs().hidden.includes(hideableKind(item)!)));
  skipHidden();
  // Follows the timelines of agents with an open tab, plus the last few whose merged rows rendered (native can't read tabs); none when merging is off.
  const followed = new Map<string, () => void>();
  const shown: string[] = [];
  const follow = () => {
    const open = new Set(mergeOn() ? [...openAgentIds(), ...shown] : []);
    for (const [id, stop] of followed) if (!open.has(id)) (stop(), followed.delete(id));
    for (const id of open) if (!followed.has(id)) followed.set(id, followAgent(client.paseo, id));
  };
  onShownAgent((id) => {
    if (shown[0] === id) return;
    shown.splice(0, shown.length, id, ...shown.filter((a) => a !== id).slice(0, 2));
    follow();
  });
  // A step from a tab opened since the last DOM settle: start following now, after Paseo's render, rather than up to 250ms later.
  let followQueued = false;
  onUnplacedStep(() => {
    if (followQueued) return;
    followQueued = true;
    queueMicrotask(() => {
      followQueued = false;
      follow();
    });
  });
  // Prefs Paseo's own rows follow too reach the restyle as <html> attributes.
  // A window style switch re-tags the window chrome (tagWindow skips it while the style is "paseo").
  const markRoot = (p: Prefs) => (setRichText({ ...p.richText, images: p.images, stacks: p.nativeStyle === "design" ? p.imageStacks : "off", stackopen: p.imageStackOpen, steps: p.steps, density: p.density === "normal" ? "a" : p.density, window: p.windowStyle === "paseo" ? "a" : p.windowStyle, "icon-steps": p.rowIcons.steps === "hide" ? "hide" : "a", "icon-tool": p.rowIcons.tool === "hide" ? "hide" : "a", loader: p.loader === "dots" ? "a" : p.loader, "loader-size": p.loaderSize === "s" ? "a" : p.loaderSize, icons: p.iconSet === "lucide" ? "a" : p.iconSet, filelinks: p.fileLinks === "on" ? "a" : "off" }), setLetterSpacing(p.uiTracking, p.codeTracking), setLanguage(currentLanguage()), tagWindow([]));
  markRoot(currentPrefs());
  // The chosen icon set comes from the daemon once, the first time it's picked.
  const requestedIcons = new Set<string>();
  const loadIcons = () => {
    const set = currentPrefs().iconSet;
    if (set === "lucide" || iconTwins(set) || requestedIcons.has(set)) return;
    requestedIcons.add(set);
    client
      .rpc(getIconSet, { set })
      .then((twins) => addIconSet(set, twins))
      .catch((error: unknown) => {
        requestedIcons.delete(set);
        console.warn(`[chat-polish] Icon set ${set} unavailable, keeping Lucide`, error);
      });
  };
  loadIcons();
  let diagrams = currentPrefs().diagrams;
  let mentions = currentPrefs().mentions;
  const unsubscribePrefs = subscribePrefs(() => {
    if (mentions !== currentPrefs().mentions) {
      mentions = currentPrefs().mentions;
      addSources();
    }
    earlyPhoneChat = undefined;
    rememberPhoneChat(currentPrefs().phoneChat);
    markRoot(currentPrefs());
    loadIcons();
    if (diagrams !== currentPrefs().diagrams) {
      diagrams = currentPrefs().diagrams;
      redrawDiagrams();
    }
    skipHidden();
    retransform();
    follow();
  });
  // Paseo doesn't tell plugins when Chat display changes; its settings screen re-renders, so check on DOM changes.
  // A web window crossing the phone width.
  const resized = Dimensions.addEventListener("change", () => {
    retransform();
    follow();
  });
  const unwatchHost = watchDom(
    {
      settled: () => {
        subagentPane = subagentPaneShown();
        retransform();
        follow();
      },
    },
    () => {},
  );
  client
    .rpc(getPrefs, {})
    .then(setPrefs)
    .catch((error: unknown) => console.warn("[chat-polish] Saved timeline prefs unavailable, using defaults", error));

  client.addTimelineRenderer({ kind: `${KIND}-tool`, version: 1, schema: toolSchema, Component: ToolItem });
  client.addTimelineRenderer({ kind: `${KIND}-plan`, version: 1, schema: planSchema, Component: PlanItem });
  client.addTimelineRenderer({ kind: `${KIND}-thought`, version: 1, schema: thoughtSchema, Component: ThoughtItem });
  client.addTimelineRenderer({ kind: `${KIND}-todo`, version: 1, schema: todoSchema, Component: TodoItem });
  client.addTimelineRenderer({ kind: `${KIND}-notice`, version: 1, schema: noticeSchema, Component: NoticeItem });
  client.addTimelineRenderer({ kind: `${KIND}-images`, version: 1, schema: imagesSchema, Component: ImagesItem });
  client.addTimelineRenderer({ kind: `${KIND}-steps`, version: 1, schema: stepsSchema, Component: StepsItem });
  client.addTimelineRenderer({ kind: `${KIND}-hidden`, version: 1, schema: hiddenSchema, Component: () => <View testID="cp-hidden-step" /> });
  client.addTimelineRenderer({ kind: `${KIND}-reply`, version: 1, schema: replySchema, Component: ReplyItem });
  client.addTimelineRenderer({ kind: `${KIND}-recap`, version: 1, schema: recapSchema, Component: RecapItem });
  client.addTimelineRenderer({ kind: `${KIND}-html`, version: 1, schema: htmlSchema, Component: HtmlItem });

  const unbindPromptKeys = bindPromptKeys();
  // Command Center titles follow Paseo's language, so they are registered again when it changes.
  let removeCommands: Array<() => void> = [];
  const addCommands = () => {
    removeCommands.forEach((r) => void r());
    removeCommands = [
      ...([["previous-prompt", t("command.previousPrompt"), -1], ["next-prompt", t("command.nextPrompt"), 1]] as const).map(([id, title, direction]) =>
        client.addCommandCenterItem({ id, title, icon: direction < 0 ? "ArrowUpToLine" : "ArrowDownToLine", keywords: ["jump", "message", "chat polish"], context: "agent", onSelect: () => jumpToPrompt(direction) }),
      ),
      client.addCommandCenterItem({
        id: "copy-turn",
        title: t("command.copyTurn"),
        icon: "ClipboardCopy",
        keywords: ["markdown", "handoff", "pr", "chat polish"],
        context: "agent",
        async onSelect({ paseo, agent }) {
          try {
            const page = await paseo.agents.ref(agent.id).timeline.refetch({ direction: "tail", limit: 500, projection: "projected" });
            const markdown = turnMarkdown(page.entries.map((e) => e.item), agent.cwd, currentLanguage());
            if (!markdown) return void toast()?.show(t("toast.noTurn"));
            await copyText(markdown);
            toast()?.show(t("toast.copiedTurn"), { variant: "success" });
          } catch (error) {
            console.warn("[chat-polish] Copy last turn failed", error);
            toast()?.error(t("toast.copyTurnFailed"));
          }
        },
      }),
      client.addCommandCenterItem({ id: "open", title: t("command.open"), icon: "Sparkles", context: "global", onSelect: ({ openScreen }) => openScreen({ screenId: "dashboard" }) }),
    ];
  };
  addCommands();
  const unsetCompact = setCompactHandler((agentId) => client.paseo.agents.ref(agentId).send("/compact"));
  // Toggle titles name what selecting them does, so they are re-added whenever prefs change.
  const toggles = (p: Prefs): Array<[string, string, string, Partial<Prefs>]> => {
    const hidesReads = p.hidden.includes("read") && p.hidden.includes("search");
    const anyIcon = Object.values(p.rowIcons).includes("show");
    return [
      ["phone", p.phoneChat === "on" ? t("command.toggle.phoneOn") : t("command.toggle.phoneOff"), "Smartphone", { phoneChat: p.phoneChat === "on" ? "off" : "on" }],
      ["merge", p.merge === "on" ? t("command.toggle.mergeOn") : t("command.toggle.mergeOff"), "Layers", { merge: p.merge === "on" ? "off" : "on" }],
      ["icons", anyIcon ? t("command.toggle.iconsOn") : t("command.toggle.iconsOff"), "Shapes", { rowIcons: anyIcon ? { steps: "hide", tool: "hide", thought: "hide" } : { steps: "show", tool: "show", thought: "show" } }],
      ["steps", p.steps !== "full" ? t("command.toggle.stepsOn") : t("command.toggle.stepsOff"), "Blend", { steps: p.steps !== "full" ? "full" : "faded" }],
      ["reads", hidesReads ? t("command.toggle.readsOn") : t("command.toggle.readsOff"), "EyeOff", { hidden: hidesReads ? p.hidden.filter((h) => h !== "read" && h !== "search") : [...new Set([...p.hidden, "read", "search"] as const)] }],
      ["user-code", p.userMarkdown === "on" ? t("command.toggle.userCodeOn") : t("command.toggle.userCodeOff"), "Code", { userMarkdown: p.userMarkdown === "on" ? "off" : "on" }],
      ["copy", p.selectionCopy === "on" ? t("command.toggle.copyOn") : t("command.toggle.copyOff"), "ClipboardCopy", { selectionCopy: p.selectionCopy === "on" ? "off" : "on" }],
      ["recap", p.recap === "on" ? t("command.toggle.recapOn") : t("command.toggle.recapOff"), "FileDiff", { recap: p.recap === "on" ? "off" : "on" }],
      ["html", p.html === "on" ? t("command.toggle.htmlOn") : t("command.toggle.htmlOff"), "AppWindow", { html: p.html === "on" ? "off" : "on" }],
      ["diagrams", p.diagrams === "pele" ? t("command.toggle.diagramsOn") : t("command.toggle.diagramsOff"), "Workflow", { diagrams: p.diagrams === "pele" ? "mermaid" : "pele" }],
      ["native", p.nativeStyle === "design" ? t("command.toggle.nativeOn") : t("command.toggle.nativeOff"), "Paintbrush", { nativeStyle: p.nativeStyle === "design" ? "paseo" : "design" }],
    ];
  };
  let removeToggles: Array<() => void> = [];
  const addToggles = () => {
    removeToggles.forEach((r) => void r());
    removeToggles = toggles(currentPrefs()).map(([id, title, icon, change]) =>
      client.addCommandCenterItem({ id: `toggle-${id}`, title: t("command.prefix", { action: title }), icon, keywords: ["chat polish", "toggle"], context: "global", onSelect: () => void savePrefs({ ...currentPrefs(), ...change }).then((ok) => ok || toast()?.error(t("toast.prefsSaveFailed"))) }),
    );
  };
  addToggles();
  const unsubscribeToggles = subscribePrefs(addToggles);

  client.addScreen({ id: "dashboard", title: "Chat Polish", Component: Dashboard });
  // The cog on Chat Polish in Settings → Plugins (Paseo 0.16) opens the same dashboard there.
  client.addSettingsScreen({ id: "dashboard", title: "Chat Polish", icon: sidebarIcon, Component: SettingsDashboard });
  client.addSidebarHeaderItem({ id: "dashboard", title: "Chat Polish", Component: DashboardItem });
  client.addComposerItem({ id: "toast", Component: ToastLender });
  client.addComposerItem({ id: "stash", Component: StashControl });
  client.addComposerItem({ id: "composer-bridge", Component: ComposerBridge });
  return () => {
    clearImageCache();
    unsetCompact();
    unsubscribeToggles();
    removeToggles.forEach((r) => void r());
    unfollowLocale();
    unbindPrefsSaving();
    removeCommands.forEach((r) => void r());
    unbindPromptKeys();
    unsubscribePrefs();
    unwatchHost();
    resized.remove();
    clearTimeout(staleTimer);
    followed.forEach((stop) => stop());
    removeTransformers();
    unpaintSidebar();
    uncenter();
    unclamp();
    unmarkdown();
    unfiles();
    unselect();
    unmentions();
    unbindStash();
    removeSources.forEach((remove) => void remove());
    unstack();
    unicons();
    unsubscribeProviders();
    unrestyle();
    unfollowColors();
    unstylePluginViews();
    unbindTheme();
  };
}
