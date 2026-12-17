// 槽位文案：状态条 ≤ 40 字符且显示宽度放得下（见 STATUS_PX）、卡片 ≤ 200 字符（宿主 strict 校验，超限即报错），中英文。
export const STATUS_MAX = 40;
export const TOOLTIP_MAX = 200;

const DASH = "—";
const BARS = "▁▂▃▄▅▆▇█";
const compactNumbers = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });
const compactWholeNumbers = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 0 });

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

// 宿主把底栏胶囊限制为「图标 + 单行文字」、整项最宽 160px，文字区约 130px；界面字号默认 14px 时文字是 12px。
// 预算按文字放大到 13px 也不截断来定：130 × 12 / 13 ≈ 120。
export const STATUS_PX = 120;

// Segoe UI 12px 的逐字符实测宽度，单位 0.1px、向上取整，码点 32–126。
const ASCII_WIDTHS = [
  34, 35, 48, 71, 65, 99, 96, 28, 37, 37, 50, 83, 26, 48, 26, 47,
  65, 65, 65, 65, 65, 65, 65, 65, 65, 65, 26, 26, 83, 83, 83, 54, 115,
  78, 69, 75, 85, 61, 59, 83, 86, 32, 43, 70, 57, 108, 90, 91, 68, 91, 72, 64, 63, 83, 75, 113, 71, 67, 69,
  37, 46, 37, 83, 50, 33,
  62, 71, 56, 71, 63, 38, 71, 68, 30, 30, 60, 30, 104, 68, 71, 71, 71, 42, 51, 41, 68, 58, 87, 56, 59, 55,
  37, 29, 37, 83,
];
// 会出现在文案里的少数非 ASCII 符号（同样实测）；汉字、全角标点、箭头及其余未知字符一律按 12px。
const SYMBOL_WIDTHS = new Map([[0x00a5, 65], [0x00b7, 26], [0x2013, 65], [0x2014, 130], [0x2026, 98]]);

// 估算一段文字在底栏里的显示宽度（12px 界面文字下的像素）。只会高估、不会低估。
export function textWidth(text) {
  let total = 0;
  for (const char of String(text)) {
    const code = char.codePointAt(0);
    total += code < 128 ? ASCII_WIDTHS[code - 32] : SYMBOL_WIDTHS.get(code) ?? 121;
  }
  return Math.round(total) / 10;
}

const rateLabel = (rate) => (!Number.isFinite(rate) ? DASH : rate < 10 ? rate.toFixed(1) : rate < 1000 ? String(Math.round(rate)) : compact(rate));
const wholePercent = (ratio) => (Number.isFinite(ratio) ? String(Math.round(Math.min(ratio, 1) * 100)) : DASH);
const compactWhole = (value) => compactWholeNumbers.format(value).replace("K", "k");

// 依次尝试由宽到窄的候选，取第一个放得下的；全放不下就把第一个截到宿主的 40 字符上限。
function fitStatus(candidates) {
  const fits = (text) => textWidth(text) <= STATUS_PX && text.length <= STATUS_MAX;
  return candidates.find(fits) ?? `${candidates[0].slice(0, STATUS_MAX - 1)}…`;
}

// 会话胶囊：轮数、步数（没有就不显示）、速率。
export function sessionStatusText({ turns, steps, rate }, copy) {
  return fitStatus(copy.sessionCandidates({
    turns: turns == null ? DASH : formatTurns(turns),
    steps: Number.isFinite(steps) && steps > 0 ? String(steps) : null,
    rate: rateLabel(rate),
  }));
}

// Token 胶囊：会话总 token（输入 + 输出）与缓存命中率；没有已完成请求时显示占位。
export function tokenStatusText({ totalTokens, cacheHitRate }, copy) {
  if (totalTokens == null) return copy.noTokens;
  return fitStatus(copy.tokenCandidates({ total: compact(totalTokens), shortTotal: compactWhole(totalTokens), hit: wholePercent(cacheHitRate) }));
}

// 备注与 stale 图例是可以让出的装饰：放不下时先去备注、再去图例（数值上的 * 保留）。detail 取带全部窗口的长文案。
function quotaRow(view, copy, { detail = false, note = true, legend = true } = {}) {
  const { lang } = copy;
  const shown = (view.quotas ?? []).filter((quota) => quota?.ok && quota.display?.[lang]);
  const remark = note && view.quotaNote ? view.quotaNote : null;
  if (!shown.length) return remark ?? copy.noQuota;
  const text = shown.map((quota) => `${quota.label ? `${quota.label} ` : ""}${detail ? quota.detail?.[lang] ?? quota.display[lang] : quota.display[lang]}${quota.stale ? "*" : ""}`).join(" · ");
  const key = legend && shown.some((quota) => quota.stale) ? ` · ${copy.staleLegend}` : "";
  return text + key + (remark ? ` · ${remark}` : "");
}

// 缓存命中：命中（缓存读取）token 数占输入 token 的比例。
const count = (value) => (Number.isFinite(value) ? compact(value) : DASH);
const hitRate = (value) => `${formatPercent(value)}%`;

