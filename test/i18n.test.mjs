import assert from "node:assert/strict";
import { test } from "node:test";
import { toolData } from "../client/model.ts";
import { stepSummary } from "../client/steps.ts";
import { currentLanguage, followLocale, languageFor } from "../client/i18n.ts";
import { translate, translator } from "../shared/i18n.ts";

const tool = (detail, extra = {}) => ({ type: "tool_call", callId: "1", name: "Bash", status: "completed", error: null, detail, ...extra });

test("messages translate with placeholders in every language", () => {
  assert.equal(translate("en", "prefs.status.failed", { error: "disk full" }), "Save failed: disk full");
  assert.equal(translate("zh", "prefs.status.failed", { error: "磁盘已满" }), "保存失败：磁盘已满");
  assert.equal(translate("en", "theme.copySuffix", { name: "Mariana" }), "Mariana copy");
  assert.equal(translate("zh", "theme.copySuffix", { name: "Mariana" }), "Mariana 副本");
  assert.equal(translate("ko", "prefs.status.failed", { error: "디스크 가득 참" }), "저장 실패: 디스크 가득 참");
  assert.equal(translate("ko", "theme.copySuffix", { name: "Mariana" }), "Mariana 복사본");
  assert.equal(translate("ru", "prefs.status.failed", { error: "диск заполнен" }), "Ошибка сохранения (диск заполнен)");
  assert.equal(translate("ru", "theme.copySuffix", { name: "Mariana" }), "Копия Mariana");
  // A bound translator words many strings in one language.
  const zh = translator("zh");
  assert.equal(zh("chat.tasks"), "任务");
  assert.equal(zh("tool.canceled"), "已取消");
});

test("Russian hints refer to the labels shown on the controls", () => {
  const ru = translator("ru");
  for (const key of ["prefs.hint.imageStacks", "prefs.notice.loaders", "prefs.notice.restyleOff"]) {
    assert.ok(ru(key).includes(ru("nav.restyle.title")), key);
  }
  for (const key of ["chat.fullScreen", "chat.openInBrowser", "chat.copyHtml"]) {
    assert.ok(ru("prefs.guide.use.text").includes(ru(key)), key);
  }
  assert.equal(ru("prefs.richQuote.b"), ru("prefs.richCallout.a"));
  assert.equal(ru("preview.showFullMessage"), ru("web.showFullMessage"));
});

test("counts follow each language's grammar", () => {
  assert.equal(translate("en", "summary.commands", { n: 1 }), "ran 1 command");
  assert.equal(translate("en", "summary.commands", { n: 3 }), "ran 3 commands");
  assert.equal(translate("zh", "summary.commands", { n: 3 }), "运行 3 条命令");
  assert.equal(translate("zh", "web.modelCount", { n: 2 }), "2 个模型");
  assert.equal(translate("ko", "summary.commands", { n: 3 }), "명령 3개 실행");
  assert.equal(translate("ko", "web.modelCount", { n: 2 }), "모델 2개");
});

test("Russian counts agree with the last digits, including teens and compound numbers", () => {
  const ru = translator("ru");
  for (const [n, expected] of [
    [0, "выполнено 0 команд"],
    [1, "выполнена 1 команда"],
    [3, "выполнены 3 команды"],
    [5, "выполнено 5 команд"],
    [11, "выполнено 11 команд"],
    [14, "выполнено 14 команд"],
    [21, "выполнена 21 команда"],
    [22, "выполнены 22 команды"],
    [112, "выполнено 112 команд"],
  ]) {
    assert.equal(ru("summary.commands", { n }), expected);
  }
  assert.equal(ru("web.modelCount", { n: 21 }), "21 модель");
  assert.equal(ru("chat.createdTasks", { n: 24 }), "Созданы 24 задачи");
  assert.equal(ru("chat.failedCount", { n: 12 }), "12 ошибок");
  assert.equal(ru("tool.matchCount", { n: 102 }), "102 совпадения");
});

test("the language follows Paseo's locale, falling back to English before plugin i18n or for unsupported languages", () => {
  assert.equal(languageFor("zh-CN"), "zh");
  assert.equal(languageFor("zh-Hant-TW"), "zh");
  assert.equal(languageFor("ko"), "ko");
  assert.equal(languageFor("ko-KR"), "ko");
  assert.equal(languageFor("ru"), "ru");
  assert.equal(languageFor("ru-RU"), "ru");
  assert.equal(languageFor("RU-KZ"), "ru");
  assert.equal(languageFor("ja"), "en");
  assert.equal(languageFor(undefined), "en");
  // Paseo's locale source notifies on change; the language is read live from it.
  const listeners = [];
  const source = { locale: "en", subscribe: (l) => (listeners.push(l), () => listeners.splice(listeners.indexOf(l), 1)) };
  let changes = 0;
  const stop = followLocale(source, () => changes++);
  assert.equal(currentLanguage(), "en");
  source.locale = "zh-CN";
  listeners.forEach((l) => l());
  assert.equal(currentLanguage(), "zh");
  assert.equal(changes, 1);
  source.locale = "ru";
  listeners.forEach((l) => l());
  assert.equal(currentLanguage(), "ru");
  assert.equal(changes, 2);
  stop();
  assert.equal(listeners.length, 0);
  followLocale(undefined, () => {});
  assert.equal(currentLanguage(), "en");
});

test("tool rows and merged summaries follow the language", () => {
  assert.equal(toolData(tool({ type: "shell", command: "npm test" }), "zh").verb, "已运行");
  assert.equal(toolData(tool({ type: "shell", command: "npm test" }, { status: "running" }), "zh").verb, "正在运行");
  const items = [{ type: "reasoning", text: "thinking" }, tool({ type: "shell", command: "ls" })];
  assert.equal(stepSummary(items, undefined, "en"), "Thought 1 time and ran 1 command");
  assert.equal(stepSummary(items, undefined, "zh"), "思考 1 次和运行 1 条命令");
  assert.equal(toolData(tool({ type: "shell", command: "npm test" }), "ko").verb, "실행");
  assert.equal(toolData(tool({ type: "shell", command: "npm test" }, { status: "running" }), "ko").verb, "실행 중");
  assert.equal(stepSummary(items, undefined, "ko"), "생각 1회, 명령 1개 실행");
  assert.equal(toolData(tool({ type: "shell", command: "npm test" }), "ru").verb, "Запуск");
  assert.equal(toolData(tool({ type: "shell", command: "npm test" }, { status: "running" }), "ru").verb, "Запуск…");
  const edit = tool({ type: "edit", filePath: "main.ts" });
  const read = tool({ type: "read", filePath: "main.ts" });
  assert.equal(toolData(read, "ru").verb, "Чтение");
  assert.equal(toolData(edit, "ru").verb, "Правка");
  assert.equal(toolData(tool({ type: "write", filePath: "main.ts", content: "ok" }), "ru").verb, "Запись");
  assert.equal(stepSummary([edit, items[1], items[1], read], undefined, "ru"), "Изменён 1 файл, выполнены 2 команды и прочитан 1 файл");
});
