import assert from "node:assert/strict";
import { test } from "node:test";
import {
  STATUS_MAX, STATUS_PX, TOOLTIP_MAX, pickCopy, compact, formatRate, formatDuration, formatPercent, sparkBars, statusText, tooltipText,
  textWidth, sessionStatusText, tokenStatusText, sessionTooltipText, tokenTooltipText,
} from "../plugins/zcode-usage-hub/scripts/format.mjs";

const zh = pickCopy("zh-CN");
const en = pickCopy("en-US");
const okQuota = (display) => ({ ok: true, display });

test("pickCopy chooses Chinese only for zh locales", () => {
  assert.equal(zh.lang, "zh");
  assert.equal(pickCopy("zh-TW").lang, "zh");
  assert.equal(en.lang, "en");
  assert.equal(pickCopy(undefined).lang, "en");
});

test("compact numbers keep three significant digits at most", () => {
  assert.equal(compact(999), "999");
  assert.equal(compact(3883), "3.9k");
  assert.equal(compact(1_500_000), "1.5M");
  assert.equal(compact(NaN), "NaN");
});

test("formatRate shows one decimal below a thousand", () => {
  assert.equal(formatRate(null), "—");
  assert.equal(formatRate(43.14), "43.1");
  assert.equal(formatRate(1120), "1.1k");
});

test("formatDuration scales from tenths of a second to hours", () => {
  assert.equal(formatDuration(null), "—");
  assert.equal(formatDuration(120), "0.1s");
  assert.equal(formatDuration(2204), "2.2s");
  assert.equal(formatDuration(12_300), "12s");
  assert.equal(formatDuration(80_000), "1m20s");
  assert.equal(formatDuration(3_720_000), "1h02m");
});

test("formatDuration carries rounded seconds into minutes and hours", () => {
  assert.equal(formatDuration(119_500), "2m00s");
  assert.equal(formatDuration(3_599_500), "1h00m");
});

test("the English card keeps its row count when generation starts", () => {
  // 流式标题比静止长 13 个字符：容量按最长的那个算，悬停期间开始生成时行数才不变
  const edge = {
    ...view, turns: 12345, segments: 9999, ttftMs: 3_599_000, elapsedMs: 3_599_000, rate: 999.9, peakTps: 999.9,
    quotas: [{ ok: true, label: "GLM Coding Plan", display: { zh: "5h余90%", en: "5h 90% left" }, stale: true }],
  };
  for (const sample of [view, edge]) {
    const idle = tooltipText({ ...sample, streaming: false }, en);
    const busy = tooltipText({ ...sample, streaming: true }, en);
    assert.ok(idle.length <= TOOLTIP_MAX, idle);
    assert.equal(busy.split("\n").length, idle.split("\n").length, idle);
  }
  // 常规数值五行齐全；极端数值静止时本放得下全量，但要让出生成中的标题，两种状态同样让出本轮 token 行
  assert.equal(tooltipText({ ...view, streaming: false }, en).split("\n").length, 7);
  assert.equal(tooltipText({ ...edge, streaming: false }, en).split("\n").length, 6);
});

test("tooltip gives up the quota note and the stale legend before any data row", () => {
  // 只差图例那几个字符：五行全留，去掉 *cached 图例（数值上的 * 保留）
  const tight = {
    ...view, turns: 12345, segments: 9999, streaming: true, rate: 999.9, peakTps: 999.9, ttftMs: 3_599_000, elapsedMs: 3_599_000,
    quotas: [{ ok: true, label: "GLM", display: { zh: "5h余90%", en: "5h 90% left" }, stale: true }],
  };
  assert.equal(tooltipText(tight, en), [
    "Turns 12345 · this turn 9999 seg · generating",
    "Rate 999.9 tok/s · peak 999.9",
    "TTFT 59m59s · turn time 59m59s",
    "Turn in 7.8k · out 3.9k · cached 7k (90.2%)",
    "GLM 5h 90% left*",
    "",
    "Open usage dashboard →",
  ].join("\n"));
});

test("formatPercent drops a trailing .0 and caps at 100", () => {
  assert.equal(formatPercent(null), "—");
  assert.equal(formatPercent(0.9232), "92.3");
  assert.equal(formatPercent(0.6), "60");
  assert.equal(formatPercent(0.9999), "100");
});

test("sparkBars maps values onto eight levels and keeps gaps", () => {
  assert.equal(sparkBars([100, 400, null]), "▁█—");
  assert.equal(sparkBars([5, 5]), "██");
  assert.equal(sparkBars([]), "");
});

