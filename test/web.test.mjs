import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { execFile } from "node:child_process";
import { createServer } from "node:http";
import { promisify } from "node:util";
import { test } from "node:test";
import ts from "typescript";

const chrome = [process.env.CHROME_BIN, "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", ...(process.env.PATH ?? "").split(delimiter).flatMap((dir) => ["google-chrome", "chromium", "chromium-browser"].map((name) => join(dir, name)))].find((file) => file && existsSync(file));

test("DOM restyling, accordion transitions, and bottom following stay stable", { skip: chrome ? false : "Chrome not installed (set CHROME_BIN)" }, async () => {
  const temp = mkdtempSync(join(tmpdir(), "chat-polish-web-test-"));
  let server;
  try {
    const names = ["css-guard", "i18n", "provider-icons", "stack-viewer", "web", ...readdirSync(new URL("../client/web/", import.meta.url)).map((file) => `web/${file.replace(/\.ts$/, "")}`)];
    const sources = Object.fromEntries(names.map((name) => [name, ts.transpileModule(readFileSync(new URL(`../client/${name}.ts`, import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText]));
    // client/i18n has no locale source here, so the web modules word their strings in English. shared/i18n has no imports.
    sources["shared/user-markdown"] = ts.transpileModule(readFileSync(new URL("../shared/user-markdown.ts", import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
    sources["shared/i18n"] = ts.transpileModule(readFileSync(new URL("../shared/i18n.ts", import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
    // Paseo 0.20 keeps mermaid in a lazy chunk the main bundle names (its script tag is gone by then).
    const CHUNK = "html-2ccf022504f47c8fa8029b3c30d8d4fc.js";
    // Paseo's bundle exports its mermaid document as a minified string literal, with JS-only escapes like \xHH.
    const bundle = String.raw`Object.defineProperty(a,"mermaidRuntimeHtml",{get:function(){return o}});const o='<!doctype html>\n<p class="x" title=\'y\'>\x3c!-- __PASEO_MERMAID_RUNTIME_RECEIVE__ \\x41 \u0041 \u{1F600} \v \/ --\x3e</p>';
__d(function(g,r,i,a,m,e,d){"use strict";Object.defineProperty(e,'__esModule',{value:!0}),e.AttachmentLightbox=function(h){const u={a:{b:1}},x=[1,2];return null};var t=r(d[0])},4021,[1008,472]);`;
    const mermaidDoc = "<!doctype html>\n<p class=\"x\" title='y'><!-- __PASEO_MERMAID_RUNTIME_RECEIVE__ \\x41 A \u{1F600} \v / --></p>";
    const html = `<!doctype html><html><head><title>pending</title><script type="text/plain" src="/bundle.js"></script></head><body><img src="/hold" hidden>
      <div data-testid="settings-detail-pane"></div>
      <div data-testid="context-window-details" style="position:absolute;border:1px solid black;border-radius:12px;background:white"><div><span>Context</span><span>35% used</span></div><div data-testid="usage-report-test" style="height:180px">Usage</div></div>
      <div data-testid="assistant-message"><div class="enrm-text"><div class="enrm-admonition"><div id="marker">No</div><p>Text</p></div></div></div>
      <div><div data-testid="permission-request-deny" style="color:#888"><div><span>Deny</span></div></div><div data-testid="permission-request-action-always" style="color:#888"><div><span>Allow always</span></div></div><div data-testid="permission-request-action-once" style="color:#eee"><div><span>Allow once</span></div></div></div>
      <script>
        const checks = {}; const errors = [];
        window.onerror = (message) => errors.push(String(message));
        const wait = (ms = 50) => new Promise((resolve) => setTimeout(resolve, ms));
        const NativeObserver = MutationObserver; let batches = 0; let capped = false;
        window.MutationObserver = class extends NativeObserver {
          constructor(cb) { super((records) => { if (++batches > 30) { capped = true; this.disconnect(); } else cb(records); }); }
        };
        let released = 0;
        const remove = EventTarget.prototype.removeEventListener;
        EventTarget.prototype.removeEventListener = function(type, ...args) {
          if (type === 'click' && this.hasAttribute?.('data-chat-polish-clamp') && !this.isConnected) released++;
          return remove.call(this, type, ...args);
        };
        function prompts() {
          const list = document.createElement('section');
          for (let i = 0; i < 10; i++) {
            const message = document.createElement('div'); message.dataset.testid = 'user-message';
            message.innerHTML = '<div><div><div style="line-height:20px;font-size:14px;white-space:pre">' + Array(15).fill('long prompt').join('\\n') + '</div></div></div>';
            list.appendChild(message);
          }
          document.body.appendChild(list); return list;
        }
        const sources = ${JSON.stringify(sources)}; const modules = {};
        function load(name) {
          if (modules[name]) return modules[name];
          const exports = modules[name] = {};
          // "./dom" from "web/parts" is "web/dom"; "../css-guard" is "css-guard".
          const resolve = (id) => id.replace(/\\.ts$/, '').split('/').reduce((path, part) => part === '..' ? path.slice(0, -1) : part === '.' ? path : [...path, part], name.split('/').slice(0, -1)).join('/');
          new Function('exports', 'require', sources[name])(exports, (id) => id === 'react-native' ? { Platform: { OS: 'web' } } : id === '@getpaseo/plugin/client/ui' ? { copyText: (text) => window.copyText(text) } : id === 'react' ? { useSyncExternalStore() {} } : load(resolve(id)));
          return exports;
        }
        (async () => {
          localStorage.removeItem('chat-polish:context-card-heights');
          const first = prompts(); const web = load('web');
          const restyle = web.restyleNative(() => true); const clamp = web.clampUserMessages(() => true);
          window.__r = (id) => (id === 4021 ? { AttachmentLightbox: function Lightbox() {} } : {});
          checks.paseoLightboxFromBundle = (await web.loadPaseoLightbox())?.name === 'Lightbox';
          // A diagram frame's fiber chain up to Paseo's mermaid host, whose render model is its second hook.
          const fiber = (model, parent) => ({ memoizedState: model && { memoizedState: false, next: { memoizedState: model, next: null } }, return: parent });
          const frameOf = (model) => ({ ['__reactFiber$t']: fiber(null, fiber(null, fiber(model, null))) });
          const model = { revision: 3, source: 'flowchart LR\\n  A --> B\\n', colorScheme: 'dark', status: 'rendered' };
          const mermaid = load('web/mermaid');
          checks.paseoRequestFromHost = JSON.stringify(mermaid.paseoRequest(frameOf(model))) === JSON.stringify({ type: 'render', revision: 3, source: model.source, colorScheme: 'dark', interactive: false })
            && mermaid.paseoRequest(frameOf({ ...model, status: 'rejected' })) === undefined && mermaid.paseoRequest({}) === undefined;
          checks.mermaidDocFromBundle =(await web.loadMermaidDoc()) === new TextDecoder().decode(Uint8Array.from(atob("${Buffer.from(mermaidDoc).toString("base64")}"), (ch) => ch.charCodeAt(0)));
          await wait(); checks.observerSettles = !capped;
          // Paseo 0.14 wraps a prompt's rows and text in a message preview that clamps long prompts itself.
          const shapes = document.createElement('section');
          shapes.innerHTML = '<div data-testid="user-message" id="p14"><div><div><div style="max-height:240px;overflow:hidden"><div><div data-message-text="true" style="line-height:20px;font-size:14px;white-space:pre">' + Array(15).fill('long prompt').join('\\n') + '</div></div></div></div></div></div>'
            + '<div data-testid="user-message" id="a14"><div><div><div style="max-height:240px;overflow:hidden"><div><div id="a14row"><div><div><span>PR #12</span></div></div></div><div data-message-text="true">with a card</div></div></div></div></div></div>';
          document.body.appendChild(shapes); await wait();
          const bubbleOf = (id) => document.getElementById(id).firstElementChild.firstElementChild;
          checks.previewPromptLeftToPaseo = !bubbleOf('p14').hasAttribute('data-cp-attach') && !bubbleOf('p14').hasAttribute('data-chat-polish-clamp') && !document.querySelector('#p14 [data-cp-part]');
          const row14 = document.getElementById('a14row');
          checks.previewAttachmentsTagged = bubbleOf('a14').hasAttribute('data-cp-attach') && row14.dataset.cpPart === 'att-files' && row14.parentElement.hasAttribute('data-cp-attach-body') && !row14.nextElementSibling.hasAttribute('data-cp-part');
          shapes.remove(); await wait();
          // Code in the user's own messages: drawn in place of Paseo's string, redrawn after React resets it, put back when off.
          let mdOn = true; const unmd = web.renderUserMarkdown(() => ({ code: mdOn, refs: mdOn }));
          const mdBox = document.createElement('section');
          const fence = 'Trace:\\n\\n\\x60\\x60\\x60ts\\nconst a = 1;\\n\\x60\\x60\\x60\\n\\nsee \\x60foo\\x60';
          mdBox.innerHTML = '<div data-testid="user-message"><div><div><div><div><div data-message-text="true" id="mdA"></div></div></div></div></div></div><div data-testid="user-message"><div><div><div><div><div data-message-text="true" id="mdB">plain 3*4 text</div></div></div></div></div></div>';
          mdBox.querySelector('#mdA').textContent = fence;
          document.body.appendChild(mdBox); await wait();
          const mdA = document.getElementById('mdA');
          checks.userCodeDrawn = mdA.querySelector(':scope > pre')?.textContent === 'const a = 1;' && mdA.querySelector('pre').getAttribute('data-cp-md-lang') === 'ts' && mdA.querySelector('code[data-cp-md-inline]')?.textContent === 'foo'
            && getComputedStyle(mdA.querySelector('pre')).whiteSpace === 'pre-wrap' && mdA.querySelector('pre').hasAttribute('data-pmono') && mdA.querySelector('code').hasAttribute('data-pmono') && document.getElementById('mdB').childElementCount === 0;
          // Beside an attachment: the text is drawn as code, and the attachment layout and the text clamp still apply.
          const mdAtt = document.createElement('div');
          mdAtt.innerHTML = '<div data-testid="user-message" id="mdT"><div><div><div style="max-height:240px;overflow:hidden"><div><div id="mdTrow" style="height:160px"><div role="button"></div></div><div data-message-text="true" style="line-height:20px;font-size:14px;white-space:pre-wrap"></div></div><div></div></div><button>Show more</button></div></div></div>';
          mdAtt.querySelector('[data-message-text]').textContent = 'See:\\n\\x60\\x60\\x60\\n' + Array(14).fill('    at frame (a.ts:1:2)').join('\\n') + '\\n\\x60\\x60\\x60';
          mdBox.appendChild(mdAtt); await wait(400);
          checks.userCodeBesideAttachment = !!document.querySelector('#mdT [data-message-text] > pre') && bubbleOf('mdT').hasAttribute('data-cp-attach') && bubbleOf('mdT').getAttribute('data-chat-polish-clamp') === 'closed' && !!document.getElementById('mdTrow').dataset.cpPart;
          mdA.textContent = fence; await wait(400);
          checks.userCodeRedrawn = !!mdA.querySelector(':scope > pre');
          // React then rewrites the message as plain text with no code: it stays as written, and switching off doesn't put the old source back.
          mdA.textContent = 'edited, no code'; await wait(400);
          mdOn = false; mdBox.appendChild(document.createElement('div')); await wait(400);
          checks.userCodeNoStaleRestore = mdA.textContent === 'edited, no code' && !mdA.hasAttribute('data-cp-md');
          mdA.textContent = fence; mdOn = true; mdBox.appendChild(document.createElement('div')); await wait(400);
          mdOn = false; mdBox.appendChild(document.createElement('div')); await wait(400);
          checks.userCodeRestored = mdA.textContent === fence && mdA.childElementCount === 0 && !mdA.hasAttribute('data-cp-md');
          // Paseo 0.22.5 draws files, commands and skills in a sent prompt as pills, some only once the agent's commands are known: the message
          // goes back to the text node React holds, and stays Paseo's.
          mdOn = true; const mdP = mdBox.querySelector('#mdB'); mdP.textContent = 'run \x60x\x60 '; const mdOwn = mdP.firstChild; await wait(400);
          const mdDrawn = !!mdP.querySelector('code') && !mdOwn.isConnected;
          mdP.insertAdjacentHTML('beforeend', '<span data-token-source="/review">review</span>'); await wait(400);
          checks.userPillsLeftToPaseo = mdDrawn && mdP.firstChild === mdOwn && mdP.childNodes.length === 2 && !mdP.hasAttribute('data-cp-md');
          // The same late pill the way React puts it in: by the nodes it holds, which are out of the page while the message is drawn. It threw, and took the chat down.
          const mdSettled = !capped; batches = 0;
          const reactMessage = async (id, change) => {
            const el = document.createElement('div'); el.setAttribute('data-message-text', 'true'); el.id = id;
            const row = document.createElement('div'); row.setAttribute('data-testid', 'user-message'); row.appendChild(el);
            const held = document.createTextNode('run \x60x\x60 then /review it'); el.appendChild(held); mdBox.appendChild(row); await wait(400);
            const wasDrawn = !!el.querySelector('code') && !held.isConnected;
            const pill = document.createElement('span'); pill.setAttribute('data-token-source', '/review'); pill.textContent = 'review';
            let threw = false; try { change(el, held, pill); } catch { threw = true; }
            await wait(400);
            const settled = !capped; batches = 0;
            return { el, ok: wasDrawn && !threw && settled };
          };
          const asPill = (el) => el.textContent === 'run \x60x\x60 then review it' && el.querySelectorAll('[data-token-source]').length === 1 && !el.querySelector('[data-cp-md-part]') && !el.hasAttribute('data-cp-md');
          const text = (value) => document.createTextNode(value);
          const removed = await reactMessage('mdR', (el, held, pill) => { el.insertBefore(text('run \x60x\x60 then '), held); el.insertBefore(pill, held); el.insertBefore(text(' it'), held); el.removeChild(held); });
          checks.userLatePillInserted = removed.ok && asPill(removed.el);
          const replaced = await reactMessage('mdS', (el, held, pill) => { el.removeChild(held); el.appendChild(text('run \x60x\x60 then ')); el.appendChild(pill); el.appendChild(text(' it')); });
          checks.userLatePillReplaced = replaced.ok && asPill(replaced.el);
          const reset = await reactMessage('mdU', (el, held, pill) => { el.textContent = ''; el.appendChild(text('run \x60x\x60 then ')); el.appendChild(pill); el.appendChild(text(' it')); });
          checks.userLatePillAfterReset = reset.ok && asPill(reset.el);
          // A change without a pill is drawn again, with the new words, also when React only writes to the text node it holds.
          const wrote = await reactMessage('mdV', (el, held) => { held.nodeValue = 'now \x60y\x60'; mdBox.appendChild(document.createElement('div')); });
          checks.userCodeFollowsHeldText = wrote.ok && wrote.el.querySelector('code')?.textContent === 'y' && wrote.el.textContent === 'now y';
          const grown = await reactMessage('mdW', (el, held) => { el.appendChild(text(' and \x60z\x60')); });
          checks.userCodeRedrawnAfterAppend = grown.ok && grown.el.querySelectorAll('code').length === 2;
          unmd();
          checks.userMessagesHandedBack = grown.el.childNodes.length === 2 && !Object.keys(grown.el).length && wrote.el.textContent === 'now \x60y\x60';
          mdBox.remove(); await wait();
          // These checks mutate on purpose; they must not loop, and they don't count toward the settle budget checked later.
          checks.userCodeRestored &&= mdSettled && !capped; batches = 0; released = 0;
          // Beside an attachment Paseo's 240px cap counted the image too and cut the text bubble flat; the plugin clamps the text alone.
          const tall = document.createElement('section');
          tall.innerHTML = '<div data-testid="user-message" id="t14"><div><div><div id="t14clip" style="max-height:240px;overflow:hidden"><div><div style="height:160px"><div role="button"></div></div><div data-message-text="true" style="line-height:20px;font-size:14px;white-space:pre">' + Array(15).fill('long prompt').join('\\n') + '</div></div><div id="t14fade"></div></div><button>Show more</button></div></div></div>'
            + '<div data-testid="user-message" id="s14short"><div><div><div style="max-height:240px;overflow:hidden"><div><div style="height:160px"><div role="button"></div></div><div data-message-text="true" style="line-height:20px">short</div></div></div></div></div></div>';
          document.body.appendChild(tall); await wait();
          const tallText = document.querySelector('#t14 [data-message-text]');
          checks.attachmentPromptClampsText = getComputedStyle(document.getElementById('t14clip')).maxHeight === 'none' && getComputedStyle(document.getElementById('t14fade')).display === 'none'
            && getComputedStyle(document.querySelector('#t14 button')).display === 'none' && bubbleOf('t14').getAttribute('data-chat-polish-clamp') === 'closed'
            && tallText.getBoundingClientRect().height < 200 && !bubbleOf('s14short').hasAttribute('data-chat-polish-clamp');
          tall.remove(); await wait(); checks.attachmentPromptReleased = released === 1; released = 0;
          // A prompt another agent sent leads with a "Sent by" button; the bubble after it keeps the plugin's shape and attachment layout.
          const sent = document.createElement('section');
          sent.innerHTML = '<div data-testid="user-message" id="s14"><div><button><div dir="auto">Sent by planner</div></button><div><div><div><div data-message-text="true">hello</div></div></div></div></div></div>'
            + '<div data-testid="user-message" id="sa14"><div><button><div dir="auto">Sent by planner</div></button><div><div><div><div id="sa14row"><div><div><span>PR #12</span></div></div></div><div data-message-text="true">with a card</div></div></div></div></div></div>';
          document.body.appendChild(sent); await wait();
          const sentBubble = document.querySelector('#s14 > div > div');
          checks.senderPromptBubble = getComputedStyle(sentBubble).paddingLeft === '14px' && getComputedStyle(document.querySelector('#s14 > div > button')).paddingLeft !== '14px'
            && document.getElementById('sa14row').dataset.cpPart === 'att-files' && document.querySelector('#sa14 > div > div').hasAttribute('data-cp-attach');
          sent.remove(); await wait();
          // Berkeley Mono's metrics get pulled up to SF's offset with the same line box height; SF and SF Pro (centered higher) are left alone.
          const fix = load('web/control-font').centeredMetrics({ ascent: 1.048, descent: 0.246, capHeight: 0.68 });
          checks.controlFontMetrics = Math.abs(fix.ascent - 1.013) < 0.001 && Math.abs(fix.ascent + fix.descent - 1.294) < 1e-9 && load('web/control-font').centeredMetrics({ ascent: 0.967, descent: 0.211, capHeight: 0.705 }) === undefined
            && load('web/control-font').centeredMetrics({ ascent: 0.952, descent: 0.241, capHeight: 0.705 }) === undefined;
          // Paseo 0.14's chat display setting, with the tool call display it replaced as the fallback.
          // The clock starts at the real time: the restyle already read (and cached) these settings when it started.
          const realNow = Date.now; let clock = realNow(); Date.now = () => (clock += 5000);
          const display = (settings) => (localStorage.setItem('@paseo:app-settings', JSON.stringify(settings)), load('web/host').readHostAppearance().chatDisplay);
          checks.chatDisplaySetting = display({ chatDisplay: 'collapseTurns' }) === 'collapseTurns' && display({ chatDisplay: 'full', toolCallDetailLevel: 'overview' }) === 'full'
            && display({ toolCallDetailLevel: 'overview' }) === 'collapseToolCalls' && display({ compactToolCalls: true }) === 'collapseToolCalls' && display({}) === 'full';
          Date.now = realNow; localStorage.removeItem('@paseo:app-settings');
          // Extra permission actions follow Paseo's variant, which it shows only by label color.
          const action = (id) => document.querySelector('[data-testid="permission-request-action-' + id + '"]').dataset.cpPart;
          checks.permissionActionVariants = action('always') === 'secondary' && action('once') === 'primary';
          // Collapse turns (Paseo 0.14+): an open summary turns its chevron 90°; its rows sit in IndentRails in their own history rows.
          const turn = document.createElement('section');
          turn.innerHTML = '<div data-history-row-id="t1"><div><div data-testid="turn-summary" id="ts"><div><button><div><div style="transform: rotate(90deg);"><svg><path d="m9 18 6-6-6-6"></path></svg></div></div><div>Ran 2 commands</div></button></div></div><div id="tail"></div></div></div>'
            + '<div data-history-row-id="t2"><div><div id="rail"><div data-testid="tool-call-badge"><div><button></button></div></div></div></div></div>'
            + '<div data-history-row-id="t3"><div><div id="railView"><div style="display: contents;"></div></div></div></div>'
            + '<div data-history-row-id="paseo-chat-polish/x"><div><div style="display: contents;" id="view"><div></div></div></div></div>'
            + '<div data-history-row-id="t4"><div><div id="wrap"><div data-cp-part="footer"></div></div></div></div>';
          document.body.appendChild(turn); await wait();
          const summary = document.getElementById('ts');
          const openedTagged = summary.hasAttribute('data-cp-open') && getComputedStyle(summary.firstElementChild).opacity === '1';
          summary.querySelector('[style]').style.transform = 'rotate(0deg)'; await wait();
          checks.turnSummaryOpen = openedTagged && !summary.hasAttribute('data-cp-open');
          // From Paseo 0.22.5 the open chevron is one that points down.
          const right = summary.querySelector('svg').innerHTML; summary.querySelector('svg').innerHTML = '<path d="m6 9 6 6 6-6"></path>';
          summary.querySelector('svg').replaceWith(summary.querySelector('svg').cloneNode(true)); await wait();
          checks.turnSummaryOpenDown = summary.hasAttribute('data-cp-open');
          summary.querySelector('svg').innerHTML = right; summary.querySelector('svg').replaceWith(summary.querySelector('svg').cloneNode(true)); await wait();
          checks.turnSummaryOpenDown &&= !summary.hasAttribute('data-cp-open');
          // Paseo 0.22.5's gap for a plugin row in place of a step is brought back to 16px, but not on a rail, beside a footer or on the last row.
          const stepRows = document.createElement('section');
          const step = (inside, after = '') => '<div data-history-row-id="[&quot;paseo-chat-polish&quot;,&quot;x&quot;]"><div style="margin-bottom: 4px">' + inside + '</div>' + after + '</div>';
          const own = '<div style="display: contents;"><div>step</div></div>';
          stepRows.innerHTML = step(own) + step('<div>' + own + '</div>') + step(own, '<div data-testid="turn-footer"></div>') + step(own);
          document.body.appendChild(stepRows); await wait();
          checks.stepGaps = [...stepRows.children].map((row) => getComputedStyle(row.firstElementChild).marginBottom).join() === '16px,4px,4px,4px';
          stepRows.remove(); await wait();
          // Paseo 0.22.5's rich text input sits one box deeper than the textarea did.
          const rich = document.createElement('div'); rich.dataset.testid = 'message-input-root';
          rich.innerHTML = '<div><div><div><div style="display: contents;"><div><div data-prompt-editor style="min-height: 46px"></div></div></div><div>hint</div></div></div><div><button></button></div></div>';
          document.body.appendChild(rich); await wait();
          const richBox = rich.firstElementChild, richRow = richBox.firstElementChild.firstElementChild;
          checks.richTagged = richBox.dataset.cpPart === 'composer' && richRow.dataset.cpPart === 'input-row' && getComputedStyle(richRow.lastElementChild).display === 'none'
            && getComputedStyle(rich.querySelector('[data-prompt-editor]')).minHeight === '21px';
          rich.remove(); await wait();
          checks.turnRails = document.getElementById('tail').dataset.cpIndent === 'tail' && ['rail', 'railView'].every((id) => document.getElementById(id).dataset.cpIndent === '')
            && document.getElementById('railView').hasAttribute('data-cp-indent-end') && !document.getElementById('rail').hasAttribute('data-cp-indent-end') && !turn.querySelector('#view[data-cp-indent], #wrap[data-cp-indent], #ts[data-cp-indent]');
          // Rows that mounted with the list don't animate; rows of a summary opened in place do, and so does a body opened in a row on screen.
          const remounted = !turn.querySelector('[data-cp-enter]');
          summary.querySelector('[style]').style.transform = 'rotate(90deg)'; await wait();
          const opened = document.createElement('div'); opened.setAttribute('data-history-row-id', 't5');
          opened.innerHTML = '<div><div id="railNew"><div data-testid="tool-call-badge"><div><button></button></div></div></div></div>';
          turn.insertBefore(opened, turn.children[1]); await wait();
          const badge = opened.querySelector('[data-testid="tool-call-badge"]');
          badge.insertAdjacentHTML('beforeend', '<div><div style="max-height: 400px;"><div><div id="sec"><div dir="auto">Details</div><div><div><div dir="auto">Limit</div><div dir="auto">3</div></div></div></div></div></div></div>'); await wait();
          checks.turnEnter = remounted && document.getElementById('railNew').hasAttribute('data-cp-enter') && badge.lastElementChild.hasAttribute('data-cp-enter') && document.getElementById('sec').dataset.cpPart === 'tool-section';
          // Opened again with a plugin view on the rail and a view that lists steps, all mounted in the summary's own batch: by their first frame the
          // same elements rise in as when the rule read the wrapper's inline style, and none shows before it does.
          const chevron = summary.querySelector('[style]'); chevron.style.transform = 'rotate(0deg)'; await wait();
          const view = (inside) => '<div data-history-row-id="v"><div><div><div style="display: contents;">' + inside + '</div></div></div></div>';
          const risen = document.createElement('div');
          risen.innerHTML = '<div data-history-row-id="v"><div><div><div data-testid="tool-call-badge" data-rises><div><button></button></div></div></div></div></div>'
            + view('<div data-rises style="margin: 9px 0"></div>') + view('<div data-cp-turn-steps><div data-rises></div><div data-rises></div></div>');
          const first3 = [...risen.children]; chevron.style.transform = 'rotate(90deg)'; turn.firstElementChild.after(...first3);
          await new Promise((resolve) => requestAnimationFrame(resolve));
          const inRows = (selector) => first3.flatMap((row) => [...row.querySelectorAll(selector)]);
          const rises = inRows('*').filter((el) => getComputedStyle(el).animationName === 'cp-enter');
          const byStyle = inRows(':is([data-cp-indent][data-cp-enter] > :not([style="display: contents;"]), [data-cp-indent][data-cp-enter] > [style="display: contents;"] > :not([data-cp-turn-steps]), [data-cp-indent][data-cp-enter] [data-cp-turn-steps] > *)');
          const same = (one, other) => one.length === other.length && one.every((el, at) => el === other[at]);
          checks.turnRise = same(rises, inRows('[data-rises]')) && same(rises, byStyle) && rises.every((el) => el.getAnimations().length === 1 && Number(getComputedStyle(el).opacity) < 1)
            && getComputedStyle(inRows('[data-rises]')[1]).marginTop === '0px';
          // Rules that stepped down from this inline style cost most of the restyling while the list scrolls.
          checks.noStepFromStyle = [...document.styleSheets].flatMap((sheet) => [...sheet.cssRules]).every((rule) => !/\\[style="display: contents;"\\] >/.test(rule.selectorText ?? ''));
          turn.remove(); await wait();
          // A row Paseo keeps off the rail between two rows on it: the row before is marked, and only a marked row can start the rule that drops its
          // bottom margin. A :has starting at every history row costs a restyle around each row that mounts.
          const offRail = document.createElement('section');
          const railRow = (id) => '<div data-history-row-id="' + id + '"><div style="margin-bottom: 12px"><div><div data-testid="tool-call-badge"><div><button></button></div></div></div></div></div>';
          offRail.innerHTML = railRow('k1') + '<div data-history-row-id="k2"><div style="margin-bottom: 12px"><div data-testid="user-message"></div></div></div>' + railRow('k3');
          document.body.appendChild(offRail); await wait();
          const margins = () => [...offRail.children].map((row) => getComputedStyle(row.firstElementChild).marginBottom).join();
          const railMargins = offRail.children[1].hasAttribute('data-cp-on-rail') && offRail.children[0].hasAttribute('data-cp-before-rail') && margins() === '0px,0px,12px';
          offRail.lastElementChild.remove(); await wait();
          const everyRow = [...document.styleSheets].flatMap((sheet) => [...sheet.cssRules]).filter((rule) => rule.selectorText?.includes('[data-history-row-id]:has('));
          checks.rowBeforeRail = railMargins && margins() === '12px,12px' && everyRow.length === 0;
          offRail.remove(); await wait(); checks.observerSettles &&= !capped; batches = 0;
          // Paseo 0.16's turn footer: turn-footer > slot > row of [actions (copy, fork), timing label]; the footer row and its gap are tagged from it.
          const foot = document.createElement('div');
          foot.innerHTML = '<div><div><div data-testid="assistant-message"></div></div><div data-testid="turn-footer" id="tf"><div><div id="fr"><div><button aria-label="Copy turn"></button><div><button data-testid="assistant-fork-menu-trigger"></button></div></div><button><div>4s</div></button></div></div></div></div>';
          document.body.appendChild(foot); await wait();
          const tf = document.getElementById('tf');
          checks.turnFooter = document.getElementById('fr').dataset.cpPart === 'footer' && tf.dataset.cpPart === 'footer-gap' && tf.hasAttribute('data-cp-tight');
          foot.remove(); await wait();
          // A loading row (Paseo's gradient copy over its label) runs in the plugin's look; its next step's label rises in; done once the copy goes.
          const loading = document.createElement('div');
          loading.innerHTML = '<div data-testid="tool-call-group" id="lg"><div><button><div><svg></svg></div><div><div dir="auto" id="lt">Ran 1 command</div><div><div style="background-image: linear-gradient(red, blue)">Ran 1 command</div></div></div></button></div></div>';
          document.body.appendChild(loading); await wait();
          const lg = document.getElementById('lg'), label = lg.querySelector('[data-cp-part="row-label"]');
          const startedRunning = lg.hasAttribute('data-cp-running') && label?.hasAttribute('data-cp-running-label');
          document.getElementById('lt').textContent = 'Ran 2 commands'; await wait();
          const swapped = label.getAttribute('data-cp-swap') === 'a';
          label.lastElementChild.remove(); await wait();
          checks.runningRow = startedRunning && swapped && !lg.hasAttribute('data-cp-running') && !label.hasAttribute('data-cp-running-label');
          loading.remove(); await wait();
          first.remove(); await wait(); checks.detachedReleased = released === 10;
          const card = document.querySelector('[data-testid="context-window-details"]');
          const usage = card.lastElementChild;
          usage.style.height = '40px'; usage.appendChild(document.createElement('span')); await wait();
          const heights = JSON.parse(localStorage.getItem('chat-polish:context-card-heights'));
          checks.heightShrinks = heights[''] < 180 && !card.style.minHeight;
          usage.remove(); card.appendChild(document.createElement('span')); await wait();
          checks.placeholder = !!card.style.minHeight;
          card.appendChild(usage); await wait(); checks.placeholderReleased = !card.style.minHeight;
          let fullScans = 0; let markdownScans = 0;
          const queryDocument = Document.prototype.querySelectorAll;
          Document.prototype.querySelectorAll = function(selector) { if (selector === '*') fullScans++; return queryDocument.call(this, selector); };
          const queryElement = Element.prototype.querySelectorAll;
          Element.prototype.querySelectorAll = function(selector) { if (this === document.documentElement && selector.includes('data-paseo-markdown')) markdownScans++; return queryElement.call(this, selector); };
          document.getElementById('marker').firstChild.nodeValue = 'Note';
          document.querySelector('[data-testid="settings-detail-pane"]').appendChild(document.createElement('div'));
          await wait(300);
          checks.calloutUpdated = document.getElementById('marker').parentElement.dataset.cpCallout === 'note';
          checks.noGlobalScans = fullScans === 0 && markdownScans === 0;
          checks.observerSettles &&= !capped;
          const fileFixture = document.createElement('div');
          fileFixture.innerHTML = '<div data-testid="file-explorer-row-5" tabindex="0" style="height:40px">context</div><div data-menu-surface="true" data-testid="file-explorer-row-5-context-menu" tabindex="-1" style="overflow:hidden"><div style="height:26px">New file</div><div style="height:26px">New folder</div></div><button data-testid="file-explorer-row-5-context-menu-backdrop" tabindex="0" style="height:80px"></button>';
          document.body.appendChild(fileFixture);
          document.documentElement.setAttribute('data-cp-rt-window', 'flat'); await wait();
          // The menu surface and backdrop share the row's testID prefix and also have a tabindex.
          checks.fileRowsStayCompact = fileFixture.firstElementChild.getBoundingClientRect().height === 26;
          checks.fileContextMenuKeepsHeight = fileFixture.querySelector('[data-menu-surface]').getBoundingClientRect().height === 52;
          checks.fileContextMenuBackdropKeepsHeight = fileFixture.lastElementChild.getBoundingClientRect().height === 80;
          // Paseo 0.23 draws the line beside each sidebar as its own element, and since 0.22 clips the sidebar one box deeper, which cut the handle off the floating gap.
          document.documentElement.setAttribute('data-cp-rt-window', 'floating');
          const dock = document.createElement('div');
          dock.innerHTML = '<div data-testid="leading-region-slot"><div style="overflow:hidden"><div style="overflow:hidden"><div><div><div><div data-testid="sidebar-footer"></div></div><div data-testid="dock-divider-right" style="background:red"></div><div data-testid="left-sidebar-resize-handle"></div></div></div></div></div></div><div data-testid="dock-divider-left" style="background:red"></div>';
          document.body.appendChild(dock); await wait();
          checks.noDockDividers = [...dock.querySelectorAll('[data-testid^="dock-divider"]')].every((el) => getComputedStyle(el).backgroundColor === 'rgba(0, 0, 0, 0)');
          checks.sidebarHandleUnclipped = [...dock.querySelectorAll('[style="overflow:hidden"]')].every((el) => getComputedStyle(el).overflow === 'visible') && dock.firstElementChild.getAttribute('data-cp-win') === 'left-col';
          dock.remove();
          fileFixture.remove(); document.documentElement.removeAttribute('data-cp-rt-window'); await wait();
          // Floating frames a workspace's pane, the header's grandparent from Paseo 0.16, and clears the frame an older copy left on the header's wrapper.
          const deck = document.createElement('div');
          deck.innerHTML = '<div data-testid="workspace-deck-entry-x"><div id="winPane" data-cp-win-bg=""><div id="winWrap" data-cp-win="panel"><div data-testid="composer-dock-header"><div style="border-bottom: 1px solid red">Header</div></div></div></div></div>';
          document.documentElement.setAttribute('data-cp-rt-window', 'floating'); document.body.appendChild(deck);
          load('web/window').tagWindow([deck]);
          const winPane = document.getElementById('winPane');
          checks.floatingPanel = winPane.getAttribute('data-cp-win') === 'panel' && !winPane.hasAttribute('data-cp-win-bg') && !document.getElementById('winWrap').hasAttribute('data-cp-win');
          // Paseo 0.23 draws an opening workspace's header in a slot above the body, then moves it into the pane: the frame goes on the column, then the pane, and none stays behind.
          deck.innerHTML = '<div data-testid="workspace-deck-entry-x"><div><div id="winCol"><div><div><div data-testid="composer-dock-header"><div style="border-bottom: 1px solid red">Header</div></div></div></div><div><div id="winLate"><div id="winMain"><div>Chat</div></div></div></div></div></div></div>';
          load('web/window').tagWindow([deck]);
          const panels = () => Array.from(deck.querySelectorAll('[data-cp-win="panel"]')).map((el) => el.id).join();
          const opening = panels(), header = deck.querySelector('[data-testid="composer-dock-header"]');
          document.getElementById('winMain').prepend(header);
          load('web/window').tagWindow([header]);
          checks.floatingOpeningWorkspace = opening === 'winCol' && panels() === 'winLate';
          // The Explorer toggle's desktop titlebar slot (absolute, pointer-events none) is tagged; the plain toggle inside an open Explorer is not.
          const toggles = document.createElement('div');
          toggles.innerHTML = '<div id="tbSlot" style="position:absolute;pointer-events:none;top:0;right:4px;height:40px"><button data-testid="workspace-explorer-toggle">x</button></div><div id="tbOpen"><button data-testid="workspace-explorer-toggle">x</button></div>';
          document.body.appendChild(toggles);
          load('web/window').tagWindow([toggles]);
          checks.titlebarSlotTagged = document.getElementById('tbSlot').getAttribute('data-cp-win') === 'titlebar' && !document.getElementById('tbOpen').hasAttribute('data-cp-win') && !toggles.hasAttribute('data-cp-win');
          toggles.remove();
          deck.remove(); document.documentElement.removeAttribute('data-cp-rt-window'); await wait();
          clamp(); restyle();
          const unstyle = web.stylePluginViews();
          checks.accordionCloses = true; checks.accordionReverses = true;
          for (const width of [320, 1000]) {
            const fixture = document.createElement('div'); fixture.style.width = width + 'px';
            fixture.innerHTML = '<div data-cp-expand="open" style="display:flex;flex-direction:column"><div style="display:flex;flex-direction:column;min-height:0;overflow:hidden"><div style="display:flex;margin-top:6px;margin-bottom:12px;height:100px;flex-shrink:0">Output</div></div></div><div>Next tool</div>';
            document.body.appendChild(fixture);
            const box = fixture.firstElementChild, next = fixture.lastElementChild;
            const height = () => box.getBoundingClientRect().height;
            height(); box.getAnimations().forEach((animation) => animation.finish());
            const full = height(); box.dataset.cpExpand = 'closed'; height();
            const animations = box.getAnimations(); animations.forEach((animation) => animation.pause());
            animations.forEach((animation) => { animation.currentTime = 50; });
            const middle = height();
            checks.accordionCloses &&= full === 118 && middle > 0 && middle < full && Math.abs(next.getBoundingClientRect().top - box.getBoundingClientRect().top - middle) < 1;
            animations.forEach((animation) => animation.finish());
            checks.accordionCloses &&= height() === 0;
            box.dataset.cpExpand = 'open'; height();
            const opening = box.getAnimations(); opening.forEach((animation) => { animation.pause(); animation.currentTime = 25; });
            const partial = height(); box.dataset.cpExpand = 'closed';
            checks.accordionReverses &&= partial > 0 && partial < full && Math.abs(height() - partial) < 1;
            box.getAnimations().forEach((animation) => animation.finish());
            checks.accordionReverses &&= height() === 0;
            fixture.remove();
          }
          const chat = document.createElement('div');
          chat.dataset.testid = 'agent-chat-scroll';
          chat.style = 'width:600px;height:400px;overflow:auto;overflow-anchor:auto';
          chat.innerHTML = '<div style="display:flex;flex-direction:column;padding:16px"><div style="height:700px;flex-shrink:0;overflow-anchor:none"></div><div style="flex-shrink:0"><button>Ran command</button><div data-cp-expand="closed"><div style="min-height:0;overflow:hidden"><div style="height:250px;margin:6px 0 12px">Output</div></div></div></div></div>';
          document.body.appendChild(chat);
          const content = chat.firstElementChild, expanding = chat.querySelector('[data-cp-expand]');
          chat.scrollTop = chat.scrollHeight; await wait();
          // Paseo 0.11.4 follows content resizing in the next animation frame.
          let hostFollowing = true;
          const hostFollow = new ResizeObserver(() => requestAnimationFrame(() => {
            if (hostFollowing) chat.scrollTop = chat.scrollHeight;
          }));
          hostFollow.observe(content); await wait();
          chat.querySelector('button').focus({ preventScroll: true });
          web.followExpansionAtBottom();
          const gaps = [];
          const beforePaint = new ResizeObserver(() => gaps.push(chat.scrollHeight - chat.clientHeight - chat.scrollTop));
          beforePaint.observe(content);
          expanding.dataset.cpExpand = 'open'; expanding.getBoundingClientRect();
          const reveal = expanding.getAnimations(); reveal.forEach((animation) => animation.pause());
          for (const time of [0, 20, 50, 100]) {
            reveal.forEach((animation) => { animation.currentTime = time; });
            expanding.getBoundingClientRect(); await wait(30);
          }
          checks.expansionStaysAtBottom = gaps.length > 0 && gaps.every((gap) => Math.abs(gap) <= 1);
          hostFollowing = false;
          beforePaint.disconnect(); hostFollow.disconnect();
          reveal.forEach((animation) => animation.finish());
          chat.dispatchEvent(new WheelEvent('wheel', { deltaY: -80, bubbles: true }));
          chat.style.overflowAnchor = 'none'; chat.scrollTop -= 80;
          const readingTop = chat.scrollTop, output = expanding.firstElementChild.firstElementChild;
          output.style.height = '300px'; await wait(30);
          checks.userScrollCancelsFollowing = Math.abs(chat.scrollTop - readingTop) <= 1;
          web.followExpansionAtBottom(); output.style.height = '350px'; await wait(30);
          checks.detachedReadingPreserved = Math.abs(chat.scrollTop - readingTop) <= 1;
          chat.scrollTop = chat.scrollHeight;
          const detachedBottom = chat.scrollTop;
          web.followExpansionAtBottom(); output.style.height = '400px'; await wait(30);
          checks.disabledFollowingPreserved = Math.abs(chat.scrollTop - detachedBottom) <= 1;
          chat.remove();
          const diff = document.createElement('div');
          diff.dataset.cpNowrap = '';
          diff.style = 'width:300px;max-height:100px;overflow-x:hidden;overflow-y:auto;display:flex;flex-direction:column;font:12px monospace;line-height:18px';
          const lines = document.createElement('div'); lines.style = 'display:flex;flex-direction:column';
          for (let i = 0; i < 12; i++) {
            const row = document.createElement('div'); row.style = 'display:flex;gap:12px;flex-shrink:0';
            const gutter = document.createElement('span'); gutter.textContent = '+ ' + String(99 + i).padStart(3, '\\u2007'); gutter.style.flexShrink = '0';
            const code = document.createElement('span'); code.dataset.pmono = ''; code.style = 'flex-grow:1;flex-shrink:0;white-space:pre-wrap;overflow-wrap:break-word'; code.textContent = '  const value = ' + 'longFunctionName(argument); '.repeat(12);
            row.append(gutter, code); lines.appendChild(row);
          }
          diff.appendChild(lines); document.body.appendChild(diff);
          const firstCode = lines.firstElementChild.lastElementChild;
          diff.scrollLeft = 80; diff.scrollTop = 36;
          checks.diffNoWrapScrollsBothAxes = firstCode.getBoundingClientRect().height === 18 && diff.scrollLeft === 80 && diff.scrollTop === 36;
          diff.removeAttribute('data-cp-nowrap');
          for (const row of lines.children) row.lastElementChild.style = 'flex:1;min-width:0;white-space:pre-wrap;overflow-wrap:break-word';
          checks.diffWrapRestoresWrapping = firstCode.getBoundingClientRect().height > 18 && diff.scrollWidth <= diff.clientWidth + 1;
          diff.remove();
          unstyle();
          // Image stacks in replies Paseo draws: built over the originals, given back as a run changes, gone with the pref and on cleanup.
          batches = 0; capped = false;
          document.documentElement.setAttribute('data-cp-rt-stacks', 'on');
          const pic = (id) => '<img id="' + id + '" alt="' + id + '" src="data:image/gif;base64,R0lGODlhAQABAAAAACw=">';
          const stackReply = document.createElement('div'); stackReply.dataset.testid = 'assistant-message';
          stackReply.innerHTML = '<div class="enrm-text"><p id="sp1">' + pic('sa') + pic('sb') + '</p><p id="sp2">' + pic('sc') + '</p><p>after</p></div>';
          document.body.appendChild(stackReply);
          const unstack = web.stackImages(); await wait(100);
          const visible = (id) => getComputedStyle(document.getElementById(id)).display !== 'none';
          const stackOf = () => stackReply.querySelectorAll('[data-cp-stack]');
          checks.stackBuilt = stackOf().length === 1 && stackOf()[0].nextElementSibling.id === 'sa' && stackOf()[0].querySelectorAll('[data-cp-card]').length === 3
            && !['sa', 'sb', 'sc'].some(visible) && document.getElementById('sp2').hasAttribute('data-cp-stack-hole');
          // Text streamed in between: the last image leaves the stack and shows again.
          document.getElementById('sp2').insertBefore(document.createTextNode('caption '), document.getElementById('sc')); await wait(350);
          checks.stackGivesBack = stackOf()[0].querySelectorAll('[data-cp-card]').length === 2 && visible('sc') && !visible('sa') && !document.getElementById('sp2').hasAttribute('data-cp-stack-hole');
          // No viewer host: a press on a card reaches the image underneath once, and Paseo's handlers never see the card's click.
          let imageClicks = 0, cardClicks = 0;
          document.getElementById('sa').addEventListener('click', () => imageClicks++);
          const countCards = (event) => { if (event.target.closest?.('[data-cp-card]')) cardClicks++; };
          document.addEventListener('click', countCards);
          stackOf()[0].querySelector('[data-cp-card]').click(); await wait();
          document.removeEventListener('click', countCards);
          checks.stackFallbackClick = imageClicks === 1 && cardClicks === 0;
          // Turning stacks off shows the originals again; cleanup leaves nothing behind.
          document.documentElement.setAttribute('data-cp-rt-stacks', 'off'); await wait();
          checks.stackOffShowsOriginals = ['sa', 'sb', 'sc'].every(visible) && getComputedStyle(stackOf()[0]).display === 'none';
          unstack(); await wait();
          checks.stackCleanup = !document.querySelector('[data-cp-stack], [data-cp-stacked], [data-cp-stack-hole]') && !capped;
          stackReply.remove(); document.documentElement.removeAttribute('data-cp-rt-stacks');
          // Selection copy: a copy the browser refuses (Text: copyText rejects; Markdown: execCommand false) says so and keeps the menu.
          const uncopy = load('web/selection-copy').selectionCopyMenu(() => true);
          const range = document.createRange(); range.selectNodeContents(document.querySelector('[data-testid="assistant-message"] p'));
          getSelection().removeAllRanges(); getSelection().addRange(range);
          document.dispatchEvent(new MouseEvent('mouseup')); await wait();
          const copyMenu = document.querySelector('[data-cp-select]'); const [textButton, mdButton] = copyMenu.querySelectorAll('button');
          const lead = () => copyMenu.querySelector('span').textContent; const exec = document.execCommand; const copied = [];
          window.copyText = async () => { throw new Error('denied'); }; textButton.click(); await wait(0); const textDenied = lead();
          document.execCommand = () => false; mdButton.click(); await wait(0); const mdFalse = lead();
          window.copyText = async (text) => void copied.push(text); textButton.click(); await wait(0); const textOk = lead();
          document.execCommand = exec;
          checks.selectionCopyFailure = textDenied === 'Copy failed. Try again.' && mdFalse === textDenied && textOk === 'Copied' && copied[0] === 'Text' && copyMenu.isConnected;
          uncopy(); getSelection().removeAllRanges();
          // The composer's images: Paseo 0.22 redraws every chip at each step between one and two, and folds them (no testIDs) behind a summary.
          const composerRoot = document.createElement('div'); composerRoot.dataset.testid = 'message-input-root';
          composerRoot.innerHTML = '<div id="tray"></div><textarea></textarea>'; document.body.appendChild(composerRoot);
          const area = composerRoot.querySelector('textarea'); const tray = composerRoot.querySelector('#tray');
          const mentions = load('web/composer-mentions');
          load('shared/composer').mentionRank = () => 0; // needs the plugin SDK, so it isn't among the sources
          const unmention = mentions.composerMentions({ on: () => true, search: async () => ({}), pick() {}, stash() {} });
          const unbridge = mentions.bridgeComposer(area, { setPrompt: (text) => { area.value = text; } });
          const drawChips = (keys, folded) => {
            const line = document.createElement('div'); line.dataset.testid = 'attachment-line';
            line.innerHTML = '<div aria-hidden="' + !!folded + '"></div>' + (folded ? '<div data-testid="attachment-summary"></div>' : '');
            for (const key of keys) {
              const kind = key.split(':')[0]; const chip = document.createElement('div'); chip.innerHTML = '<div role="button"></div><div role="button"></div>';
              if (!folded) chip.dataset.testid = 'composer-' + kind + '-attachment-pill';
              chip.__reactFiber$t = { memoizedProps: {}, return: { memoizedProps: { entry: { key, kind: { type: kind } } } } };
              chip.lastElementChild.onclick = () => drawChips(keys.filter((k) => k !== key), folded);
              line.firstElementChild.appendChild(chip);
            }
            tray.replaceChildren(...(keys.length ? [line] : []));
          };
          drawChips(['image:a']); await wait(); area.value = '[#1 x.png] and [#2 x.png]';
          drawChips(['image:a', 'image:b']); await wait();
          checks.imageRefsKeptOnAdd = area.value === '[#1 x.png] and [#2 x.png]' && mentions.composerImageCount(area) === 2;
          drawChips(['image:b']); await wait();
          checks.imageRefsRenumbered = area.value === 'and [#1 x.png]';
          drawChips(['image:a', 'image:b', 'image:c', 'file:d'], true); await wait(); area.value = '[#1 a.png] [#2 b.png] [#3 c.png]';
          checks.foldedImagesCounted = mentions.composerImageCount(area) === 3;
          drawChips(['image:a', 'image:c', 'file:d'], true); await wait();
          checks.foldedRemovalRenumbers = area.value === '[#1 a.png] [#2 c.png]';
          await mentions.removeComposerImages(area);
          // Paseo 0.22.5's rich text input: a paragraph per line, and pills that stand for their source text.
          const editor = document.createElement('div'); editor.contentEditable = 'true'; editor.setAttribute('data-prompt-editor', '');
          editor.innerHTML = '<p>one</p><p><span data-token-source="@&quot;a b.ts&quot;" contenteditable="false">b.ts</span> [#1 a.png] [#2 b.png] @lu</p>';
          const richRoot = document.createElement('div'); richRoot.dataset.testid = 'message-input-root';
          richRoot.innerHTML = '<div id="host"></div><div id="richTray"></div>';
          richRoot.querySelector('#host').appendChild(editor); document.body.appendChild(richRoot); await wait();
          const richText = 'one\\n@"a b.ts" [#1 a.png] [#2 b.png] @lu'; let prompt = richText; const asked = []; let picked;
          const unrich = mentions.composerMentions({ on: () => true, search: async (query) => (asked.push(query), { agents: [{ id: 'l', title: 'Luna' }], models: [] }), pick: (pick) => (picked = pick), stash() {} });
          const unbridgeRich = mentions.bridgeComposer(editor, { setPrompt: (text) => { prompt = text; } });
          const caret = (node, at) => { getSelection().collapse(node, at); editor.dispatchEvent(new InputEvent('input', { bubbles: true })); };
          editor.focus(); caret(editor.lastElementChild.lastChild, editor.lastElementChild.lastChild.length); await wait(300);
          editor.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
          caret(editor.lastElementChild, 1); await wait(300);
          checks.richMention = asked.join() === 'lu' && picked?.item.id === 'l' && richText.slice(picked.start, picked.end) === '@lu' && picked.end === richText.length;
          const richPills = (n) => { document.getElementById('richTray').innerHTML = Array(n).fill('<div data-testid="attachment-line"><div data-testid="composer-image-attachment-pill"></div></div>').join(''); };
          richPills(2); await wait(); document.getElementById('richTray').firstElementChild.remove(); await wait();
          checks.richRefsRenumbered = prompt === 'one\\n@"a b.ts" [#1 b.png] @lu';
          let pastedFiles = 0; editor.addEventListener('paste', (e) => { pastedFiles = e.clipboardData.files.length; richPills(1 + pastedFiles); });
          checks.richImagesAdded = (await mentions.addComposerImages(editor, [{ name: 'a.png', type: 'image/png', data: btoa('x') }])) && pastedFiles === 1;
          unbridgeRich(); unrich(); richRoot.remove(); await wait();
          checks.foldedImagesRemoved = mentions.composerImageCount(area) === 0 && tray.querySelectorAll('[role="button"]').length === 2;
          // The provider rail lists what Paseo's own rail offers, even a provider the snapshot lacks, and a refresh keeps its buttons, so a press under way isn't lost.
          const picker = load('web/model-picker');
          const pickerPop = document.createElement('div'); pickerPop.dataset.testid = 'combobox-desktop-container';
          pickerPop.innerHTML = '<div><div data-testid="model-picker"><div><input data-testid="model-search-input"></div><div><div data-testid="model-picker-rail"><div data-testid="model-picker-rail-profiles"></div><div data-testid="model-provider-claude"></div><div data-testid="model-provider-codex"></div><div data-testid="model-provider-work">Work</div></div><div data-testid="model-picker-list"><div><div>Claude</div><div data-testid="selector-header-settings-claude"></div></div><div data-testid="model-picker-model-list"></div></div></div></div></div>';
          document.body.prepend(pickerPop);
          const setRail = (codex) => picker.setRailProviders([['claude', 'ready'], ['codex', codex], ['copilot', 'unavailable']].map(([id, status]) => ({ id, label: id, status, models: [] })));
          setRail('loading');
          picker.decoratePopovers([pickerPop]);
          const railItems = () => [...pickerPop.querySelectorAll('[data-cp-provider]')];
          checks.railListsPickable = railItems().map((el) => el.dataset.cpProvider).join() === 'profiles,claude,codex,work' && railItems()[3].textContent === 'Work' && railItems().every((el) => !el.hasAttribute('aria-disabled'));
          const codexItem = railItems()[2]; const wasLoading = !!codexItem.querySelector('[data-cp-status="loading"]');
          setRail('ready');
          checks.railKeepsButtons = wasLoading && railItems()[2] === codexItem && !codexItem.querySelector('[data-cp-status]');
          pickerPop.remove();
          const modeSheet = document.createElement('div'); modeSheet.innerHTML = '<div data-testid="agent-controls-settings-list"><div><div data-testid="mode-control"></div></div></div><div data-testid="mode-control"></div>';
          const { CHIP } = load('web/selectors');
          checks.modeListIsNoChip = modeSheet.querySelectorAll(CHIP).length === 1 && modeSheet.lastElementChild.matches(CHIP);
          // File chips stay trimmed to cap height even when the surrounding paragraph has a fixed pixel line-height (nativeStyle: "paseo").
          const unfiles = web.fileChips();
          const chipHost = document.createElement('div'); chipHost.dataset.testid = 'assistant-message';
          chipHost.innerHTML = '<p style="font-size:15px;line-height:26px"><a id="chipA" href="#">evidence-report.md</a></p>';
          document.body.appendChild(chipHost); await wait();
          const chipA = document.getElementById('chipA');
          const chipBox = chipA.getBoundingClientRect();
          const chipBeforeH = parseFloat(getComputedStyle(chipA, '::before').height);
          checks.fileChipIgnoresParentLineHeight = chipA.dataset.cpFile === 'evidence-report.md' && getComputedStyle(chipA).lineHeight === '0px' && Math.abs(chipBox.height - (chipBeforeH + 6)) < 1;
          unfiles(); chipHost.remove(); await wait();
          unbridge(); unmention(); composerRoot.remove();
          document.title = JSON.stringify({ checks, errors });
        })().catch((error) => { document.title = JSON.stringify({ error: error.stack, checks }); }).finally(() => fetch('/done'));
      </script></body></html>`;
    // Hold page load open while real animation frames and ResizeObserver callbacks run.
    let held;
    server = createServer((request, response) => {
      if (request.url === "/hold") { held = response; return; }
      if (request.url === "/done") { held?.end(); response.end(); return; }
      // The bundle's first line (mermaid) is served from the chunk; the main bundle keeps the rest and names the chunk.
      const [mermaidPart, ...appPart] = bundle.split("\n");
      if (request.url === "/bundle.js") { response.end([`e.loadAsync("/_expo/static/js/web/${CHUNK}");`, ...appPart].join("\n")); return; }
      if (request.url === `/_expo/static/js/web/${CHUNK}`) { response.end(mermaidPart); return; }
      response.setHeader("Content-Type", "text/html; charset=utf-8"); response.end(html);
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const result = await promisify(execFile)(chrome, ["--headless=new", "--no-sandbox", "--disable-gpu", "--no-first-run", "--disable-background-networking", `--user-data-dir=${join(temp, "chrome")}`, "--dump-dom", `http://127.0.0.1:${server.address().port}`], { encoding: "utf8", timeout: 60000, maxBuffer: 8 * 1024 * 1024 });
    const title = /<title>([\s\S]*?)<\/title>/.exec(result.stdout)?.[1];
    assert.notEqual(title, "pending", "browser test did not finish");
    const report = JSON.parse(title.replaceAll("&amp;", "&").replaceAll("&lt;", "<").replaceAll("&gt;", ">"));
    assert.equal(report.error, undefined, report.error);
    assert.deepEqual(report.errors, []);
    for (const [check, passed] of Object.entries(report.checks)) assert.equal(passed, true, check);
    assert.equal(Object.keys(report.checks).length, 75);
  } finally {
    server?.closeAllConnections(); server?.close();
    // Chrome's helpers may still write to the profile after a timeout kills it; without retries that error hid the timeout.
    rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
});
