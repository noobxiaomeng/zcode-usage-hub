import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createUsageDb } from "./helpers.mjs";
import { activate } from "../plugins/zcode-usage-tokens/extension.mjs";
import { STATUS_MAX, STATUS_PX, TOOLTIP_MAX, textWidth } from "../plugins/zcode-usage-tokens/scripts/format.mjs";

const segment = (overrides) => ({
  startedAt: 0, firstTokenAt: 100, completedAt: 1100, durationMs: 1100, ttftMs: 800, input: 1000, cacheRead: 900, output: 100,
  providerId: "deepseek", modelId: "deepseek-chat", ...overrides,
});
const session = (sessionId) => ({ sessionId, workspace: "ws", isDraft: false, focused: true });

// 伴生插件的宿主桩：故意不提供 settings / context / 额度相关的任何接口，fetch 一旦被调用就记下来并抛错。
async function setup(t, { version = "4.2.1", locale = "zh-CN", visible = ["sess-a"], fx = null } = {}) {
  const root = mkdtempSync(join(tmpdir(), "usage-tokens-"));
  mkdirSync(join(root, "app.asar"));
  writeFileSync(join(root, "app.asar", "package.json"), JSON.stringify({ version }));

  const previous = { resourcesPath: process.resourcesPath, db: process.env.ZCODE_USAGE_DB, interval: globalThis.setInterval, fetch: globalThis.fetch };
  const intervals = [];
  const fetches = [];
  Object.defineProperty(process, "resourcesPath", { value: root, configurable: true });
  process.env.ZCODE_USAGE_DB = fx ? fx.path : join(root, "missing", "db.sqlite");
  globalThis.setInterval = (fn, ms) => { intervals.push({ fn, ms }); return { unref() {} }; };
  globalThis.fetch = (...args) => { fetches.push(args); throw new Error("the token companion must never use the network"); };
  t.after(() => {
    Object.defineProperty(process, "resourcesPath", { value: previous.resourcesPath, configurable: true });
    if (previous.db == null) delete process.env.ZCODE_USAGE_DB;
    else process.env.ZCODE_USAGE_DB = previous.db;
    globalThis.setInterval = previous.interval;
    globalThis.fetch = previous.fetch;
    rmSync(root, { recursive: true, force: true });
    fx?.close();
  });

  const updates = new Map();
  const warnings = [];
  const commands = new Map();
  const views = new Map();
  const opened = [];
  const handlers = {};
  const ctx = {
    extension: { id: "zcode-usage-tokens", version: "0.1.0", path: join(root, "plugin"), dataPath: join(root, "data") },
    log: { info() {}, warn: (message) => warnings.push(String(message)), error: (message) => warnings.push(String(message)) },
    env: { onDidChange(listener) { handlers.locale = listener; listener({ locale }); } },
    slots: {
      update(id, patch, scope) {
        const key = typeof scope === "string" ? scope : scope.sessionId;
        if (!updates.has(key)) updates.set(key, []);
        updates.get(key).push({ id, ...patch });
      },
    },
    workbench: {
      visibleSessions: async () => visible.map(session),
      onDidChange(listener) { handlers.sessions = listener; },
    },
    models: { onDidGenerate(listener) { handlers.generate = listener; } },
    commands: { register(id, run) { commands.set(id, run); } },
    views: { register(id, view) { views.set(id, view); }, open: async (id, target) => { opened.push({ id, target }); } },
  };
  await activate(ctx);
  const last = (key) => updates.get(key)?.at(-1);
  return {
    ctx, updates, warnings, commands, views, opened, handlers, intervals, fetches, fx, last,
    generate: (sessionId, phase) => handlers.generate({ sessionId, workspace: "ws", requestId: "req-1", model: { providerId: "p", modelId: "m" }, phase, outputTokensPerSecond: 12.5 }),
    switchTo: (ids) => handlers.sessions({ sessions: ids.map(session) }),
    setLocale: (next) => handlers.locale({ locale: next }),
  };
}

function assertLimits(h) {
  for (const [key, patches] of h.updates) {
    for (const patch of patches) {
      assert.ok(patch.text.length <= STATUS_MAX, `${key}: ${patch.text}`);
      assert.ok(textWidth(patch.text) <= STATUS_PX, `${key}: ${patch.text}`);
      assert.ok(patch.tooltip.length <= TOOLTIP_MAX, `${key}: ${patch.tooltip}`);
    }
  }
}

function seededDb() {
  const fx = createUsageDb();
  fx.addUserMessage("sess-a", 500);
  fx.addTurn("sess-a", "t1", "completed", 1000, 5000);
  fx.addRequest("sess-a", "t1", segment({ startedAt: 1000, firstTokenAt: 1100, completedAt: 2100 }));
  fx.addRequest("sess-a", "t1", segment({ startedAt: 3000, firstTokenAt: 3100, completedAt: 4100, output: 50 }));
  fx.addUserMessage("sess-b", 100);
  fx.addUserMessage("sess-b", 200);
  fx.addUserMessage("sess-b", 300);
  fx.addTurn("sess-b", "u1", "completed", 100, 400);
  fx.addTurn("sess-b", "u2", "completed", 200, 500);
  return fx;
}

