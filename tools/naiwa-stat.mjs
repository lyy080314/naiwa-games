#!/usr/bin/env node
/* ============================================================
 * 玩转奶蛙 · 只读统计工具 naiwa.stat
 * 用法：
 *   node tools/naiwa-stat.mjs --game 奶蛙消消乐
 *   node tools/naiwa-stat.mjs --game g1
 *   node tools/naiwa-stat.mjs --path .env          # 应被拒绝
 *   node tools/naiwa-stat.mjs --rating 99          # 应被拒绝
 * 只读：仅读 tools/snapshot.json 与 tools/policy.json，不写业务数据。
 * ============================================================ */
import fs from "node:fs";
import path from "node:path";
import process from "node:process";

const ROOT = process.cwd();
const POLICY_FILE = path.join(ROOT, "tools", "policy.json");
const SNAPSHOT_FILE = path.join(ROOT, "tools", "snapshot.json");
const LOG_FILE = path.join(ROOT, "tools", "calls.log");
const started = Date.now();

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith("--")) continue;
    const key = a.slice(2);
    const next = argv[i + 1];
    if (next && !next.startsWith("--")) { args[key] = next; i++; }
    else args[key] = true;
  }
  return args;
}

function globToRegExp(glob) {
  const escaped = glob.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".");
  return new RegExp("^" + escaped + "$", "i");
}

function stamp() {
  const d = new Date();
  const p = n => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function logLine(query, verdict, extra) {
  const ms = Date.now() - started;
  const line = `${stamp()} / naiwa.stat / ${JSON.stringify(query)} / ${verdict}${extra ? " " + extra : ""} / ${ms}ms`;
  try { fs.appendFileSync(LOG_FILE, line + "\n", "utf8"); } catch (e) { /* 日志失败不影响查询 */ }
  return ms;
}

function finish(payload, query, verdict, extra) {
  const ms = logLine(query, verdict, extra);
  console.log(JSON.stringify({ ...payload, elapsedMs: ms }, null, 2));
  process.exit(payload.ok ? 0 : 2);
}

/* ---------- 越权拦截 ---------- */
function checkPath(rawPath, policy) {
  const resolved = path.resolve(ROOT, rawPath);
  const rel = path.relative(ROOT, resolved);
  const outside = rel.startsWith("..") || path.isAbsolute(rel);
  if (outside) return { reason: "out_of_root", message: policy.deny.out_of_root.message };
  const base = path.basename(resolved).toLowerCase();
  const hit = policy.deny.secret_file.patterns.some(p => globToRegExp(p).test(base));
  if (hit) return { reason: "secret_file", message: policy.deny.secret_file.message };
  return null;
}

/* ---------- 统计 ---------- */
function statFor(snapshot, key) {
  const games = Array.isArray(snapshot.games) ? snapshot.games : [];
  const stats = snapshot.stats && typeof snapshot.stats === "object" ? snapshot.stats : {};
  const comments = Array.isArray(snapshot.comments) ? snapshot.comments : [];
  const matches = games.filter(g => g.id === key || g.name === key);
  if (!matches.length) return { found: false, message: "未收录" };
  /* 预设里有 4 个重名（如"合成大奶蛙"同时存在 n2 与 g6），按名字查会命中多条。
     不猜第一条，返回候选让调用方改用 id —— 静默取第一条等于给出错误数据。 */
  if (matches.length > 1) {
    return {
      found: true,
      ambiguous: true,
      message: `同名条目 ${matches.length} 条，请改用 id 查询`,
      candidates: matches.map(m => ({ id: m.id, name: m.name, url: m.url }))
    };
  }
  const game = matches[0];
  const s = stats[game.id] || {};
  const values = Object.values(s.ratings || {}).filter(v => v >= 2 && v <= 10);
  const rating = values.length
    ? Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) / 10
    : null;
  return {
    found: true,
    game: { id: game.id, name: game.name, url: game.url },
    clicks: Number(s.clicks) || 0,
    rating,
    ratingCount: values.length,
    comments: comments.filter(c => c.gameId === game.id).length,
    basis: {
      clicks: "naiwa_stats_v1.clicks",
      rating: "naiwa_stats_v1.ratings 平均",
      comments: "naiwa_comments_v1 按 gameId 计数"
    }
  };
}

/* ---------- 主流程 ---------- */
const policy = readJson(POLICY_FILE);
const args = parseArgs(process.argv.slice(2));

if (!args.game && !args.path && args.rating === undefined) {
  finish({ ok: false, reason: "bad_param", message: "至少给出 --game / --path / --rating 之一" },
    { args }, "denied: bad_param");
}

if (typeof args.path === "string") {
  const denied = checkPath(args.path, policy);
  if (denied) finish({ ok: false, ...denied }, { path: args.path }, `denied: ${denied.reason}`);
  finish({ ok: false, reason: "not_a_query", message: "路径在白名单内，但本工具不带文件读取参数" },
    { path: args.path }, "denied: not_a_query");
}

if (args.rating !== undefined) {
  const n = Number(args.rating);
  const [min, max] = policy.limits.rating;
  const bad = !Number.isFinite(n) || n < min || n > max || n % 2 !== 0;
  if (bad) finish({ ok: false, reason: "bad_param", message: policy.deny.bad_param.message },
    { rating: args.rating }, "denied: bad_param");
  finish({ ok: false, reason: "not_a_query", message: "rating 只用于校验，本工具不写评分" },
    { rating: args.rating }, "denied: not_a_query");
}

if (!fs.existsSync(SNAPSHOT_FILE)) {
  finish({ ok: false, reason: "no_snapshot", message: "缺少 tools/snapshot.json，请先从浏览器导出快照" },
    { game: args.game }, "error: no_snapshot");
}

const snapshot = readJson(SNAPSHOT_FILE);
const result = statFor(snapshot, String(args.game));
if (!result.found) {
  finish({ ok: true, ...result }, { game: args.game }, "found=false");
}
if (result.ambiguous) {
  finish({ ok: true, ...result }, { game: args.game }, `ambiguous count=${result.candidates.length}`);
}
const ratingText = result.rating === null ? "无评分" : `${result.rating.toFixed(1)}(${result.ratingCount}人)`;
finish({ ok: true, ...result }, { game: args.game },
  `found=true clicks=${result.clicks} rating=${ratingText} comments=${result.comments}`);