test("status text shows turns, rate, TTFT and quota in one line", () => {
  assert.equal(statusText({ turns: 3, rate: 43.1, ttftMs: 2204, quota: okQuota({ zh: "¥0.61", en: "¥0.61" }) }, zh), "轮3 · 43.1tok/s · 首字2.2s · ¥0.61");
  assert.equal(statusText({ turns: 3, rate: 43.1, ttftMs: 2204, quota: okQuota({ zh: "¥0.61", en: "¥0.61" }) }, en), "3 turns · 43.1tok/s · TTFT 2.2s · ¥0.61");
});

test("status text marks missing values with a dash and omits missing quota", () => {
  assert.equal(statusText({ turns: 0, rate: null, ttftMs: null, quota: null }, zh), "轮0 · —tok/s · 首字—");
  assert.equal(statusText({ turns: 0, rate: null, ttftMs: null, quota: null }, en), "0 turns · —tok/s · TTFT —");
  assert.equal(statusText({ turns: 1, rate: 5, ttftMs: 900, quota: { ok: false } }, en), "1 turn · 5.0tok/s · TTFT 0.9s");
});

test("status text drops quota, then TTFT, when it would exceed 40 characters", () => {
  assert.equal(statusText({ turns: 1234, rate: 12345, ttftMs: 3_700_000, quota: okQuota({ en: "5h 65% left" }) }, en), "1234 turns · 12.3ktok/s · TTFT 1h01m");
  assert.equal(statusText({ turns: 1234567, rate: 123456789, ttftMs: 3_700_000, quota: okQuota({ zh: "5h余65%·周15%" }) }, zh), "轮1.2M · 123.5Mtok/s · 首字1h01m");
});

test("status text never exceeds 40 characters for any value combination", () => {
  const quotas = [null, okQuota({ zh: "5h余65%", en: "5h 65% left" }), { ok: false, display: {} }];
  for (const copy of [zh, en]) {
    for (const turns of [0, 9, 1234, 123456789]) {
      for (const rate of [null, 9.9, 999.9, 12345, 123456789]) {
        for (const ttftMs of [null, 120, 65_000, 3_700_000]) {
          for (const quota of quotas) {
            const text = statusText({ turns, rate, ttftMs, quota }, copy);
            assert.ok(text.length <= STATUS_MAX, `${copy.lang}: ${text}`);
          }
        }
      }
    }
  }
  const absurd = statusText({ turns: "0".repeat(60), rate: null, ttftMs: null, quota: null }, en);
  assert.equal(absurd.length, STATUS_MAX);
  assert.ok(absurd.endsWith("…"));
});

const view = {
  turns: 3, segments: 2, streaming: false, rate: 43.1, peakTps: 60.2, avgTps: 45, ttftMs: 2204, elapsedMs: 72_000,
  inputTokens: 7758, outputTokens: 3883, cacheReadTokens: 7000, cacheHitRate: 7000 / 7758,
  session: { inputTokens: 50_000, outputTokens: 20_000, cacheReadTokens: 45_000, cacheHitRate: 0.9 },
  quotas: [{ ok: true, label: "DeepSeek", display: { zh: "¥0.61", en: "¥0.61" }, stale: false }],
  quotaNote: null,
};

test("tooltip shows token totals with the cache hit rate for the turn and the session", () => {
  const chinese = tooltipText(view, zh);
  assert.equal(chinese, [
    "轮次 3 · 本轮 2 段",
    "速率 43.1 tok/s · 峰值 60.2 · 均速 45.0",
    "首字 2.2s · 本轮耗时 1m12s",
    "本轮 输入 7.8k · 输出 3.9k · 缓存命中 7k（90.2%）",
    "会话 输入 50k · 输出 20k · 缓存命中 45k（90%）",
    "DeepSeek ¥0.61",
    "",
    "点击打开用量面板 →",
  ].join("\n"));
  // 英文更占地方：卡片只保留本轮 token 行，会话累计在面板里看。
  const english = tooltipText(view, en);
  assert.equal(english, [
    "Turns 3 · this turn 2 seg",
    "Rate 43.1 tok/s · peak 60.2",
    "TTFT 2.2s · turn time 1m12s",
    "Turn in 7.8k · out 3.9k · cached 7k (90.2%)",
    "DeepSeek ¥0.61",
    "",
    "Open usage dashboard →",
  ].join("\n"));
});