test("older ZCode versions never touch the slot", async (t) => {
  const h = await setup(t, { version: "3.18.1" });
  assert.equal(h.updates.size, 0);
  assert.equal(h.warnings.length, 1);
  assert.match(h.warnings[0], /3\.18\.2/);
});

test("activation writes an app placeholder and restores each visible session", async (t) => {
  const h = await setup(t, { fx: seededDb(), visible: ["sess-a", "sess-b"] });
  assert.equal(h.last("app").text, "— tok · 命中率 —%");
  assert.equal(h.last("sess-a").text, "2.2k tok · 命中率 90%");
  assert.equal(h.last("sess-b").text, "— tok · 命中率 —%");
  assert.equal(h.last("sess-a").tooltip, [
    "本轮 输入 2k · 输出 150 · 缓存命中 1.8k（90%）", "会话 输入 2k · 输出 150 · 缓存命中 1.8k（90%）", "会话合计 2.2k tok", "", "点击打开 Token 面板 →",
  ].join("\n"));
  assert.equal(h.fetches.length, 0);
  assertLimits(h);
});

test("a finished request refreshes the chip; a streaming event alone does not", async (t) => {
  const h = await setup(t, { fx: seededDb() });
  h.fx.addRequest("sess-a", "t1", segment({ startedAt: 5000, firstTokenAt: 5100, completedAt: 6100, output: 100 }));
  await h.generate("sess-a", "streaming");
  assert.equal(h.last("sess-a").text, "2.2k tok · 命中率 90%");
  await h.generate("sess-a", "final");
  // 新增一段：输入 1000、输出 100 → 合计 3250 → 紧凑显示 3.3k
  assert.equal(h.last("sess-a").text, "3.3k tok · 命中率 90%");
});

test("generation events for sessions that are not visible are ignored", async (t) => {
  const h = await setup(t, { fx: seededDb(), visible: ["sess-a"] });
  await h.generate("sess-x", "final");
  assert.equal(h.updates.has("sess-x"), false);
  assert.equal(h.updates.get("sess-a").length, 1);
});

test("sessions that leave the workbench are no longer refreshed by the timer", async (t) => {
  const h = await setup(t, { fx: seededDb(), visible: ["sess-a", "sess-b"] });
  await h.switchTo(["sess-b"]);
  for (const patches of h.updates.values()) patches.length = 0;
  await h.intervals.at(-1).fn();
  assert.equal(h.updates.get("sess-a").length, 0);
  assert.ok(h.updates.get("sess-b").length >= 1);
});

test("a missing usage database degrades to dashes and logs one warning", async (t) => {
  const h = await setup(t);
  assert.equal(h.last("sess-a").text, "— tok · 命中率 —%");
  assert.ok(h.warnings.length >= 1);
  assertLimits(h);
});

test("a locale change redraws every session", async (t) => {
  const h = await setup(t, { fx: seededDb() });
  await h.setLocale("en-US");
  assert.equal(h.last("app").text, "— tok · —% hit");
  assert.equal(h.last("sess-a").text, "2.2k tok · 90% hit");
  assert.ok(h.last("sess-a").tooltip.endsWith("\n\nOpen token dashboard →"));
  assertLimits(h);
});

test("view tools read the database directly and the command opens the dashboard for its scope", async (t) => {
  const h = await setup(t, { fx: seededDb() });
  const tools = h.views.get("token-dashboard").tools;
  assert.deepEqual(Object.keys(tools), ["snapshot"]);
  const data = await tools.snapshot.run({}, { view: { sessionId: "sess-a" } });
  assert.equal(data.mode, "tokens");
  assert.equal(data.locale, "zh");
  assert.equal(data.live, null);
  assert.equal(data.snapshot.session.totalTokens, 2150);
  assert.equal(data.quota, undefined);
  // 不在可见列表里的会话也直接读库，不依赖内存状态
  assert.equal((await tools.snapshot.run({}, { view: { sessionId: "sess-unknown" } })).snapshot.session.requests, 0);
  assert.equal((await tools.snapshot.run({}, { view: {} })).snapshot, null);
  await h.commands.get("open-token-dashboard")({ scope: { kind: "session", workspace: "ws", sessionId: "sess-a" } });
  await h.commands.get("open-token-dashboard")({ scope: { kind: "workspace", workspace: "ws" } });
  await h.commands.get("open-token-dashboard")({});
  assert.deepEqual(h.opened, [
    { id: "token-dashboard", target: { sessionId: "sess-a" } },
    { id: "token-dashboard", target: { workspace: "ws" } },
    { id: "token-dashboard", target: "app" },
  ]);
});
