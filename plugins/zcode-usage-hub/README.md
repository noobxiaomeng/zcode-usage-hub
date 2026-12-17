# zcode-usage-hub（用量与额度）

在 ZCode 桌面端输入框底栏常驻显示当前会话的 **对话轮数 · 生成速率（tok/s）· 首字延迟（TTFT）· 剩余额度**；悬停查看详情卡片，点击打开面板，`/usage` 输出文字报告。需 ZCode ≥ 3.18.2（扩展 API 1.4.0）。

```
轮3 · 64.2tok/s · 首字2.7s · ¥0.61
```

## 功能

- **底栏状态条**：轮数、最近一段有效速率（生成中为实时估算）、TTFT、当前 provider 对应的额度；放不下时按 轮数 > 速率 > TTFT > 额度 的优先级省略。
- **悬停卡片**：本轮段数、峰值/均速、本轮耗时、输出/思考 token、缓存命中率、额度来源；生成过程中行数固定，不会闪动。
- **面板**：KPI、本轮明细与走势、会话累计、各额度窗口的剩余比例与重置倒计时、配置表单（可直接保存 API Key）。
- **`/usage`**：当前会话的文字报告。
- **额度来源**：DeepSeek 余额、GLM Coding Plan（5 小时 / 本周窗口）、OpenCode Go（滚动 / 周 / 月）；按当前 provider 自动选择，失败时回退上次成功值并标记为缓存值。

## 配置（设置 → 插件 → zcode-usage-hub）

| 键 | 说明 |
|---|---|
| `bigmodelApiKey` | GLM Coding Plan 额度查询用。ZCode 对该账号走 OAuth、凭据已加密，插件读不到，必须手填 open.bigmodel.cn（国际站 api.z.ai）的 API Key |
| `deepseekApiKey` / `opencodeGoApiKey` | 可选；默认自动读取 ZCode 里对应 provider 的明文 Key |
| `dataRoot` | 可选；ZCode 数据根目录（其下有 `.zcode/v2/provider_config.json`），留空自动探测 |

## 数据与口径

- **只读**：usage 库 `~/.zcode/cli/db/db.sqlite`（每次读取单独开只读连接、读完即关）；额度接口只发 GET。不修改 ZCode 的任何文件。
- **轮数** = 已结束的轮（`turn_usage`）+ 晚于最后一轮的用户消息数（进行中/排队中的轮）。`turn_usage` 在轮次结束时才落库，单用它会恒少一轮。
- **段速率** = 输出 token ÷ 净生成耗时（不含首字等待）；短于 200ms 的请求不计速率。
- **缓存命中率** = 缓存读取 token ÷ 输入 token。
- **额度百分比**为剩余比例，多窗口取最紧的一个作短文案。

## 隐私

- API Key 只在内存里发给对应厂商的接口；不写日志、不写入缓存文件、不在界面回显（最多末 4 位）。
- 落盘的只有 `<插件数据目录>/quota-cache.json`：最近一次成功的额度结果，用于重启后先显示旧值。

## 开发

单测在工作区根目录：`node --test tests/*.test.mjs`（临时 SQLite 夹具，不读真实数据）。

## License

MIT
