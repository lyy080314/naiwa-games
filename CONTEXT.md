# 玩转奶蛙 · 项目上下文（CONTEXT）

> 更新日期：2026-12-24 ｜ 维护：梁宇渊（202600102056）
> 用途：新对话、新成员入场时先读这一份，不必翻三份周报重建上下文。
> 最近一次提交不写死在这里，需要时在仓库根目录执行 `git log --oneline -1` 查看（提交号变动频繁，写进文档会立刻过期）。

## 1. 目标

一个给同学用的奶蛙主题 H5 小游戏聚合页。两条路径是全部判断的基准：

- **玩家主路径**：打开首页 → 点卡片 → 在弹窗里玩 → 关闭。
- **管理员主路径**：输口令 → 导入一条外链 → 列表首项出现 → 刷新仍在 → 可删除。

## 2. 现状

- **形态**：纯静态站，`index.html` + `css/` + `js/` + `assets/`，**无构建步骤、无服务端**；`dist/` 是不入库的部署副本，只能由 `index.html`、`health.html`、`css/`、`js/`、`games/`、`assets/` 从源文件逐字节同步，全量门禁 C9 会核对一致性。
- **线上**：GitHub Pages <https://lyy080314.github.io/naiwa-games/>，源为仓库 `lyy080314/naiwa-games` 的 `main` 根目录。EdgeOne 为原计划通道，未继续使用。
- **本地跑**：项目根目录 `python -m http.server 8000` → `http://localhost:8000/`。不要用 `file://`（存储不同源）。
- **已实现**：导入（单条/批量）、删除（带确认）、搜索、分类筛选、试玩 iframe 播放器（全屏/新窗口/禁嵌兜底）、实时排行榜（点击/评论/评分三榜）、五星十分制评分条、账号注册登录、好友、评论、管理员会话、AI 找游戏（`js/ai.js`，本地意图解析 + 打分，可选 `aiProxy`）、运行观测（`js/obs.js`，键 `naiwa_obs_v1`）与站点健康检查页 `health.html`。
- **外链体检（v2.0.4）**：42 条预设外链全部改为直达游戏地址（不再把 milkyfrog.com 的聚合导航页当游戏装进 iframe）；失效/停服的 `g3`/`g7`/`g8`/`n4`/`n10` 等换成可用游戏或新地址；禁止内嵌的 `n6`/`n8`/`n22`/`n23`/`n24` 标记 `newTab: true` 直接新窗口打开；外链 iframe 4 秒未加载完或瞬时 `onload`（多被 `X-Frame-Options`/CSP 拦截）时显示提示条与「在新窗口打开」按钮。
- **本站自制小游戏**（`games/` 下，单文件自包含，`local: true`）：奶蛙记忆翻牌、奶蛙扫雷、奶蛙迷宫、奶蛙心算、奶蛙蜘蛛纸牌。玩法刻意避开预设已有的消除/2048/五子棋/打砖块/跑酷/跳跃等题材。最高分只存本机；卡片封面用 `assets/img/cover-*.jpg` 的奶蛙角色图，外链条目仍用 `icon`。
- **深链接**：`?cat=益智` 进分类、`?q=纸牌` 进搜索、`?ai=1` 开 AI 面板、`?ai=想玩纸牌` 直接提问；都在 `renderGames()` 前读取。
- **数据存放**（全部 localStorage / sessionStorage，跨设备不共享）：

| 键 | 内容 |
| --- | --- |
| `naiwa_games_v1` | 管理员导入的游戏条目（预设 42 条来自 `DEFAULT_GAMES`，另含 5 款自制，均不入库） |
| `naiwa_stats_v1` | 点击与评分：`{ "<id>": { clicks, ratings } }` |
| `naiwa_users_v1` | 账号：昵称、9 位编码、盐与口令哈希 |
| `naiwa_session_v1` | 当前登录态 |
| `naiwa_comments_v1` | 评论，`gameId` 关联游戏 |
| `naiwa_admin_login` | sessionStorage，管理态标记 |
| `naiwa_arcade_<game>_best` | 心算（`math`）、迷宫（`maze`）最高分，十进制字符串 |
| `naiwa_arcade_<game>_best_v2`、`naiwa_arcade_<game>_level` | 记忆（`memory`）、扫雷（`mine`）、纸牌（`spider`）的分关卡最高分（JSON，键为关卡号）与当前关卡；旧键只读兼容，不再写入 |
| `naiwa_assistant_v1` | AI 找游戏的问答历史，保留最近 8 轮 `{ q, brief, ids }` |
| `naiwa_obs_v1` | 运行观测：最近 200 条关键操作 `{ t, name, ms, ok, meta }`（player.open / ai.ask / game.import / 全局错误） |

