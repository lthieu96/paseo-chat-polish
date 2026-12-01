import assert from "node:assert/strict";
import { test } from "node:test";
import { inlineCode, parseUserMarkdown } from "../shared/user-markdown.ts";

test("parseUserMarkdown: plain prompts stay null, so Paseo's text is left alone", () => {
  assert.equal(parseUserMarkdown("Looks good, ship it"), null);
  assert.equal(parseUserMarkdown("costs 3*4, a_b_c, **not touched**"), null);
  assert.equal(parseUserMarkdown("a lone ` backtick"), null);
});

test("parseUserMarkdown: fenced blocks split the prose and keep their language", () => {
  assert.deepEqual(parseUserMarkdown("Getting this:\n\n```\nTypeError: x\n    at f (a.ts:1:2)\n```\n\nany idea?"), [
    { kind: "text", parts: [{ text: "Getting this:" }] },
    { kind: "code", lang: "", code: "TypeError: x\n    at f (a.ts:1:2)" },
    { kind: "text", parts: [{ text: "any idea?" }] },
  ]);
  assert.deepEqual(parseUserMarkdown("~~~py\nprint(1)\n~~~"), [{ kind: "code", lang: "py", code: "print(1)" }]);
  // A longer closing fence closes; a shorter one is code; a backtick fence can hold ``` lines when opened with four.
  assert.deepEqual(parseUserMarkdown("````md\n```\ninner\n```\n`````"), [{ kind: "code", lang: "md", code: "```\ninner\n```" }]);
});

test("parseUserMarkdown: an unclosed fence runs to the end, and an indented fence drops its indent", () => {
  assert.deepEqual(parseUserMarkdown("see:\n```js\nconst a = 1;"), [{ kind: "text", parts: [{ text: "see:" }] }, { kind: "code", lang: "js", code: "const a = 1;" }]);
  assert.deepEqual(parseUserMarkdown("  ```\n    two\n  one\n  ```"), [{ kind: "code", lang: "", code: "  two\none" }]);
});

test("parseUserMarkdown: CRLF text closes its fences like LF text", () => {
  assert.deepEqual(parseUserMarkdown("a\r\n```js\r\nx\r\n```\r\nb"), [
    { kind: "text", parts: [{ text: "a" }] },
    { kind: "code", lang: "js", code: "x" },
    { kind: "text", parts: [{ text: "b" }] },
  ]);
});

test("parseUserMarkdown: fence edge cases", () => {
  // A backtick fence's info string can't hold a backtick, so a line like this is inline code, not a fence; a tilde fence's can.
  assert.deepEqual(parseUserMarkdown("```a`b```"), [{ kind: "text", parts: [{ text: "a`b", code: true }] }]);
  assert.deepEqual(parseUserMarkdown("~~~ a`b\nx\n~~~"), [{ kind: "code", lang: "a`b", code: "x" }]);
  // Four spaces (or a tab) is an indented block in CommonMark, not a fence; an unclosed fence with no body is an empty block.
  assert.equal(parseUserMarkdown("    ```\nx"), null);
  assert.equal(parseUserMarkdown("\t```\nx"), null);
  assert.deepEqual(parseUserMarkdown("```"), [{ kind: "code", lang: "", code: "" }]);
  assert.deepEqual(parseUserMarkdown("````\n```\n````"), [{ kind: "code", lang: "", code: "```" }]);
  // Prose with ``` mid-line, or a lone tilde run, is untouched.
  assert.equal(parseUserMarkdown("use ``` in md"), null);
  assert.equal(parseUserMarkdown("a ~~ b ~"), null);
});

test("inlineCode: matching backtick runs, CommonMark padding, unmatched runs stay text", () => {
  assert.deepEqual(inlineCode("rename `fetchUser` to `loadUser`"), [{ text: "rename " }, { text: "fetchUser", code: true }, { text: " to " }, { text: "loadUser", code: true }]);
  assert.deepEqual(inlineCode("``a ` b``"), [{ text: "a ` b", code: true }]);
  assert.deepEqual(inlineCode("`` `x` ``"), [{ text: "`x`", code: true }]);
  assert.deepEqual(inlineCode("one `` and `two"), [{ text: "one `` and `two" }]);
  assert.deepEqual(inlineCode("a ```inline triple``` b"), [{ text: "a " }, { text: "inline triple", code: true }, { text: " b" }]);
});

