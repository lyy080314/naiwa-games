# 玩转奶蛙（naiwa-games）

奶蛙主题的 H5 小游戏聚合页。纯静态：`index.html` + `css/` + `js/` + `assets/`，无构建步骤、无服务端。

- 线上：GitHub Pages（源为 `main` 根目录）
- 本地：项目根目录 `python -m http.server 8000` → `http://localhost:8000/`（不要用 `file://`，存储不同源）
- 项目上下文：先读 `CONTEXT.md`
- 字段与接口约定：`docs/api.md`
- 改动规则：`AGENTS.md`

## 本地启动（安装 / 配置 / 启动 / 停止）

1. **安装**：只需要 Python 3（`python --version` 或 `py --version` 能出版本号即可）。纯静态站，无 `package.json`、无第三方依赖，不需要 `npm install`。只有跑自动化测试才另需 Node.js 18+、Edge/Chrome；`bash scripts/run_gate.sh` 需要 Git Bash（Windows）或 bash，并用到 `curl`。
2. **配置**：全部配置在 `js/config.js` 的 `window.NAIWA_CONFIG`：`siteName`、`adminPassword`（管理员口令，**只写变量名，值见本地配置，不写进文档**）、`version`、`categories`。项目没有 `.env`。改 `version` 后刷新页面，页脚同步显示；发版时递增，避免浏览器继续用旧缓存。
3. **启动**：在项目根目录执行 `python -m http.server 8000 --bind 127.0.0.1`（Windows 没有 `python` 命令时改用 `py -m http.server 8000 --bind 127.0.0.1`）。浏览器打开 `http://localhost:8000/`，不要用 `file://` 直接打开（存储不同源）。验证：首页显示"共 47 款游戏"，打开 `http://localhost:8000/health.html` 显示 `HEALTH:200`。
4. **停止**：在运行服务的终端按 `Ctrl+C`。端口被占用时换端口（`--port 8001`），或 Windows 下 `netstat -ano | findstr :8000` 找到 PID 后 `taskkill /PID <pid> /F`。

## 安装提交前门禁（每人一次）

```sh
git config core.hooksPath .githooks
chmod +x .githooks/pre-commit
```

`chmod` 只在 macOS / Linux / Git Bash 下需要。装好后每次 `git commit` 都会先跑 `scripts/check.mjs --staged`，不通过直接拒绝提交。

## 手动跑门禁

```sh
node scripts/check.mjs            # 全量：工作区所有改动 + 未跟踪文件
node scripts/check.mjs --staged   # 只查已暂存内容（钩子用的就是这个）
```

退出码 0 表示全部通过，1 表示有未通过项，输出里会标出是哪一项、什么原因。

当前检查项：

| 编号 | 检查什么 | 对应规则 |
| --- | --- | --- |
| C1 | 改动路径是否在允许范围内、是否命中禁止路径 | R1、R2 |
| C2 | 新增行里有没有明文口令/令牌/私钥 | R3 |
| C3 | 两个测试页的断言数有没有减少 | R4 |
| C4 | 改动的 JS 能否通过 `node --check` | R4 |
| C5 | `docs/api.md`、`CONTEXT.md`、`contract-test.html` 的版本号是否一致 | R5 |
| C6 | 改 `tools/` 实现时有没有同步改边界或文档 | R7 |
| C7 | 单次提交是否超过 5 个文件 / 300 行 | R8 |
| C8 | 自制游戏页面的 localStorage 键是否以 `naiwa_arcade_` 开头 | R9 |
| C9 | 全量模式下 `dist/` 是否与源码运行文件（`index.html`、`health.html`、`css/`、`js/`、`games/`、`assets/`）逐字节一致（`dist/` 不入库，提交钩子跳过） | R2 |

## 一键质量门禁

```sh
bash scripts/run_gate.sh
```

依次串联：`node scripts/check.mjs --all`（规则 C1–C9、断言数、语法、版本、键名、`dist/` 一致性）→ 源码密钥扫描（排除已登记的 `js/config.js`）→ 无头 Edge/Chrome 打开 `test-run.html`、`contract-test.html`、`health.html` 并核对标题，任何一步失败立即停止并以非 0 退出。可用 `GATE_PORT=8792` 换测试端口。

## 独立启动、发布与回滚

- **运行环境与依赖**：零第三方依赖（纯静态，无 `package.json`）；本地预览只需 Python 3，自动化测试用 Node.js 与 Edge/Chrome。
- **新建空目录独立启动**：只拷 `index.html`、`health.html`、`css/`、`js/`、`games/`、`assets/` 到新目录，在该目录执行 `python -m http.server 8000`，打开 `http://localhost:8000/` 能看到 47 张卡片并能打开任意自制游戏即通过。
- **同步部署副本**：`dist/` 不入库，只放 `index.html`、`health.html`、`css/`、`js/`、`games/`、`assets/`，整体从源目录复制（不要只改其中几个文件），然后跑 `node scripts/check.mjs --all` 确认 C9 PASS。
- **打标发布稳定版**：门禁全绿后提交，再 `git tag -a v2.0.4 -m "稳定版 v2.0.4"`；同步 `dist/` 后推送 `main`（GitHub Pages 从 `main` 根目录发布）。
- **回滚**：`git tag -l` 找到上一个稳定标签，执行 `git checkout v2.0.2 -- index.html health.html css js games assets`（换成目标标签名），同步 `dist/`，重跑 `bash scripts/run_gate.sh` 并手动走一遍主路径；不要在 `dist/` 上直接改。

## 测试页

两个页面都通过 iframe 加载真实首页，跑完还原 storage，标题显示结果：

- `test-run.html` → `PASS` / `FAIL:n`
- `contract-test.html` → `CONTRACT:PASS` / `CONTRACT:FAIL:n`

## 只读统计工具

```sh
node tools/naiwa-stat.mjs --game 奶蛙消消乐
```

边界在 `tools/policy.json`，调用记录追加到 `tools/calls.log`。
