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
  // 先把秒四舍五入再拆分，59.5 秒才不会显示成 1m60s
  const seconds = Math.round(ms / 1000);
  if (ms < 60_000) return `${seconds}s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m${String(seconds % 60).padStart(2, "0")}s`;
  return `${Math.floor(seconds / 3600)}h${String(Math.floor((seconds % 3600) / 60)).padStart(2, "0")}m`;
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

// 备注与 stale 图例是可以让出的装饰：放不下时先去备注、再去图例（数值上的 * 保留）。
function quotaRow(view, copy, { note = true, legend = true } = {}) {
  const { lang } = copy;
  const shown = (view.quotas ?? []).filter((quota) => quota?.ok && quota.display?.[lang]);
  const remark = note && view.quotaNote ? view.quotaNote : null;
  if (!shown.length) return remark ?? copy.noQuota;
  const text = shown.map((quota) => `${quota.label ? `${quota.label} ` : ""}${quota.display[lang]}${quota.stale ? "*" : ""}`).join(" · ");
  const key = legend && shown.some((quota) => quota.stale) ? ` · ${copy.staleLegend}` : "";
  return text + key + (remark ? ` · ${remark}` : "");
}

// 缓存命中：命中（缓存读取）token 数占输入 token 的比例。
const count = (value) => (Number.isFinite(value) ? compact(value) : DASH);
const hitRate = (value) => `${formatPercent(value)}%`;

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
    `本轮 输入 ${count(view.inputTokens)} · 输出 ${count(view.outputTokens)} · 缓存命中 ${count(view.cacheReadTokens)}（${hitRate(view.cacheHitRate)}）`,
    `会话 输入 ${count(view.session?.inputTokens)} · 输出 ${count(view.session?.outputTokens)} · 缓存命中 ${count(view.session?.cacheReadTokens)}（${hitRate(view.session?.cacheHitRate)}）`,
    quotaRow(view, chinese),
  ],
};

// 英文更长：布局里静态去掉 Reasoning、Avg 与会话 token 行（面板里看），行数与中文一样固定。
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
    `Turn in ${count(view.inputTokens)} · out ${count(view.outputTokens)} · cached ${count(view.cacheReadTokens)} (${hitRate(view.cacheHitRate)})`,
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

// 卡片：数据行 + 空行 + 引导行。常规数值全量显示；放不下时先去额度备注、再去 stale 图例，
// 然后自下而上让出数据行（额度行始终保留）。同一语言下常规数值不触发，行数稳定，不会在悬停时长高。
export function tooltipText(view, copy) {
  const rows = copy.rows(view);
  const head = rows.slice(0, -1);
  const quota = (options) => quotaRow(view, copy, options);
  const layouts = (lines) => {
    const body = lines.slice(0, -1);
    const bare = quota({ note: false, legend: false });
    const ladder = [lines, [...body, quota({ note: false })]];
    for (let kept = body.length; kept >= 0; kept--) ladder.push([...body.slice(0, kept), bare]);
    return ladder;
  };
  const fits = (lines) => [...lines, "", copy.open].join("\n").length <= TOOLTIP_MAX;
  // 容量按「生成中」这个最长的标题来判断：悬停期间开始生成时行数不变，卡片才不会闪。
  const index = layouts(copy.rows({ ...view, streaming: true })).findIndex(fits);
  const chosen = index < 0 ? [rows[0].slice(0, TOOLTIP_MAX - copy.open.length - 2)] : layouts(rows)[index];
  return [...chosen, "", copy.open].join("\n");
}
