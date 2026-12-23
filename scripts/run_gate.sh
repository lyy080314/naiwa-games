#!/usr/bin/env bash
# ============================================================
# 玩转奶蛙 · 一键质量门禁
# 串联：规则门禁 → 源码密钥扫描 → 无头浏览器冒烟测试，失败即停。
# 用法：bash scripts/run_gate.sh   （可用 GATE_PORT=8791 改测试端口）
# ============================================================
set -u
cd "$(dirname "$0")/.." || exit 1

NODE_BIN="${NODE:-node}"
if ! command -v "$NODE_BIN" >/dev/null 2>&1; then
  echo "未找到 node。请先安装 Node.js 并加入 PATH，或用 NODE=/path/to/node 指定。"
  exit 1
fi
NODE_DIR="$(cd "$(dirname "$(command -v "$NODE_BIN")")" && pwd)"
export PATH="$NODE_DIR:$PATH"
NODE_BIN="$(command -v node)"

SERVER_PID=""
cleanup() {
  if [ -n "$SERVER_PID" ]; then
    kill "$SERVER_PID" 2>/dev/null || true
    wait "$SERVER_PID" 2>/dev/null || true
  fi
}
trap cleanup EXIT

echo "== 1/3 规则门禁（scripts/check.mjs --all） =="
"$NODE_BIN" scripts/check.mjs --all || { echo "门禁失败：先修复上面标 FAIL 的项。"; exit 1; }

echo ""
echo "== 2/3 密钥扫描（站点源码，排除已登记的 js/config.js） =="
SECRET_HITS="$(grep -rnE "(password|passwd|pwd|secret|token|api[_-]?key)[[:space:]]*[:=][[:space:]]*[\"'][^\"']{6,}[\"']|-----BEGIN [A-Z ]*PRIVATE KEY-----" index.html health.html test-run.html contract-test.html js css games --exclude=config.js 2>/dev/null || true)"
if [ -n "$SECRET_HITS" ]; then
  echo "$SECRET_HITS"
  echo "密钥扫描失败：上面文件里疑似有明文口令/令牌/私钥。"
  exit 1
fi
echo "PASS 源码中未发现明文口令/令牌/私钥"

echo ""
echo "== 3/3 浏览器冒烟测试（无头 Edge/Chrome 加载测试页） =="
BROWSER=""
for cand in \
  "/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe" \
  "/c/Program Files/Microsoft/Edge/Application/msedge.exe" \
  "/c/Program Files/Google/Chrome/Application/chrome.exe" \
  "$(command -v msedge 2>/dev/null || true)" \
  "$(command -v google-chrome 2>/dev/null || true)"; do
  if [ -n "$cand" ] && [ -x "$cand" ]; then BROWSER="$cand"; break; fi
done
if [ -z "$BROWSER" ]; then
  echo "SKIP 未找到 Edge/Chrome，无法自动跑浏览器冒烟；请手动打开 test-run.html 与 contract-test.html。"
  exit 0
fi
if ! command -v python >/dev/null 2>&1; then
  echo "未找到 python，无法启动本地静态服务。"
  exit 1
fi

PORT="${GATE_PORT:-8791}"
python -m http.server "$PORT" --bind 127.0.0.1 >/dev/null 2>&1 &
SERVER_PID=$!
READY=0
for _ in $(seq 1 30); do
  if curl -s -o /dev/null "http://127.0.0.1:$PORT/index.html"; then READY=1; break; fi
  sleep 0.2
done
if [ "$READY" != "1" ]; then
  echo "本地静态服务在端口 $PORT 启动失败（可换 GATE_PORT=8792 重试）。"
  exit 1
fi

check_title() {
  local page="$1" expect="$2" dom title
  dom="$("$BROWSER" --headless=new --disable-gpu --virtual-time-budget=12000 --dump-dom "http://127.0.0.1:$PORT/$page" 2>/dev/null || true)"
  title="$(printf '%s' "$dom" | grep -o '<title>[^<]*</title>' | head -1 | sed 's/<[^>]*>//g')"
  if [ "$title" = "$expect" ]; then
    echo "PASS $page → $title"
  else
    echo "FAIL $page → ${title:-空}（期望 $expect）"
    return 1
  fi
}

check_title "test-run.html" "PASS" || exit 1
check_title "contract-test.html" "CONTRACT:PASS" || exit 1
check_title "health.html" "HEALTH:200" || exit 1

echo ""
echo "门禁全部通过：规则、密钥扫描、冒烟测试与健康检查均为绿灯。"
