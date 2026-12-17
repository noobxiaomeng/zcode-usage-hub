// 槽位文案：状态条 ≤ 40 字符、卡片 ≤ 200 字符（宿主 strict 校验，超限即报错），中英文。
export const STATUS_MAX = 40;
export const TOOLTIP_MAX = 200;

const DASH = "—";
const BARS = "▁▂▃▄▅▆▇█";
const compactNumbers = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });

export function compact(value) {
  return Number.isFinite(value) ? compactNumbers.format(value).replace("K", "k") : String(value);
}

export function formatRate(tokensPerSecond) {
  return !Number.isFinite(tokensPerSecond) ? DASH : tokensPerSecond < 1000 ? tokensPerSecond.toFixed(1) : compact(tokensPerSecond);
}

export function formatDuration(ms) {
  if (!Number.isFinite(ms) || ms < 0) return DASH;
  if (ms < 10_000) return `${(ms / 1000).toFixed(1)}s`;
  if (ms < 60_000) return `${Math.round(ms / 1000)}s`;
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 60) return `${minutes}m${String(Math.round((ms % 60_000) / 1000)).padStart(2, "0")}s`;
  return `${Math.floor(minutes / 60)}h${String(minutes % 60).padStart(2, "0")}m`;
}

export function formatPercent(ratio) {
  if (!Number.isFinite(ratio)) return DASH;
  const text = (Math.min(ratio, 1) * 100).toFixed(1);
  return text.endsWith(".0") ? text.slice(0, -2) : text;
}

export function sparkBars(values) {
  const numbers = values.filter((value) => Number.isFinite(value));
  const min = Math.min(...numbers);
  const max = Math.max(...numbers);
  return values.map((value) => {
    if (!Number.isFinite(value)) return DASH;
    const level = max === min ? BARS.length - 1 : Math.round(((value - min) / (max - min)) * (BARS.length - 1));
    return BARS[level];
  }).join("");
}

// 轮数十万以内显示精确值，超出才紧凑化。
const formatTurns = (turns) => (turns < 100_000 ? String(turns) : compact(turns));

function quotaRow(view, copy) {
  const { lang } = copy;
  const shown = (view.quotas ?? []).filter((quota) => quota?.ok && quota.display?.[lang]);
  if (!shown.length) return view.quotaNote ?? copy.noQuota;
  const text = shown.map((quota) => `${quota.label ? `${quota.label} ` : ""}${quota.display[lang]}${quota.stale ? "*" : ""}`).join(" · ");
  const legend = shown.some((quota) => quota.stale) ? ` · ${copy.staleLegend}` : "";
  return text + legend + (view.quotaNote ? ` · ${view.quotaNote}` : "");
}

const chinese = {
  lang: "zh",
  turnsItem: (turns) => `轮${turns}`,
  ttftItem: (ttft) => `首字${ttft}`,
  noQuota: "额度 —",
  staleLegend: "*为缓存值",
  open: "点击打开用量面板 →",
  rows: (view) => [
    `轮次 ${view.turns} · 本轮 ${view.segments} 段${view.streaming ? " · 生成中" : ""}`,
    `速率 ${formatRate(view.rate)} tok/s · 峰值 ${formatRate(view.peakTps)} · 均速 ${formatRate(view.avgTps)}`,
    `首字 ${formatDuration(view.ttftMs)} · 本轮耗时 ${formatDuration(view.elapsedMs)}`,
    `输出 ${compact(view.outputTokens)} tok · 思考 ${compact(view.reasoningTokens)} tok · 缓存命中 ${formatPercent(view.cacheHitRate)}%`,
    quotaRow(view, chinese),
  ],
};

// 英文更长：布局里静态去掉 Reasoning 与 Avg 两个子项，行数与中文一致。
const english = {
  lang: "en",
  turnsItem: (turns) => `${turns} ${turns === "1" ? "turn" : "turns"}`,
  ttftItem: (ttft) => `TTFT ${ttft}`,
  noQuota: "Quota —",
  staleLegend: "*cached",
  open: "Open usage dashboard →",
  rows: (view) => [
    `Turns ${view.turns} · this turn ${view.segments} seg${view.streaming ? " · generating" : ""}`,
    `Rate ${formatRate(view.rate)} tok/s · peak ${formatRate(view.peakTps)}`,
    `TTFT ${formatDuration(view.ttftMs)} · turn time ${formatDuration(view.elapsedMs)}`,
    `Output ${compact(view.outputTokens)} tok · cache ${formatPercent(view.cacheHitRate)}%`,
    quotaRow(view, english),
  ],
};

export function pickCopy(locale) {
  return /^zh(?:[-_]|$)/i.test(locale ?? "") ? chinese : english;
}

// 状态条：轮数 · 速率 · TTFT · 额度；放不下时按保留优先级从尾部删项。
export function statusText({ turns, rate, ttftMs, quota }, copy) {
  const items = [
    copy.turnsItem(turns == null ? DASH : formatTurns(turns)),
    `${formatRate(rate)}tok/s`,
    copy.ttftItem(formatDuration(ttftMs)),
  ];
  if (quota?.ok && quota.display?.[copy.lang]) items.push(quota.display[copy.lang]);
  let text = items.join(" · ");
  while (text.length > STATUS_MAX && items.length > 1) {
    items.pop();
    text = items.join(" · ");
  }
  return text.length > STATUS_MAX ? `${text.slice(0, STATUS_MAX - 1)}…` : text;
}

// 卡片：五条数据行 + 空行 + 引导行。常规数值全量显示；极端值放不下时先去额度备注，
// 再依次让出输出行、耗时行、速率行（同一语言下常规数值不触发，行数稳定，不会在悬停时长高）。
export function tooltipText(view, copy) {
  const rows = copy.rows(view);
  const bareQuota = quotaRow({ ...view, quotaNote: null }, copy);
  const candidates = [
    rows,
    [...rows.slice(0, 4), bareQuota],
    [rows[0], rows[1], rows[2], bareQuota],
    [rows[0], rows[1], bareQuota],
    [rows[0], bareQuota],
    [rows[0]],
  ];
  for (const lines of candidates) {
    const text = [...lines, "", copy.open].join("\n");
    if (text.length <= TOOLTIP_MAX) return text;
  }
  return [rows[0].slice(0, TOOLTIP_MAX - copy.open.length - 2), "", copy.open].join("\n");
}
