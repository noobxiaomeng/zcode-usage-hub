import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const repoRoot = fileURLToPath(new URL("..", import.meta.url));

// 伴生插件里的 db / stats / format / dashboard 是主插件的生成副本：改了主插件必须跑一次同步脚本。
test("the companion's shared files are byte-identical copies of the main plugin's", () => {
  const result = spawnSync(process.execPath, ["scripts/sync-companion.mjs", "--check"], { cwd: repoRoot, encoding: "utf8" });
  assert.equal(result.status, 0, (result.stdout + result.stderr).trim());
  assert.match(result.stdout, /in sync/);
});

test("the sync script rewrites a drifted copy and then reports in sync", () => {
  const target = fileURLToPath(new URL("../plugins/zcode-usage-tokens/scripts/format.mjs", import.meta.url));
  const original = readFileSync(target);
  try {
    writeFileSync(target, `${original}\n// drift\n`);
    const drifted = spawnSync(process.execPath, ["scripts/sync-companion.mjs", "--check"], { cwd: repoRoot, encoding: "utf8" });
    assert.equal(drifted.status, 1, "副本被改过后 --check 必须失败");
    const synced = spawnSync(process.execPath, ["scripts/sync-companion.mjs"], { cwd: repoRoot, encoding: "utf8" });
    assert.equal(synced.status, 0, synced.stderr);
    assert.ok(readFileSync(target).equals(original), "同步后应与主插件逐字节一致");
  } finally {
    writeFileSync(target, original);
  }
});
