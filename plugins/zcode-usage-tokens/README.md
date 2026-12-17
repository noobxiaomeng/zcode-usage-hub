# zcode-usage-tokens（Token 用量）

`zcode-usage-hub` 的伴生插件：在 ZCode 桌面端输入框底栏显示 **Token 胶囊**「`6.4M tok · 命中率 99%`」，悬停看本轮 / 会话的 token 明细，点击打开只含 token 的精简面板。需 ZCode ≥ 3.18.2（扩展 API 1.4.0）。

宿主规定每个插件在底栏只能放一个胶囊，所以 token 用量单独做成一个插件，与会话胶囊（`zcode-usage-hub` 提供）并排显示。

## 功能

- **Token 胶囊**：会话总 token（输入 + 输出，紧凑显示）与缓存命中率（取整）。长度按实测字体宽度控制，宿主不会截断；放不下时依次缩短「命中率」为「命中」、去掉总 token 的小数。
- **悬停卡片**：本轮与会话的输入 / 输出 / 缓存命中 token 数及命中率。
- **面板**：输入 / 输出 / 缓存命中 / 命中率四个 KPI，本轮与会话的 token 明细。

## 配置

没有。不需要 API Key，不读 provider 配置，不联网，不写任何文件。

## 数据与口径

- **只读**：usage 库 `~/.zcode/cli/db/db.sqlite`，每次读取单独开只读连接、读完即关。
- **总 token** = 会话内全部已完成主对话请求的 输入 + 输出（不含上下文压缩、标题生成等辅助请求）。
- **命中率** = 缓存读取 token ÷ 输入 token，会话口径。
- 刷新时机：切换会话、每段请求结束、每 20 秒一次。

## 开发

`scripts/` 与 `dashboard/` 是主插件 `zcode-usage-hub` 同名文件的生成副本（插件各自独立安装，不能跨插件引用）。改了主插件的这些文件后在仓库根目录运行 `npm run sync`；`tests/companion-sync.test.mjs` 会检查两边是否一致。

## License

MIT
