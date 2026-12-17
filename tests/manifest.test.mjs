import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = (path) => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), "utf8"));

test("the marketplace lists both plugins with versions matching their manifests", () => {
  const market = read("marketplace.json");
  assert.deepEqual(market.plugins.map((plugin) => plugin.name), ["zcode-usage-hub", "zcode-usage-tokens"]);
  for (const plugin of market.plugins) {
    const manifest = read(`${plugin.source}/.zcode-plugin/plugin.json`);
    assert.equal(plugin.version, manifest.version, plugin.name);
    assert.equal(manifest.name, plugin.name);
    // 清单里没有 displayName，市场列表显示的是市场条目上的这个名字；中英文都得有
    assert.match(plugin.displayName ?? "", /[A-Za-z]/, plugin.name);
    assert.match(plugin.displayName_i18n?.["zh-CN"] ?? "", /\p{Script=Han}/u, plugin.name);
  }
  // 仓库根 package.json 跟随主插件版本，发布时别漏
  assert.equal(read("package.json").version, read("plugins/zcode-usage-hub/.zcode-plugin/plugin.json").version);
});

test("the two plugins each contribute exactly one composer chip, session first", () => {
  const [session] = read("plugins/zcode-usage-hub/.zcode-plugin/plugin.json").slots["composer.status"];
  const [tokens] = read("plugins/zcode-usage-tokens/.zcode-plugin/plugin.json").slots["composer.status"];
  assert.equal(session.icon, "clock");
  assert.equal(tokens.icon, "database");
  assert.ok(session.order < tokens.order);
  // 宿主只认这 24 个图标名；图标表以 ZCode 4.2.1 的渲染代码为准
  const allowed = ["activity", "bell", "bot", "chart-bar", "chart-pie", "pie-chart", "clock", "cpu", "database", "eye", "file-text", "gauge", "git-branch",
    "git-merge", "git-pull-request", "globe", "info", "layers", "list", "log-in", "log-out", "message-square", "puzzle", "sparkles", "terminal", "timer", "zap"];
  assert.ok(allowed.includes(session.icon) && allowed.includes(tokens.icon));
});

test("the token companion exposes exactly one setting: the boolean subagent switch", () => {
  const tokens = read("plugins/zcode-usage-tokens/.zcode-plugin/plugin.json");
  assert.deepEqual(Object.keys(tokens.userConfig ?? {}), ["includeSubagents"]);
  const setting = tokens.userConfig.includeSubagents;
  assert.equal(setting.type, "boolean");
  assert.equal(setting.default, false);
  assert.equal(setting.required, false);
  assert.equal(typeof setting.title, "string");
  assert.equal(typeof setting.description, "string");
  assert.deepEqual(tokens.extension.contributes.commands.map((command) => command.id), ["open-token-dashboard"]);
  assert.deepEqual(tokens.extension.contributes.views.map((view) => view.id), ["token-dashboard"]);
});