- **版本号**：`js/config.js` 的 `NAIWA_CONFIG.version`（当前 `2.0.4`），页脚自动显示 `v2.0.4`。静态站改不了响应头（`python -m http.server` 无 `Cache-Control`，浏览器会启发式缓存旧文件数小时），所以 `index.html` 引用的 `css/style.css` 与 `js/*.js`、以及 `Player.open()` 装载自制游戏的 iframe 地址都带 `?v=<version>`；发版递增 `version` 才能让浏览器取到新文件。
- **测试**：`test-run.html` 静态 62 处断言（在线路径实际运行 PASS 61 条，1 组离线/在线互斥判定只走一条）；`contract-test.html` 实际运行 PASS 29 条（静态 `ok(` 计数 23，循环内断言未计入）。两者都依据 `docs/api.md` v1.9，通过 iframe 加载真实首页，跑完还原 storage。
- **工具**：`tools/naiwa-stat.mjs` 只读统计工具，边界写在 `tools/policy.json`，调用记录追加到 `tools/calls.log`。
- **质量门禁**：`scripts/check.mjs`（C1–C9 规则检查，其中 C9 在全量模式下核对 `dist/` 与源码一致；`--staged` 提交时跳过）+ `scripts/run_gate.sh`（串联规则检查、源码密钥扫描、无头浏览器跑 `test-run.html` / `contract-test.html` / `health.html`，失败即停）。

## 3. 约定

- **字段与接口**：`docs/api.md` **v1.9**。第 1–3 节是游戏条目与导入接口，第 4 节排行与评分，第 5 节账号与 9 位编码，第 6 节本站自制小游戏，第 7 节 AI 找游戏，第 8 节运行观测与健康检查。
- **改约定文件的规矩**：改标题版本号 + 在最后一节追加变更记录，两处都要。
- **口令**：只在 `js/config.js` 一处维护；代码里不再写兜底值；登录对空输入直接判失败。口令是明文，且随静态站发布——**不要复用真实密码**。
- **改完必跑**：`test-run.html` 标题为 `PASS` 才允许部署；改动涉及字段/接口时再跑 `contract-test.html`。
- **新增功能要同步**：`test-run.html` 加断言、`docs/api.md` 加约定，两件一起做，否则下次契约测试会报"约定缺口"。
- **新增自制小游戏**：`games/` 放单文件页面 + `DEFAULT_GAMES` 加 `local: true` 条目（相对路径、带 `category`）+ `docs/api.md` 第 6 节表格 + 测试断言，四处一起改。

## 4. 不做

- 不做服务端与真实认证（口令是前端比对，控制台可绕过）。
- 不做跨设备共享、云端同步。
- 不做自定义域名与备案。
- 不做游戏内容本身（全部外链 iframe）。

## 5. 容易踩的坑

- `dist/` 不会自动更新，改完源码要重新从源文件同步；`scripts/check.mjs --all` 的 C9 会逐字节对比 `dist/` 与源码，漏同步直接 FAIL。
- `file://` 与 `localhost` 是两套存储，换个方式打开会觉得"数据丢了"。
- 排行榜/评分/评论都按浏览器存，换浏览器或无痕窗口就是空数据，不是 bug。
- `test-run.html` 与 `contract-test.html` 是开发用页面，**不要放进 `dist/`**。
- `assets/audio/bgm.mp3` 已裁到 14.4 秒（原文件尾部有「抖音」人声水印）。再换音频要重新裁；`index.html` 里带 `?v=2` 版本参数，换文件时记得改数字，否则浏览器用旧缓存。
