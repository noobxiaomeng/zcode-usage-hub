# zcode-usage-hub

ZCode 桌面端原生插件：在输入框底栏常驻显示当前会话的 **对话轮数 · 生成速率（tok/s）· 首字延迟（TTFT）· 剩余额度**，悬停看详情（含本轮 / 会话的输入、输出、缓存命中 token 数与命中率），点击打开面板，`/usage` 输出文字报告。需 ZCode ≥ 3.18.2（扩展 API 1.4.0）。

A native ZCode Desktop extension that shows the current session's turn count, tok/s, TTFT and remaining quota in the composer status slot, with a hover card (token totals and cache hit rate included), a dashboard view and a `/usage` command.

```
轮3 · 64.2tok/s · 首字2.7s · ¥0.61
```

## 功能

- 底栏状态条：轮数、速率（生成中为实时估算，结束后为该请求的实测值）、TTFT、当前 provider 的额度；放不下时按 轮数 > 速率 > TTFT > 额度 的优先级省略
- 悬停卡片：本轮段数、峰值/均速、耗时、本轮与会话的输入 / 输出 / 缓存命中 token 数及命中率、额度来源；生成过程中行数固定不闪动
- 面板：KPI、本轮明细（输入 / 输出 / 思考 / 缓存命中）与走势、会话累计与合计、额度窗口剩余与重置倒计时、配置表单
- 额度来源：DeepSeek 余额、GLM Coding Plan（5 小时 / 本周）、OpenCode Go（滚动 / 周 / 月），按当前 provider 自动选择，失败时回退上次成功值并标记为缓存值
- 只读：不修改 ZCode 的任何文件；API Key 只在内存里发给对应厂商

## 安装

本仓库根目录即插件市场清单。

**桌面端**：插件市场 → 添加 → 添加插件市场 → 粘贴本仓库地址（或本地克隆目录）→ 在「个人」里找到「用量与额度 / Usage & Quota」→ 安装 → 新建任务使用。

**命令行**：

```bash
node <ZCode 安装目录>/resources/glm/zcode.cjs plugins marketplace add noobxiaomeng/zcode-usage-hub
```

## 配置

设置 → 插件 → zcode-usage-hub：

| 键 | 说明 |
|---|---|
| `bigmodelApiKey` | GLM Coding Plan 额度查询用。ZCode 对该账号走 OAuth、凭据已加密，插件读不到，需手填 API Key；国内站 open.bigmodel.cn 与国际站 api.z.ai 均可，插件按当前账号自动选择站点 |
| `deepseekApiKey` / `opencodeGoApiKey` | 可选；默认自动读取 ZCode 里对应 provider 的明文 Key |
| `dataRoot` | 可选；ZCode 数据根目录，留空自动探测 |

口径与实现细节见 [plugins/zcode-usage-hub/README.md](plugins/zcode-usage-hub/README.md)。

## 开发

无依赖，Node ≥ 22.13（内置 `node:sqlite`）：

```bash
npm test          # 即 node --test tests/*.test.mjs，临时 SQLite 夹具，不读真实数据
```

## 更新记录

- **0.2.0**：悬停卡片、面板与 `/usage` 新增本轮 / 会话的输入、输出、缓存命中 token 总数与命中率；修复进行中轮次耗时冻结、缺失字段被当成 0、时长进位、z.ai 账号查错站点、英文卡片在开始生成时掉行、离开工作台的会话仍被刷新等问题。
- **0.1.0**：首个版本。

## License

MIT