test("tooltip falls back to dashes when no token figures exist yet", () => {
  const empty = { ...view, inputTokens: null, outputTokens: null, cacheReadTokens: null, cacheHitRate: null, session: null };
  assert.match(tooltipText(empty, zh), /\n本轮 输入 — · 输出 — · 缓存命中 —（—%）\n会话 输入 — · 输出 — · 缓存命中 —（—%）\n/);
  assert.match(tooltipText(empty, en), /\nTurn in — · out — · cached — \(—%\)\n/);
});

test("tooltip keeps its row count while streaming and marks cached quota", () => {
  const quotas = [{ ok: true, label: "GLM", display: { zh: "5h余65% 周15%", en: "5h 65% wk 15%" }, stale: true }];
  const streaming = tooltipText({ ...view, streaming: true, quotas }, zh);
  const settled = tooltipText({ ...view, streaming: false, quotas }, zh);
  assert.equal(streaming.split("\n").length, settled.split("\n").length);
  assert.match(streaming, /^轮次 3 · 本轮 2 段 · 生成中\n/);
  assert.match(streaming, /GLM 5h余65% 周15%\* · \*为缓存值\n\n点击打开用量面板 →$/);
});

test("tooltip explains a missing quota source without inventing a value", () => {
  const text = tooltipText({ ...view, quotas: [], quotaNote: "GLM 额度未配置 Key" }, zh);
  assert.match(text, /\nGLM 额度未配置 Key\n\n点击打开用量面板 →$/);
  assert.match(tooltipText({ ...view, quotas: [], quotaNote: null }, en), /\nQuota —\n\nOpen usage dashboard →$/);
});

test("tooltip never exceeds 200 characters, even with extreme values", () => {
  const extreme = {
    turns: 1234, segments: 12345, streaming: true, rate: 999.9, peakTps: 999.9, avgTps: 999.9, ttftMs: 3_700_000, elapsedMs: 3_700_000,
    inputTokens: 1_500_000, outputTokens: 1_500_000, cacheReadTokens: 1_500_000, cacheHitRate: 0.9999,
    session: { inputTokens: 123_000_000, outputTokens: 9_500_000, cacheReadTokens: 120_000_000, cacheHitRate: 0.97 },
    quotas: [
      { ok: true, label: "DeepSeek", display: { zh: "¥123456.78", en: "¥123456.78" }, stale: true },
      { ok: true, label: "GLM Coding Plan", display: { zh: "5小时窗口剩余65% · 本周剩余15%", en: "5-hour window 65% left · weekly 15% left" }, stale: true },
    ],
    quotaNote: "当前 provider（new-provider-6）没有额度接口，面板里可查看其它已配置的额度来源与重置时间",
  };
  for (const copy of [zh, en]) {
    const text = tooltipText(extreme, copy);
    assert.ok(text.length <= TOOLTIP_MAX, `${copy.lang}: ${text.length}`);
    assert.ok(text.endsWith(`\n\n${copy.open}`));
    // 极端值放不下时整行让位（先去额度备注，再依次去掉输出行、耗时行），行数才会少于 7。
    assert.ok(text.split("\n").length >= 5, `${copy.lang}: ${text}`);
  }
});

test("textWidth stays within 3% below and 5% above measured DirectWrite widths", () => {
  // 实测值来自 reports/width-table.md（Segoe UI / Microsoft YaHei UI，12px）
  const samples = [["1 轮 67 步 · 130 tok/s", 112.0], ["1轮67步 · 130tok/s", 98.8], ["6.4M tok · 缓存命中 99%", 129.9],
    ["6.4M tok · 命中率 99%", 117.9], ["轮3 · 64.2tok/s · 首字2.7s · ¥0.61", 167.9], ["138.2 tok/s", 58.6],
    ["1 turn 67 steps · 130 tok/s", 137.4], ["6.4M tok · 99% cached", 119.2], ["— tok · 命中率 —%", 102.6]];
  for (const [text, measured] of samples) {
    assert.ok(textWidth(text) >= measured * 0.97 && textWidth(text) <= measured * 1.05, `${text}: ${textWidth(text)} vs ${measured}`);
  }
});