test("Command Center toggle ids are lowercase kebab-case (Paseo rejects others and fails the whole plugin)", async () => {
  const { readFileSync } = await import("node:fs");
  const source = readFileSync(new URL("../index.client.tsx", import.meta.url), "utf8");
  const ids = [...source.matchAll(/^\s*\["([^"]+)", (?:p\.|any|hides)/gm)].map((m) => m[1]);
  assert.ok(ids.includes("user-code") && ids.length >= 10, `found ${ids.join(", ")}`);
  for (const id of ids) assert.match(id, /^[a-z0-9]+(-[a-z0-9]+)*$/, id);
});

test("attachment references split out of prompt text, links and plain brackets stay text", async () => {
  const { attachmentRef, parseUserMarkdown, splitRefs } = await import("../shared/user-markdown.ts");
  assert.equal(attachmentRef({ name: "đá.jpeg", image: 2 }), "[#2 đá.jpeg]");
  assert.deepEqual(splitRefs("check [#1 a b.png], then [notes.md:3-9] and [link](x.md) [todo]"), [
    { text: "check " },
    { text: "[#1 a b.png]", ref: { name: "a b.png", image: 1 } },
    { text: ", then " },
    { text: "[notes.md:3-9]", ref: { name: "notes.md:3-9" } },
    { text: " and [link](x.md) [todo]" },
  ]);
  assert.equal(parseUserMarkdown("no refs [here]"), null);
  assert.ok(parseUserMarkdown("see [#1 a.png]"));
  // Each switch alone: references without code formatting, code without reference chips.
  assert.deepEqual(parseUserMarkdown("`x` and [#1 a.png]", { code: false }), [{ kind: "text", parts: [{ text: "`x` and " }, { text: "[#1 a.png]", ref: { name: "a.png", image: 1 } }] }]);
  assert.equal(parseUserMarkdown("see [#1 a.png]", { refs: false }), null);
  assert.deepEqual(parseUserMarkdown("`x` [#1 a.png]", { refs: false }), [{ kind: "text", parts: [{ text: "x", code: true }, { text: " [#1 a.png]" }] }]);
  assert.equal(parseUserMarkdown("`x` [#1 a.png]", { code: false, refs: false }), null);
});

test("file paths in replies: folders, lines, and bare names only when the type is known", async () => {
  const { parseFilePath } = await import("../shared/user-markdown.ts");
  const known = (name) => /\.(ts|md|json)$/.test(name);
  assert.deepEqual(parseFilePath("server/auth/login.ts:42-58", known), { name: "login.ts", dir: "server/auth", lines: "L42–58" });
  assert.deepEqual(parseFilePath("README.md", known), { name: "README.md", dir: "", lines: "" });
  assert.deepEqual(parseFilePath("src/app.vue#L12", known), { name: "app.vue", dir: "src", lines: "L12" });
  assert.deepEqual(parseFilePath("~/notes/todo.txt:4:2", known), { name: "todo.txt", dir: "~/notes", lines: "L4" });
  for (const text of ["item.id", "client.rpc", "v0.18.2", "src/", "https://x.dev/a.ts", "two words.ts", "src/Makefile"]) assert.equal(parseFilePath(text, known), null, text);
});

test("removing an image drops its references and renumbers the ones after it", async () => {
  const { dropImageRef } = await import("../shared/user-markdown.ts");
  const prompt = "check [#1 a.png] vs [#2 b.png], again [#1 a.png] and [#3 c.png]\n[results.csv]";
  assert.equal(dropImageRef(prompt, 1), "check vs [#1 b.png], again and [#2 c.png]\n[results.csv]");
  assert.equal(dropImageRef(prompt, 3), "check [#1 a.png] vs [#2 b.png], again [#1 a.png] and\n[results.csv]");
  assert.equal(dropImageRef("[#2 x.png] first\n[#2 x.png] second", 2), "first\nsecond");
});

test("a restored prompt's image references move past the images already attached", async () => {
  const { shiftImageRefs } = await import("../shared/user-markdown.ts");
  assert.equal(shiftImageRefs("[#1 a.png] vs [#2 b.png] in [x.ts]", 2), "[#3 a.png] vs [#4 b.png] in [x.ts]");
  assert.equal(shiftImageRefs("[#1 a.png]", 0), "[#1 a.png]");
});
