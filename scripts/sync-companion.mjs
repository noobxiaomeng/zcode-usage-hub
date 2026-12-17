// 把主插件里与伴生插件共享的文件复制过去。插件各自独立安装、不能跨插件 import，所以伴生插件留一份生成副本。
// 改了主插件的这些文件后运行: node scripts/sync-companion.mjs        （tests/companion-sync.test.mjs 会检查是否同步）
//   --check   只比对不写，有不同则退出码 1
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const SHARED = ["scripts/db.mjs", "scripts/stats.mjs", "scripts/format.mjs", "dashboard/index.html"];
const checkOnly = process.argv.includes("--check");

let stale = 0;
for (const file of SHARED) {
  const content = readFileSync(join(root, "plugins/zcode-usage-hub", file));
  const target = join(root, "plugins/zcode-usage-tokens", file);
  let same = false;
  try {
    same = readFileSync(target).equals(content);
  } catch {
    // 副本还不存在
  }
  if (same) continue;
  stale++;
  console.log(`${checkOnly ? "out of sync" : "synced"}: ${file}`);
  if (!checkOnly) {
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, content);
  }
}
if (stale && checkOnly) {
  console.error(`${stale} file(s) differ; run: node scripts/sync-companion.mjs`);
  process.exit(1);
}
console.log(`in sync (${SHARED.length - stale}/${SHARED.length} files were already identical)`);
