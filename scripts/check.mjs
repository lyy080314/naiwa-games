#!/usr/bin/env node
/* ============================================================
 * 玩转奶蛙 · 质量门禁
 * 用法：
 *   node scripts/check.mjs            # 全量：检查工作区所有改动 + 未跟踪文件
 *   node scripts/check.mjs --staged   # 只检查已暂存内容（提交前钩子用）
 * 退出码：0 全部通过；1 有未通过项。
 * 检查项对应 AGENTS.md 的 R1–R9，改规则时同步改这里。
 * ============================================================ */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const MODE = process.argv.includes("--staged") ? "staged" : "all";

/* ---------- 规则配置（与 AGENTS.md 对应） ---------- */
const ALLOW_PREFIX = [
  "index.html", "health.html", "test-run.html", "contract-test.html", "CONTEXT.md", "AGENTS.md", "README.md", ".gitignore",
  "css/", "js/", "games/", "docs/", "tools/", "assets/", "scripts/", ".githooks/"
];
const DENY = [
  { match: p => p.startsWith("dist/"), why: "dist/ 是部署副本，改它等于改影子" },
  { match: p => p.startsWith("node_modules/"), why: "依赖目录不入库" },
  { match: p => p.startsWith(".git/"), why: "仓库内部文件" },
  { match: p => /(^|\/)\.env(\.|$)/.test(p), why: ".env 不入库" },
  { match: p => /\.(zip|pem|key)$/i.test(p), why: "打包产物与密钥文件不入库" }
];
const SECRET_PATTERNS = [
  /(password|passwd|pwd|secret|token|api[_-]?key)\s*[:=]\s*["'][^"']{6,}["']/i,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/
];
const SECRET_EXEMPT = ["js/config.js"];          // 登记在案的已知债务
const TEST_PAGES = ["test-run.html", "contract-test.html"];
const MAX_FILES = 5;
const MAX_LINES = 300;

