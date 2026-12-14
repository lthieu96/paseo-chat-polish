# Chat Polish

A [Paseo](https://paseo.sh) plugin that redraws the agent chat as one quiet column, adds the One Dark Darker Mariana theme, and gives you a dashboard to tune it all with a live preview.

![The dashboard's Theme page](images/theme.png)

## What it does

- **Tool calls as single rows.** An icon, a verb that shows the state (Running, Ran), the command or file, and a short detail. Open a row for its diff, output or raw input and output. Failed calls keep their red status and follow the same row strength as other calls; hover or open a row to brighten it.
- **Diff wrapping.** Long diff lines scroll horizontally by default. Enable **Wrap diff lines** under **Tool calls** in the dashboard to wrap them to the available width.
- **Steps merged between replies.** The thoughts and tool calls before an answer fold into one row, such as "Edited 1 file and ran 1 command", which opens to each step.
- **Themes.** Pick one of Paseo's built-in themes or a Chat Polish one (Mariana, Ivory, Parchment, macOS, Iris, Delta, Dusk), or edit the colors with contrast checks. Your own messages' fill has its own color (**Your messages**), which Paseo also uses for chips and secondary buttons; leave it empty and Paseo derives it from the background and text. macOS is a soft light theme on white, in Apple's system greys and blue. Fonts and sizes are set from the same page, and so is letter spacing (interface text and code apart, from −5% to +10% of the font size), which Paseo's settings don't offer (desktop and web).
- **Window.** A flat or floating main area around the chat, with quieter sidebars, header, tabs and Explorer: lighter rules, smaller type, a denser changed-files tree with indent guides and status letters, and a calmer Source view in the file pane: one info line with the file's language, no gutter rule, the cursor's line as a band, scrollbars on hover. Project icons get macOS's rounded squircle corners. Paseo's own colors, status dots and icons stay. Switch it under **Restyle Paseo's items → Window: Paseo / Flat / Floating** (desktop and web).
- **Rich text styles.** Three or four looks each for quotes, tables, code blocks, inline code, headings, lists, callouts and rules.
- **Diagrams.** Mermaid diagrams drawn by [Pele](https://pele.run) in the theme's colors, or by Paseo's mermaid with the same chart colors. Switch on the Rich text page, which previews both. A diagram left showing its source (Paseo's safety check rejects labels like `<id>`, or a render got stuck) has a redraw button that has Pele draw it as Paseo's own diagram, with zoom and full screen.
- **HTML pages (experimental).** Ask an agent to chart, visualize, simulate or mock up something and it draws an interactive page right in the chat, in the theme's colors, with local images (screenshots, generated images) inlined. With the optional headless browser installed, each page is laid out at desktop and phone widths before it shows, and the agent fixes overlapping or cut-off text, script errors or overflow it finds; an agent can also preview a page (canvas drawings, dense SVG) and see a screenshot before publishing it. Hover a page to open it full screen, in your browser, or copy its HTML. Off by default: turn it on in the dashboard's **HTML pages** tab, and download the headless browser there too if you want pages checked; agents created from then on get the tools.
- **Image stacks.** Two or more images in a row in a reply show as one stack. Hovering it (or clicking, if you prefer) deals them into a row that scrolls sideways; click an image to open the viewer, with ← → through that stack, and the row stays open until you fold it. Off by default: turn it on under **Messages → Images**, which also adds an Extra large thumbnail size.
- **Code in your messages.** Fenced code blocks and `inline code` in your own prompts show as code, not raw backticks, so a pasted stack trace keeps its lines (desktop and web). Messages without code stay exactly as Paseo draws them. Turn it off with **Your messages → Format code**.
- **Composer extras.** Reference another agent or mention a model from the composer's attach menu, or type `@` on desktop and web: agents and models (named with their provider) join Paseo's file suggestions in one list, best match first: the agent gets a short reference (id, title, folder) and reads that conversation itself with Paseo's tools. Select text in a reply and press **Quote** to add it to that pane's composer. **Stash prompt** (or ⌘S / Ctrl+S) sets the draft aside; in an empty composer, **Stashed (n)** or ⌘S brings it back. Each extra has its own switch in the dashboard (Messages → Composer). Stashed prompts live on the daemon, with their agent and model references and, on desktop and web, their images; other attached files stay in the composer.
- **Files, named.** Drop files on the composer or paste an image (desktop and web) and Paseo attaches them as usual, while their names land at the caret: `check [#1 login.png], then [results.csv]`. Images are numbered because Paseo sends them in order, without their names; removing one takes its references out and renumbers the rest. Sent prompts draw these as small chips with the image's thumbnail or the file's icon, and file paths in replies (`server/auth/login.ts:42`) become links with the file type's icon, then the folder and the lines; a click still opens the file. File icons are [Pierre](https://www.npmjs.com/package/@pierre/trees)'s, the set t3code uses. Dashboard switches: Name attached files, and File paths as links (Messages → Replies).
- **Working indicator.** Paseo's dots, or a sparkle, spokes, dot ring, orb, matrix or snake loader.
- **Icon sets.** Paseo's Lucide icons, or Untitled UI or Hugeicons ones across the app (desktop and web). Icons without a twin stay Lucide.
- **English, Chinese and Korean.** The dashboard and every row, menu and message the plugin draws in the chat follow Paseo's own language (Settings → General → Language): Chinese for 简体中文, Korean for 한국어, English for every other language. The Chinese and Korean translations are community-maintained; strings without a translation show in English. Agent replies keep their own language.
- **Phones.** Turn off **Steps → Phones → Chat Polish rows** to leave the chat to Paseo on the iOS and Android apps and in windows under 720pt. Long chats open faster there; themes and fonts still apply.
- **Extras.** Turn recaps, ⌥⌘↑/↓ to jump between your prompts, and Command Center (⌘K) toggles.

![The Paseo window in Mariana, floating, with the Explorer open on Changes](images/window.png)

![The same chat in Ivory and Parchment, two of the light presets](images/light-themes.png)

![Merged steps, a diff and a shell run in the chat](images/chat.png)

![Image stacks: a closed stack, the row spread out, and the row kept open after viewing an image](images/image-stacks.png)

## Dashboard

Open **Chat Polish** in the sidebar, or from **Settings → Plugins → Chat Polish** (also when you hide its sidebar row). Every page has a live preview, and changes save as you pick.

| Messages | Rich text |
| --- | --- |
| ![Messages page with loader tiles](images/messages.png) | ![Rich text page with style tiles](images/rich-text.png) |

The Theme page previews code too. The Code tab draws the same rows the chat uses:

<img src="images/code-preview.png" alt="Code preview" width="520">

## Install

Requires Paseo 0.20.0 or later (on Paseo 0.19.x, install v0.20.3; on Paseo 0.18.2–0.18.x, v0.19.1; on Paseo 0.16–0.18.1, v0.16.4; on Paseo 0.12–0.15, v0.14.2; on Paseo 0.11, v0.2.5), with Node.js 20.9+ and npm available on the **daemon host**. For a remote host, install prerequisites there. Paseo prepares the locked dependencies and image thumbnail support automatically.

### From the Paseo app

1. Open **Settings → Plugins** on the host where you want to install Chat Polish.
2. Turn on **Enable plugins** if it is off.
3. Paste the GitHub repository URL into **Plugin source**:

   ```text
   https://github.com/lthieu96/paseo-chat-polish
   ```

4. Select **Install plugin** and wait for its status to become **running**.
5. Open **Chat Polish** in the sidebar, or on its page in **Settings → Plugins**.

To install the reviewed Paseo Registry revision instead, use `lthieu96/chat-polish` in **Plugin source**. A registry revision can be older than the latest GitHub release.

### From the command line

Install directly from GitHub:

```sh
paseo plugin add git:lthieu96/paseo-chat-polish
```

Or install a specific GitHub release:

```sh
paseo plugin add git:lthieu96/paseo-chat-polish --ref v0.15.0
```

For the reviewed Paseo Registry revision:

```sh
paseo plugin add lthieu96/chat-polish
```

Check the installation with `paseo plugin ls`. Open **Chat Polish** in Paseo's sidebar once it is running. For individual tool rows, set **Settings → Chat & panes → Chat display → Full**.

## Update

The dashboard sidebar shows **Update available** when a newer revision is available. Press **Update** to install it and restart the plugin. You can also update from **Settings → Plugins**, or from a terminal:

```sh
paseo plugin update paseo-chat-polish
```

Registry installs use the revision approved for the listing. Direct GitHub installs update from the repository's default branch.

## Release

Releases are published on GitHub and submitted to Paseo Registry using their GitHub tag. To prepare a release, update the version in `package.json` and `package-lock.json` in your PR:

```sh
# Example: bump 0.2.0 to 0.2.1 before merging
npm version patch --no-git-tag-version
```

Commit all source, manifest and lockfile changes. The PR checks must pass before merging into `main`; after the merge, the workflow typechecks and tests the plugin again, then creates a GitHub Release tagged `v<version>` with generated notes. Each version is released once.

To update the Paseo Registry listing, submit the new GitHub tag as a revision through the [plugin submission form](https://github.com/getpaseo/plugins/issues/new?template=submit-plugin.yml). Registry updates are reviewed before users receive the new revision. Keep `package-lock.json` committed: GitHub and registry installs use it to prepare production dependencies on the daemon.

## Limitations

- Restyling Paseo's own items, the font settings and the app theme picker work on desktop and web only. On the iOS and Android apps the dashboard hides those options; to use a Chat Polish theme there, pick it in Paseo's Settings → Appearance.
- On the mobile apps, merged steps show one by one for a moment when a chat opens, then fold into one row once its timeline loads.
- With Chat Polish rows off on phones, the iOS and Android apps learn the choice from the daemon a moment after launch; a chat opened before then is drawn by Chat Polish once, then handed back to Paseo. Browsers remember the choice and skip the rows from the start.
- Fonts, theme picks and the restyle write Paseo's own settings and DOM, which aren't a public API and may change.
- The window restyle finds Paseo's sidebars, header, tabs and Explorer through its DOM internals (test IDs, nesting and a few computed styles); a Paseo update can make parts of it stop applying until the plugin is updated. Pick **Paseo** under Window to turn it off.
- Previews of Paseo's built-in themes and font stacks are copied from Paseo 0.11.2 and can drift in later versions.
- Plain tool rows need Settings → Chat & panes → Chat display set to Full; the collapsed displays keep Paseo's grouped calls. With Collapse turns and merging on, a turn's steps and the replies before its last one fold into one merged row instead of Paseo's turn summary; with merging off, Paseo's summary stays.
- Icon sets swap Paseo's icons by their `lucide-*` class; icons Paseo adds later fall back to Lucide until they are mapped.
- Picking an icon set the first time needs internet (about a second); until it arrives, and offline, icons stay Lucide.
- Pele lays diagrams out its own way and labels them in Helvetica/Arial. Mermaid's user journey keeps its own actor colors.
- HTML pages show on desktop and web; the mobile apps name the page instead. Only agents created after the switch is on get the tools, and Open in browser needs the daemon on the same computer. The layout check runs in Chrome for Testing's headless shell, never in your own browser, and adds two to three seconds per page. Download it from the dashboard's **HTML pages** tab (about 100 MB, 210 MB unpacked, with its progress shown there) and remove it from the same place; without it pages show unchecked and agents can't preview them. An update that pins a new version downloads that one when the plugin starts. A preview that passes the checks shows its screenshot in the chat.

## Develop

```sh
npm install
npm run typecheck
npm test
paseo plugin install .              # once, from this directory
paseo plugin reload paseo-chat-polish
```

Designs live in `design/dashboard.pen` (open it with [pen.dev](https://pen.dev)).

## License

MIT. The icon sets aren't part of this repository or the install: the first time you pick one, the daemon downloads that set's official npm package, checks it against a pinned hash and keeps only the icons it maps (`server/icons.ts`).

- [Hugeicons](https://hugeicons.com) free icons (`@iconify-json/hugeicons`), MIT.
- [Untitled UI](https://www.untitledui.com/icons) icons (`@untitledui/icons`), under the [Untitled UI license](https://www.untitledui.com/license).

The file type icons are part of the plugin: Pierre's built-in file icons from `@pierre/trees` 1.0.0 (Copyright 2025 Pierre Computer Company, [Apache-2.0](client/pierre-icons.LICENSE)), colored with t3code's palette (MIT), in `client/web/pierre-icons.ts`.
