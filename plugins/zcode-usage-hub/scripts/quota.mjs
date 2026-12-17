// 额度编排：按 provider 选源、TTL 缓存、并发合并、失败回退上次成功值（标 stale）。错误只带类别码，不带密钥或 URL。
import { classifyProvider } from "./credentials.mjs";
import deepseek from "./providers/deepseek.mjs";
import glmPlan from "./providers/glm-plan.mjs";
import opencodeGo from "./providers/opencode-go.mjs";
import { failResult } from "./providers/result.mjs";

export const providers = [deepseek, glmPlan, opencodeGo];

const usableKey = (value) => (typeof value === "string" && value.trim() && !value.startsWith("enc:") ? value.trim() : null);

export function createQuotaService({ fetch: fetchImpl = globalThis.fetch, now = Date.now, storage = null, timeoutMs = 10_000, log = () => {} } = {}) {
  const byId = new Map(providers.map((provider) => [provider.id, provider]));
  const keys = new Map(); // source id → 明文 key（只在内存）
  const hints = new Map(); // source id → { baseUrl }，用于选国际站端点
  const lastGood = new Map(); // source id → 最近一次成功结果
  const latest = new Map(); // source id → 最近一次返回的结果（含失败 / stale）
  const inFlight = new Map(); // source id → 进行中的请求
  let rules = new Map();

  let saved = null;
  try {
    saved = storage?.load();
  } catch (error) {
    log(error);
  }
  for (const [id, result] of Object.entries(saved ?? {})) {
    if (result?.ok && byId.has(id)) lastGood.set(id, result);
  }

  function persist() {
    try {
      storage?.save(Object.fromEntries(lastGood));
    } catch (error) {
      log(error);
    }
  }

  async function request(provider, key, account) {
    let response;
    try {
      response = await fetchImpl(provider.url({ ...hints.get(provider.id), ...account }), { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(timeoutMs) });
    } catch (error) {
      throw new Error(error?.name === "TimeoutError" || error?.name === "AbortError" ? "timeout" : "network");
    }
    if (!response.ok) throw new Error(`http-${response.status}`);
    let json;
    try {
      json = await response.json();
    } catch {
      throw new Error("parse");
    }
    const result = provider.parse(json, { fetchedAt: now() });
    if (!result) throw new Error("parse");
    return result;
  }

  async function refreshOne(id, account = {}) {
    const provider = byId.get(id);
    const good = lastGood.get(id);
    if (good && now() - good.fetchedAt < provider.ttlMs) {
      latest.set(id, good);
      return good;
    }
    const key = keys.get(id);
    if (!key) return latest.set(id, failResult(provider, "no-key", now())).get(id);
    if (!inFlight.has(id)) {
      inFlight.set(id, request(provider, key, account).then(
        (result) => { lastGood.set(id, result); persist(); return result; },
        // 失败回退上次成功值并标 stale；从未成功过才返回失败。
        (error) => (good ? { ...good, stale: true } : failResult(provider, error.message, now())),
      ).finally(() => inFlight.delete(id)));
    }
    const result = await inFlight.get(id);
    latest.set(id, result);
    return result;
  }

  return {
    // values 来自插件设置（手动 key 优先），rules 来自 provider_config.json。
    configure({ values = {}, rules: nextRules = new Map() } = {}) {
      rules = nextRules;
      for (const provider of providers) {
        let key = usableKey(values[provider.settingsKey]);
        let hint = null;
        for (const rule of rules.values()) {
          if (classifyProvider(rule.providerId, rules, providers)?.provider !== provider) continue;
          hint ??= { baseUrl: rule.baseUrl };
          key ??= rule.apiKey;
        }
        if (key) keys.set(provider.id, key);
        else keys.delete(provider.id);
        hints.set(provider.id, hint ?? {});
      }
    },
    sourceFor: (providerId) => classifyProvider(providerId, rules, providers)?.provider ?? null,
    // 返回给定来源的最新结果；按 TTL 决定是否真的发请求。
    // providerId 是当前会话的 provider：同一来源的不同账号要打不同端点（如 z.ai 国际站）。
    refresh: (sourceIds, { providerId } = {}) => {
      const source = providerId ? classifyProvider(providerId, rules, providers)?.provider : null;
      return Promise.all([...new Set(sourceIds)].filter((id) => byId.has(id)).map((id) => refreshOne(id, source?.id === id ? { providerId } : {})));
    },
    // 有 key 或有历史值的来源（面板应展示的全部）。
    withKeys: () => providers.map((provider) => provider.id).filter((id) => keys.has(id) || lastGood.has(id)),
    all: () => providers.map((provider) => latest.get(provider.id)).filter(Boolean),
    current: (providerId) => {
      const provider = classifyProvider(providerId, rules, providers)?.provider;
      return provider ? latest.get(provider.id) : undefined;
    },
  };
}