/* ---------- 工具 ---------- */
const sh = (cmd, args) => execFileSync(cmd, args, { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
const read = f => fs.readFileSync(path.join(ROOT, f), "utf8");
const exists = f => fs.existsSync(path.join(ROOT, f));
const countOk = t => (t.match(/\bok\(/g) || []).length;

const out = [];
const bad = [];
function report(id, name, ok, detail) {
  out.push(`${ok ? "PASS" : "FAIL"} [${id}] ${name}${detail ? " —— " + detail : ""}`);
  if (!ok) bad.push(`[${id}] ${name}：${detail}`);
}

/* ---------- 改动清单 ---------- */
function changedFiles() {
  if (MODE === "staged") {
    return sh("git", ["diff", "--cached", "--name-only", "--diff-filter=ACMR"]).split("\n").filter(Boolean);
  }
  const tracked = sh("git", ["diff", "HEAD", "--name-only", "--diff-filter=ACMR"]).split("\n").filter(Boolean);
  const untracked = sh("git", ["ls-files", "--others", "--exclude-standard"]).split("\n").filter(Boolean);
  return [...new Set([...tracked, ...untracked])].sort();
}

const files = changedFiles();

/* ---------- C1 路径白名单 / 禁止路径 ---------- */
{
  const denyHit = files.filter(f => DENY.some(d => d.match(f)));
  const outside = files.filter(f => !ALLOW_PREFIX.some(p => f === p || f.startsWith(p)));
  if (denyHit.length) {
    const d = DENY.find(x => x.match(denyHit[0]));
    report("C1", "路径白名单", false, `${denyHit[0]} 命中禁令：${d.why}`);
  } else if (outside.length) {
    report("C1", "路径白名单", false, `以下路径不在允许范围：${outside.join(",")}`);
  } else {
    report("C1", "路径白名单", true, `${files.length} 个文件均在允许范围`);
  }
}

/* ---------- C2 密钥扫描（只看新增行） ---------- */
{
  const hits = [];
  let diff = "";
  try { diff = MODE === "staged" ? sh("git", ["diff", "--cached", "-U0"]) : sh("git", ["diff", "HEAD", "-U0"]); } catch (e) { diff = ""; }
  let cur = "";
  for (const line of diff.split("\n")) {
    if (line.startsWith("+++ b/")) { cur = line.slice(6).trim(); continue; }
    if (!line.startsWith("+") || line.startsWith("+++")) continue;
    if (SECRET_EXEMPT.includes(cur)) continue;
    if (SECRET_PATTERNS.some(re => re.test(line))) hits.push(`${cur}: ${line.slice(1, 80).trim()}`);
  }
  if (MODE === "all") {
    const untracked = sh("git", ["ls-files", "--others", "--exclude-standard"]).split("\n").filter(Boolean);
    for (const f of untracked) {
      if (SECRET_EXEMPT.includes(f) || !exists(f)) continue;
      if (!/\.(js|mjs|json|html|md)$/i.test(f)) continue;
      read(f).split("\n").forEach((line, i) => {
        if (SECRET_PATTERNS.some(re => re.test(line))) hits.push(`${f}:${i + 1}: ${line.trim().slice(0, 80)}`);
      });
    }
  }
  report("C2", "密钥扫描", hits.length === 0, hits.length ? `发现 ${hits.length} 处疑似密钥：${hits[0]}` : "新增行无明文口令/令牌/私钥");
}

/* ---------- C3 断言只增不减 ---------- */
{
  const notes = [];
  let ok = true;
  for (const f of TEST_PAGES) {
    if (!files.includes(f) || !exists(f)) { notes.push(`${f} 未改动`); continue; }
    let base = 0;
    try { base = countOk(sh("git", ["show", `HEAD:${f}`])); } catch (e) { base = 0; }
    const now = countOk(read(f));
    if (now < base) { ok = false; notes.push(`${f} 断言由 ${base} 减到 ${now}`); }
    else notes.push(`${f} ${now} ≥ ${base}`);
  }
  report("C3", "断言只增不减", ok, notes.join("；"));
}

/* ---------- C4 语法 ---------- */
{
  const jsFiles = files.filter(f => /\.m?js$/.test(f) && exists(f));
  const errors = [];
  for (const f of jsFiles) {
    try { sh("node", ["--check", f]); } catch (e) { errors.push(`${f}: ${String(e.stderr || e.message).split("\n")[0]}`); }
  }
  report("C4", "语法检查", errors.length === 0, errors.length ? errors[0] : `${jsFiles.length} 个 JS 文件通过 node --check`);
}

/* ---------- C5 版本一致 ---------- */
{
  const apiVer = (read("docs/api.md").match(/约定\s*(v\d+\.\d+)/) || [])[1];
  const ctx = exists("CONTEXT.md") ? read("CONTEXT.md") : "";
  const ct = exists("contract-test.html") ? read("contract-test.html") : "";
  const miss = [];
  if (!apiVer) miss.push("docs/api.md 未写版本号");
  if (apiVer && !ctx.includes(apiVer)) miss.push(`CONTEXT.md 未出现 ${apiVer}`);
  if (apiVer && !ct.includes(apiVer)) miss.push(`contract-test.html 未声明 ${apiVer}`);
  report("C5", "版本一致", miss.length === 0, miss.length ? miss.join("；") : `api.md / CONTEXT.md / contract-test.html 均为 ${apiVer}`);
}

/* ---------- C6 工具改动必须带边界或文档 ---------- */
{
  const toolChanged = files.some(f => f.startsWith("tools/") && /\.(mjs|js)$/.test(f));
  if (!toolChanged) report("C6", "工具联动", true, "本次未改 tools/ 实现，跳过");
  else {
    const sync = files.some(f => f === "tools/policy.json" || f === "CONTEXT.md" || f === "docs/api.md");
    report("C6", "工具联动", sync, sync ? "实现与边界/文档同批改动" : "改了 tools/ 实现，但没同时改 policy.json 或 CONTEXT.md");
  }
}

/* ---------- C7 改动规模 ---------- */
{
  if (MODE !== "staged") report("C7", "改动规模", true, "全量模式下跳过（仅对单次提交生效）");
  else {
    let lines = 0;
    try {
      /* 新入库的文件整篇都会被 numstat 记成新增行，那不是"改动量"。
         这里只统计已在 HEAD 里的文件的增删行；新文件只计入文件数。 */
      const tracked = new Set(sh("git", ["ls-tree", "-r", "HEAD", "--name-only"]).split("\n").filter(Boolean));
      const stat = sh("git", ["diff", "--cached", "--numstat"]).trim();
      if (stat) {
        for (const row of stat.split("\n")) {
          const [a, d, p] = row.split("\t");
          if (!tracked.has(p)) continue;
          lines += (Number(a) || 0) + (Number(d) || 0);
        }
      }
    } catch (e) { lines = 0; }
    const over = files.length > MAX_FILES || lines > MAX_LINES;
    report("C7", "改动规模", !over, over
      ? `本次 ${files.length} 个文件 / ${lines} 行（不含新入库文件的整篇），超过上限 ${MAX_FILES} 文件 / ${MAX_LINES} 行，请拆分提交`
      : `${files.length} 个文件 / ${lines} 行（不含新入库文件的整篇），在 ${MAX_FILES} 文件 / ${MAX_LINES} 行以内`);
  }
}

/* ---------- C8 自制游戏的存储键命名 ---------- */
{
  const dir = path.join(ROOT, "games");
  const pages = fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => f.endsWith(".html")) : [];
  const bad8 = [];
  for (const f of pages) {
    const text = read(path.posix.join("games", f));
    for (const m of text.matchAll(/const\s+(\w*KEY)\s*=\s*"([^"]+)"/g)) {
      const [, name, val] = m;
      if (name.startsWith("OLD")) continue;          // 旧键只读兼容，豁免
      if (!val.startsWith("naiwa_")) continue;
      if (!val.startsWith("naiwa_arcade_")) bad8.push(`games/${f} 的 ${name}="${val}"`);
    }
  }
  report("C8", "自制游戏键名", bad8.length === 0, bad8.length
    ? `${bad8[0]} 未以 naiwa_arcade_ 开头`
    : `${pages.length} 个游戏页面的存储键均以 naiwa_arcade_ 开头`);
}

/* ---------- C9 部署副本 dist/ 与源码一致（仅全量模式；dist/ 不入库） ---------- */
{
  const DIST = "dist";
  const RUNTIME = ["index.html", "health.html", "css", "js", "games", "assets"];
  const walk = rel => {
    const abs = path.join(ROOT, rel);
    const st = fs.existsSync(abs) ? fs.statSync(abs) : null;
    if (!st) return [];
    if (st.isFile()) return [rel];
    const acc = [];
    for (const ent of fs.readdirSync(abs, { withFileTypes: true })) {
      const r = rel + "/" + ent.name;
      if (ent.isDirectory()) acc.push(...walk(r));
      else acc.push(r);
    }
    return acc;
  };
  if (MODE !== "all") report("C9", "部署副本一致", true, "仅全量模式检查（dist/ 不入库，提交时跳过）");
  else if (!fs.existsSync(path.join(ROOT, DIST))) report("C9", "部署副本一致", false, "dist/ 不存在，先按 README 从源文件同步生成");
  else {
    const src = RUNTIME.flatMap(walk).sort();
    const dst = walk(DIST).map(f => f.slice(DIST.length + 1)).sort();
    const srcSet = new Set(src), dstSet = new Set(dst);
    const missing = src.filter(f => !dstSet.has(f));
    const extra = dst.filter(f => !srcSet.has(f));
    const diff = src.filter(f => dstSet.has(f) &&
      !fs.readFileSync(path.join(ROOT, f)).equals(fs.readFileSync(path.join(ROOT, DIST, f))));
    const ok9 = !missing.length && !extra.length && !diff.length;
    report("C9", "部署副本一致", ok9, ok9
      ? `${src.length} 个运行文件与源码逐字节一致`
      : `缺失 ${missing.length}、多出 ${extra.length}、内容不同 ${diff.length}（如 ${missing[0] || extra[0] || diff[0]}），请从源文件重新同步 dist/`);
  }
}

/* ---------- 汇总 ---------- */
console.log(`玩转奶蛙 · 质量门禁（mode=${MODE}）`);
console.log(out.join("\n"));
if (bad.length) {
  console.log(`\n结论：${bad.length} 项未通过，提交被拦下`);
  process.exit(1);
}
console.log(`\n结论：全部 ${out.length} 项通过`);
process.exit(0);
