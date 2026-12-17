import assert from "node:assert/strict";
import { test } from "node:test";
import {
  STATUS_MAX, TOOLTIP_MAX, pickCopy, compact, formatRate, formatDuration, formatPercent, sparkBars, statusText, tooltipText,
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
  outputTokens: 3883, reasoningTokens: 2302, cacheHitRate: 0.994,
  quotas: [{ ok: true, label: "DeepSeek", display: { zh: "¥0.61", en: "¥0.61" }, stale: false }],
  quotaNote: null,
};

test("tooltip lays out five fixed rows plus the action line", () => {
  assert.equal(tooltipText(view, zh), [
    "轮次 3 · 本轮 2 段",
    "速率 43.1 tok/s · 峰值 60.2 · 均速 45.0",
    "首字 2.2s · 本轮耗时 1m12s",
    "输出 3.9k tok · 思考 2.3k tok · 缓存命中 99.4%",
    "DeepSeek ¥0.61",
    "",
    "点击打开用量面板 →",
  ].join("\n"));
  assert.equal(tooltipText(view, en), [
    "Turns 3 · this turn 2 seg",
    "Rate 43.1 tok/s · peak 60.2",
    "TTFT 2.2s · turn time 1m12s",
    "Output 3.9k tok · cache 99.4%",
    "DeepSeek ¥0.61",
    "",
    "Open usage dashboard →",
  ].join("\n"));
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
    outputTokens: 1_500_000, reasoningTokens: 1_500_000, cacheHitRate: 0.9999,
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
