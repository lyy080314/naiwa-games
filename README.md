# 玩转奶蛙（naiwa-games）

奶蛙主题的 H5 小游戏聚合页。纯静态：`index.html` + `css/` + `js/` + `assets/`，无构建步骤、无服务端。

- 线上：GitHub Pages（源为 `main` 根目录）
- 本地：项目根目录 `python -m http.server 8000` → `http://localhost:8000/`（不要用 `file://`，存储不同源）
- 项目上下文：先读 `CONTEXT.md`
- 字段与接口约定：`docs/api.md`
- 改动规则：`AGENTS.md`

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

## 测试页

两个页面都通过 iframe 加载真实首页，跑完还原 storage，标题显示结果：

- `test-run.html` → `PASS` / `FAIL:n`
- `contract-test.html` → `CONTRACT:PASS` / `CONTRACT:FAIL:n`

## 只读统计工具

```sh
node tools/naiwa-stat.mjs --game 奶蛙消消乐
```

边界在 `tools/policy.json`，调用记录追加到 `tools/calls.log`。
