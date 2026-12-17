// 只读访问 ZCode usage 库：定位路径、打开连接、带索引提示的语句准备。
import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";

// model_usage 带 query_source 谓词时 SQLite 会误选 query_source 索引做全表扫描，必须显式走会话索引。
export const USAGE_INDEX = "model_usage_session_turn_idx";

export function defaultDbPath() {
  return process.env.ZCODE_USAGE_DB || path.join(os.homedir(), ".zcode", "cli", "db", "db.sqlite");
}

// 文件不存在、运行时没有 node:sqlite 或打开失败都返回 null，由调用方降级显示。
export async function openUsageDb(dbPath = defaultDbPath()) {
  if (!existsSync(dbPath)) return null;
  try {
    const { DatabaseSync } = await import("node:sqlite");
    return new DatabaseSync(dbPath, { readOnly: true });
  } catch {
    return null;
  }
}

// 旧版库没有会话索引时退回无提示写法，其余错误原样抛出。
export function prepare(db, sql) {
  try {
    return db.prepare(sql);
  } catch (error) {
    if (String(error?.message).includes(USAGE_INDEX)) return db.prepare(sql.split(`INDEXED BY ${USAGE_INDEX}`).join(""));
    throw error;
  }
}