test("the session chip shows turns, steps and a rounded rate within the width budget", () => {
  assert.equal(sessionStatusText({ turns: 1, steps: 67, rate: 130.4 }, zh), "1 轮 67 步 · 130 tok/s");
  assert.equal(sessionStatusText({ turns: 1, steps: 67, rate: 130.4 }, en), "1 turn · 130 tok/s");
  assert.equal(sessionStatusText({ turns: 3, steps: 0, rate: 64.2 }, zh), "3 轮 · 64 tok/s");
  assert.equal(sessionStatusText({ turns: 3, steps: 0, rate: 64.2 }, en), "3 turns · 64 tok/s");
  assert.equal(sessionStatusText({ turns: 999, steps: 9999, rate: 999 }, zh), "999 轮 · 999 tok/s");
  assert.equal(sessionStatusText({ turns: 12, steps: 345, rate: 8.46 }, zh), "12轮345步 · 8.5tok/s");
  assert.equal(sessionStatusText({ turns: 3, steps: 0, rate: 1120 }, zh), "3 轮 · 1.1k tok/s");
  assert.equal(sessionStatusText({ turns: null, steps: null, rate: null }, zh), "— 轮 · — tok/s");
});

test("the token chip shows total tokens and the cache hit rate, shortening only when needed", () => {
  assert.equal(tokenStatusText({ totalTokens: 6_400_000, cacheHitRate: 0.99 }, zh), "6.4M tok · 命中率 99%");
  assert.equal(tokenStatusText({ totalTokens: 6_400_000, cacheHitRate: 0.99 }, en), "6.4M tok · 99% hit");
  assert.equal(tokenStatusText({ totalTokens: 22_545_900, cacheHitRate: 0.956 }, zh), "22.5M tok · 命中 96%");
  assert.equal(tokenStatusText({ totalTokens: 999_900_000, cacheHitRate: 1 }, zh), "1B tok · 命中 100%");
  assert.equal(tokenStatusText({ totalTokens: null, cacheHitRate: null }, zh), "— tok · 命中率 —%");
});

test("no input makes a chip exceed the width budget or the host's 40 characters", () => {
  const inputs = [0, 1, 9, 10, 99, 100, 999, 1000, 9999, 123456, 999_900_000];
  for (const copy of [zh, en]) for (const turns of inputs) for (const steps of inputs) for (const rate of [...inputs, 4.99, 9.95, null]) {
    const text = sessionStatusText({ turns, steps, rate }, copy);
    assert.ok(textWidth(text) <= STATUS_PX && text.length <= STATUS_MAX, `${copy.lang}: ${text}`);
  }
  for (const copy of [zh, en]) for (const total of [...inputs, null]) for (const hit of [0, 0.004, 0.995, 1, null]) {
    const text = tokenStatusText({ totalTokens: total, cacheHitRate: hit }, copy);
    assert.ok(textWidth(text) <= STATUS_PX && text.length <= STATUS_MAX, `${copy.lang}: ${text}`);
  }
});

const sessionView = {
  turns: 3, turnSteps: 2, streaming: false, rate: 43.1, peakTps: 60.2, avgTps: 45, ttftMs: 2204, elapsedMs: 72_000,
  quotas: [{
    ok: true, label: "DeepSeek", display: { zh: "¥0.61", en: "¥0.61" }, stale: false,
    detail: { zh: "余额 ¥0.61（充值 ¥0.61 · 赠送 ¥0.00）", en: "Balance ¥0.61 (topped up ¥0.61 · granted ¥0.00)" },
  }],
  quotaNote: null,
};
const tokenView = {
  turn: { inputTokens: 7758, outputTokens: 3883, cacheReadTokens: 7000, cacheHitRate: 7000 / 7758 },
  session: { inputTokens: 50_000, outputTokens: 20_000, cacheReadTokens: 45_000, cacheHitRate: 0.9, totalTokens: 70_000 },
};

test("the session card shows turns, steps, rate, timing and the full quota text", () => {
  assert.equal(sessionTooltipText(sessionView, zh), [
    "轮次 3 · 本轮 2 步", "速率 43.1 tok/s · 峰值 60.2 · 均速 45.0", "首字 2.2s · 本轮耗时 1m12s", "DeepSeek 余额 ¥0.61（充值 ¥0.61 · 赠送 ¥0.00）", "", "点击打开用量面板 →",
  ].join("\n"));
  assert.equal(sessionTooltipText(sessionView, en), [
    "Turns 3 · this turn 2 steps", "Rate 43.1 tok/s · peak 60.2", "TTFT 2.2s · turn time 1m12s", "DeepSeek Balance ¥0.61 (topped up ¥0.61 · granted ¥0.00)", "", "Open usage dashboard →",
  ].join("\n"));
  assert.match(sessionTooltipText({ ...sessionView, streaming: true }, zh), /^轮次 3 · 本轮 2 步 · 生成中\n/);
});