const chinese = {
  lang: "zh",
  turnsItem: (turns) => `轮${turns}`,
  sessionCandidates: ({ turns, steps, rate }) => [
    `${turns} 轮${steps ? ` ${steps} 步` : ""} · ${rate} tok/s`,
    ...(steps ? [`${turns}轮${steps}步 · ${rate}tok/s`] : []),
    `${turns} 轮 · ${rate} tok/s`,
    `${rate} tok/s`,
  ],
  tokenCandidates: ({ total, shortTotal, hit }) => [
    `${total} tok · 命中率 ${hit}%`, `${total} tok · 命中 ${hit}%`, `${shortTotal} tok · 命中 ${hit}%`, `${total} tok`,
  ],
  noTokens: "— tok · 命中率 —%",
  ttftItem: (ttft) => `首字${ttft}`,
  noQuota: "额度 —",
  staleLegend: "*为缓存值",
  open: "点击打开用量面板 →",
  openTokens: "点击打开 Token 面板 →",
  sessionRows: (view) => [
    `轮次 ${view.turns} · 本轮 ${view.turnSteps} 步${view.streaming ? " · 生成中" : ""}`,
    `速率 ${formatRate(view.rate)} tok/s · 峰值 ${formatRate(view.peakTps)} · 均速 ${formatRate(view.avgTps)}`,
    `首字 ${formatDuration(view.ttftMs)} · 本轮耗时 ${formatDuration(view.elapsedMs)}`,
    quotaRow(view, chinese, { detail: true }),
  ],
  tokenRows: (view) => [
    `本轮 输入 ${count(view.turn?.inputTokens)} · 输出 ${count(view.turn?.outputTokens)} · 缓存命中 ${count(view.turn?.cacheReadTokens)}（${hitRate(view.turn?.cacheHitRate)}）`,
    `会话 输入 ${count(view.session?.inputTokens)} · 输出 ${count(view.session?.outputTokens)} · 缓存命中 ${count(view.session?.cacheReadTokens)}（${hitRate(view.session?.cacheHitRate)}）`,
    `会话合计 ${count(view.session?.totalTokens)} tok`,
  ],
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
  sessionCandidates: ({ turns, steps, rate }) => {
    const word = turns === "1" ? "turn" : "turns";
    return [
      `${turns} ${word}${steps ? ` ${steps} steps` : ""} · ${rate} tok/s`,
      ...(steps ? [`${turns} ${word} ${steps} steps · ${rate}tok/s`] : []),
      `${turns} ${word} · ${rate} tok/s`,
      `${rate} tok/s`,
    ];
  },
  tokenCandidates: ({ total, hit }) => [`${total} tok · ${hit}% hit`, `${total} tok`],
  noTokens: "— tok · —% hit",
  ttftItem: (ttft) => `TTFT ${ttft}`,
  noQuota: "Quota —",
  staleLegend: "*cached",
  open: "Open usage dashboard →",
  openTokens: "Open token dashboard →",
  sessionRows: (view) => [
    `Turns ${view.turns} · this turn ${view.turnSteps} steps${view.streaming ? " · generating" : ""}`,
    `Rate ${formatRate(view.rate)} tok/s · peak ${formatRate(view.peakTps)}`,
    `TTFT ${formatDuration(view.ttftMs)} · turn time ${formatDuration(view.elapsedMs)}`,
    quotaRow(view, english, { detail: true }),
  ],
  tokenRows: (view) => [
    `Turn in ${count(view.turn?.inputTokens)} · out ${count(view.turn?.outputTokens)} · cached ${count(view.turn?.cacheReadTokens)} (${hitRate(view.turn?.cacheHitRate)})`,
    `Session in ${count(view.session?.inputTokens)} · out ${count(view.session?.outputTokens)} · cached ${count(view.session?.cacheReadTokens)} (${hitRate(view.session?.cacheHitRate)})`,
    `Session total ${count(view.session?.totalTokens)} tok`,
  ],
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

const fitsCard = (lines, open) => [...lines, "", open].join("\n").length <= TOOLTIP_MAX;

// 卡片 = 数据行 + 空行 + 引导行：候选拿到第一个放得下的布局，都不行就把标题截到刚好放得下。
function composeCard(layouts, headline, open) {
  const chosen = layouts.find((lines) => fitsCard(lines, open)) ?? [headline.slice(0, TOOLTIP_MAX - open.length - 2)];
  return [...chosen, "", open].join("\n");
}

// 会话卡片：轮次 / 本轮步数、速率、首字 / 耗时、额度。让出顺序：额度长文案 → 短文案 → 去备注 → 去 stale 图例 →
// 自下而上让出数据行（额度行保留）。容量按「生成中」这个最长的标题来判断，悬停期间开始生成时行数不变。
export function sessionTooltipText(view, copy) {
  const layouts = (current) => {
    const rows = copy.sessionRows(current);
    const head = rows.slice(0, -1);
    const ladder = [rows, [...head, quotaRow(current, copy)], [...head, quotaRow(current, copy, { note: false })]];
    const bare = quotaRow(current, copy, { note: false, legend: false });
    for (let kept = head.length; kept >= 0; kept--) ladder.push([...head.slice(0, kept), bare]);
    return ladder;
  };
  const index = layouts({ ...view, streaming: true }).findIndex((lines) => fitsCard(lines, copy.open));
  return composeCard(index < 0 ? [] : [layouts(view)[index]], copy.sessionRows(view)[0], copy.open);
}

// Token 卡片：本轮、会话、会话合计；放不下时自下而上让出行。
export function tokenTooltipText(view, copy) {
  const rows = copy.tokenRows(view);
  const ladder = rows.map((_, kept) => rows.slice(0, kept + 1)).reverse();
  return composeCard(ladder, rows[0], copy.openTokens);
}