test("the session card gives up the long quota text, then the note and legend, before any data row", () => {
  // detail 人为加长到放不下，逼出「长文案 → 短文案」这一级
  const quotas = [{
    ok: true, label: "GLM Coding Plan", display: { zh: "5h余90%", en: "5h 90% left" }, stale: true,
    detail: {
      zh: "5小时窗口 剩余90%（2 小时 13 分钟后重置）· 本周窗口 剩余15%（3 天 2 小时后重置）· 月度窗口 剩余60%（12 天后重置）· 额外说明文字用于测试",
      en: "5-hour window 90% left (resets in 2h 13m) · weekly window 15% left (resets in 3d 2h) · monthly window 60% left · extra text for testing",
    },
  }];
  const wide = { ...sessionView, turns: 12345, turnSteps: 9999, ttftMs: 3_599_000, elapsedMs: 3_599_000, rate: 999.9, peakTps: 999.9, avgTps: 999.9, quotas, quotaNote: null };
  const text = sessionTooltipText(wide, zh);
  assert.ok(text.split("\n").length === 6, text);
  assert.match(text, /\nGLM Coding Plan 5h余90%\* · \*为缓存值\n\n点击打开用量面板 →$/);
});

test("a quota result without detail falls back to its short text", () => {
  const quotas = [{ ok: true, label: "DeepSeek", display: { zh: "¥0.61", en: "¥0.61" } }];
  assert.match(sessionTooltipText({ ...sessionView, quotas }, zh), /\nDeepSeek ¥0\.61\n\n点击打开用量面板 →$/);
});

test("the session card never exceeds 200 characters and keeps its row count while streaming", () => {
  const extreme = {
    turns: 99999, turnSteps: 99999, ttftMs: 3_700_000, elapsedMs: 3_700_000, rate: 999.9, peakTps: 999.9, avgTps: 999.9,
    quotas: [{
      ok: true, label: "GLM Coding Plan", display: { zh: "5h余90%", en: "5h 90% left" }, stale: true,
      detail: { zh: "5小时 剩余90% · 本周 剩余15%", en: "5-hour window 65% left · weekly 15% left" },
    }],
    quotaNote: "当前 provider（new-provider-6）没有额度接口，面板里可查看其它已配置的额度来源与重置时间",
  };
  for (const copy of [zh, en]) {
    const idle = sessionTooltipText({ ...extreme, streaming: false }, copy);
    const busy = sessionTooltipText({ ...extreme, streaming: true }, copy);
    assert.ok(busy.length <= TOOLTIP_MAX && idle.length <= TOOLTIP_MAX, busy);
    assert.equal(busy.split("\n").length, idle.split("\n").length);
    assert.ok(busy.split("\n").length >= 5, busy);
  }
});

test("the token card shows turn and session tokens with the session total", () => {
  assert.equal(tokenTooltipText(tokenView, zh), [
    "本轮 输入 7.8k · 输出 3.9k · 缓存命中 7k（90.2%）", "会话 输入 50k · 输出 20k · 缓存命中 45k（90%）", "会话合计 70k tok", "", "点击打开 Token 面板 →",
  ].join("\n"));
  assert.equal(tokenTooltipText(tokenView, en), [
    "Turn in 7.8k · out 3.9k · cached 7k (90.2%)", "Session in 50k · out 20k · cached 45k (90%)", "Session total 70k tok", "", "Open token dashboard →",
  ].join("\n"));
});

test("the token card falls back to dashes and always fits", () => {
  assert.equal(tokenTooltipText({ turn: null, session: null }, zh), [
    "本轮 输入 — · 输出 — · 缓存命中 —（—%）", "会话 输入 — · 输出 — · 缓存命中 —（—%）", "会话合计 — tok", "", "点击打开 Token 面板 →",
  ].join("\n"));
  const huge = {
    turn: { inputTokens: 123_456_789, outputTokens: 98_765_432, cacheReadTokens: 123_456_789, cacheHitRate: 0.9999 },
    session: { inputTokens: 987_654_321_987, outputTokens: 987_654_321, cacheReadTokens: 987_654_321_987, cacheHitRate: 0.9999, totalTokens: 987_654_321_987 },
  };
  for (const copy of [zh, en]) {
    const text = tokenTooltipText(huge, copy);
    assert.ok(text.length <= TOOLTIP_MAX, text);
    assert.match(text, /^(Turn|本轮) /);
  }
  assert.ok(tokenTooltipText(huge, en).endsWith("\n\nOpen token dashboard →"));
});
