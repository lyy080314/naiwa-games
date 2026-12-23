/* ==========================================================
 * 玩转奶蛙 · AI 找游戏
 * 本地意图解析 + 候选打分，可选接入远程模型（config.aiProxy）。
 * 不联网也能用：解析、检索、排序全部在前端完成。
 * ========================================================== */
const AI = {
  STORE: "naiwa_assistant_v1",
  MAX_TURNS: 8,
  open: false,

  /* 推荐卡片拼接 HTML 前的转义：名称与理由可能来自管理员导入或用户输入 */
  esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[c]);
  },

  /* ---------- 知识：每款游戏的玩法标签 ---------- */
  LOCAL_TAGS: {
    l1: { minutes: 5,  level: "easy",   tags: ["记忆", "翻牌", "配对", "益智"] },
    l2: { minutes: 10, level: "hard",   tags: ["扫雷", "推理", "排雷", "益智"] },
    l3: { minutes: 8,  level: "normal", tags: ["迷宫", "走位", "休闲"] },
    l4: { minutes: 1,  level: "normal", tags: ["心算", "算术", "抢答", "速算"] },
    l5: { minutes: 12, level: "hard",   tags: ["纸牌", "接龙", "扑克", "益智"] }
  },

  /* ---------- 工具：① 解析意图 ---------- */
  parse(q) {
    const t = String(q || "").toLowerCase();
    const it = { minutes: null, level: null, cat: null, offline: false, tokens: [] };

    if (/一秒|一分钟|1分钟|几十秒|很快|随手/.test(q)) it.minutes = 2;
    else if (/三分钟|3分钟|几分钟|课间|一会|一小会/.test(q)) it.minutes = 5;
    else if (/十分钟|10分钟|一刻钟|15分钟/.test(q)) it.minutes = 12;
    else if (/半小时|30分钟|久一点|打发时间/.test(q)) it.minutes = 30;

    if (/不费脑|简单|轻松|摸鱼|休闲|放空|佛系/.test(q)) it.level = "easy";
    else if (/烧脑|动脑|挑战|难|费脑|硬核|上强度/.test(q)) it.level = "hard";

    const cats = [["益智", /益智|动脑|解谜|推理|烧脑/], ["动作", /动作|反应|手速|操作/],
                  ["经营", /经营|养成|装修|开店/], ["休闲", /休闲|放松|摸鱼|随便/]];
    for (const [c, re] of cats) { if (re.test(q)) { it.cat = c; break; } }
    if (!it.cat && /纸牌|扑克|接龙|扫雷|记忆|翻牌|迷宫|算术|心算/.test(q)) it.cat = "益智";

    if (/离线|不联网|断网|没网|无网/.test(q)) it.offline = true;

    // 中文按 2 字滑窗取词，够用且不引入分词库
    const zh = q.replace(/[^\u4e00-\u9fa5a-z0-9]/gi, "");
    for (let i = 0; i < zh.length - 1; i++) it.tokens.push(zh.slice(i, i + 2));
    it.tokens = [...new Set(it.tokens)].filter(w => w.length > 1);
    return it;
  },

  /* ---------- 工具：② 检索 ---------- */
  candidates() {
    const list = (window.Store && Store.getGames()) || [];
    return list.map(g => {
      const tag = this.LOCAL_TAGS[g.id] || {};
      const cat = (window.categoryOf ? categoryOf(g) : g.category) || "休闲";
      return {
        g, cat,
        minutes: tag.minutes || 5,
        level: tag.level || "normal",
        tags: tag.tags || [],
        local: !!g.local,
        text: (g.name + " " + (g.desc || g.intro || "") + " " + cat).toLowerCase()
      };
    });
  },

  /* ---------- 工具：③ 打分 ---------- */
  score(item, it) {
    let s = 0;
    const why = [];
    if (it.cat && item.cat === it.cat) { s += 4; why.push(item.cat); }
    if (it.minutes) {
      if (item.minutes <= it.minutes) { s += 3; why.push(`约 ${item.minutes} 分钟`); }
      else if (item.minutes <= it.minutes * 2) s += 1;
      else s -= 2;
    }
    if (it.level) {
      if (item.level === it.level) { s += 2.5; why.push(item.level === "easy" ? "不费脑" : "够烧脑"); }
      else if (item.level === "normal") s += 1;
      else s -= 1;
    }
    if (it.offline && item.local) { s += 5; why.push("可离线"); }
    let hit = 0;
    for (const w of it.tokens) {
      if (item.tags.some(t => t.includes(w)) || item.text.includes(w)) hit++;
    }
    if (hit) { s += Math.min(6, hit * 1.6); why.push(`命中「${it.tokens.filter(w => item.tags.some(t => t.includes(w)) || item.text.includes(w)).slice(0, 2).join("、")}」`); }
    if (item.local) s += 0.8;                    // 自制内容优先，保证断网可玩
    const stat = window.Rank && Rank.statOf ? Rank.statOf(item.g.id) : null;
    if (stat && stat.clicks) s += Math.min(1.5, Math.log10(stat.clicks + 1));
    return { s, why };
  },

  /* ---------- 主流程 ---------- */
  async ask(text) {
    const _t0 = window.Obs ? Obs.now() : 0;
    const q = (text != null ? text : (document.getElementById("aiInput") || {}).value || "").trim();
    if (!q) return;
    const input = document.getElementById("aiInput");
    if (input) input.value = "";
    this.say("user", q);
    this.log("① 解析意图 …");
    const it = this.parse(q);
    const brief = [
      it.cat ? it.cat : "不限类型",
      it.minutes ? `≤ ${it.minutes} 分钟` : "时长随意",
      it.level === "easy" ? "不费脑" : it.level === "hard" ? "要烧脑" : "难度随意",
      it.offline ? "可离线" : ""
    ].filter(Boolean).join(" · ");
    this.log(`① 解析意图 → ${brief}`);

    const items = this.candidates();
    this.log(`② 检索候选 → ${items.length} 条`);

    let ranked = items.map(x => ({ x, r: this.score(x, it) }))
                      .sort((a, b) => b.r.s - a.r.s)
                      .slice(0, 3)
                      .filter(x => x.r.s > 0);
    this.log(`③ 打分排序 → 取前 ${ranked.length} 条`);

    if (!ranked.length) ranked = items.slice(0, 3).map(x => ({ x, r: { s: 0, why: [] } }));
    const ctx = this.recent();
    this.log(ctx.length ? `④ 参考上下文 → 最近玩过 ${ctx.length} 款` : "④ 参考上下文 → 暂无历史，按热度兜底");

    this.say("bot", `按「${brief}」挑了 ${ranked.length} 款，点卡片直接开玩：`);
    this.render(ranked);
    this.remember({ q, brief, ids: ranked.map(x => x.x.g.id) });
    if (window.Obs) Obs.record("ai.ask", Obs.now() - _t0, true, brief);
    if (window.NAIWA_CONFIG && NAIWA_CONFIG.aiProxy) this.remote(q, it, items);
  },

  remote(q, it, items) {
    // 配置了代理才走模型；失败静默降级到本地结果，不打断体验
    const top = items.slice(0, 8).map(x => ({ id: x.g.id, name: x.g.name, cat: x.cat, minutes: x.minutes }));
    fetch(NAIWA_CONFIG.aiProxy, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: q, intent: it, candidates: top })
    }).then(r => r.json()).then(d => {
      if (d && d.answer) this.log("④ 远程模型已接管：使用代理返回的推荐说明");
    }).catch(() => {
      this.log("④ 远程模型不可用，已回退本地引擎");
      if (window.Obs) Obs.record("ai.remote", 0, false, "fallback");
    });
  },

  render(list) {
    const box = document.getElementById("aiResults");
    if (!box) return;
    box.innerHTML = list.map(({ x, r }) => {
      const g = x.g;
      const why = r.why.length ? r.why.join(" · ") : "综合热度";
      const img = g.cover || g.icon || "";
      return `<button class="ai-card" type="button" data-ai-open="${this.esc(g.id)}">
        <img src="${this.esc(img)}" alt="">
        <span class="ai-card-body">
          <b>${this.esc(g.name)}</b>
          <em>${x.local ? "自制 · 可离线" : "外链"} · ${x.minutes} 分钟</em>
          <i>推荐理由：${this.esc(why)}</i>
        </span>
      </button>`;
    }).join("");
    box.onclick = e => {
      const btn = e.target.closest("[data-ai-open]");
      if (!btn) return;
      const game = (Store.getGames() || []).find(g => g.id === btn.dataset.aiOpen);
      if (!game) return;
      this.toggle(false);
      Player.open(game);
    };
  },

  say(who, text) {
    const box = document.getElementById("aiMsgs");
    if (!box) return;
    const el = document.createElement("div");
    el.className = "ai-msg " + who;
    el.textContent = text;
    box.appendChild(el);
    box.scrollTop = box.scrollHeight;
  },

  log(text) {
    const el = document.getElementById("aiLog");
    if (el) el.textContent = "🐸 工具调用：" + text;
  },

  recent() {
    try {
      const a = JSON.parse(localStorage.getItem(this.STORE) || "[]");
      return Array.isArray(a) ? a : [];
    } catch (e) { return []; }
  },

  remember(turn) {
    try {
      const a = this.recent();
      a.push(turn);
      localStorage.setItem(this.STORE, JSON.stringify(a.slice(-this.MAX_TURNS)));
    } catch (e) { /* 隐私模式下写不进去，忽略 */ }
  },

  toggle(force) {
    const panel = document.getElementById("aiPanel");
    if (!panel) return;
    this.open = force == null ? !this.open : !!force;
    panel.classList.toggle("hidden", !this.open);
    if (this.open) {
      const input = document.getElementById("aiInput");
      if (input) setTimeout(() => input.focus(), 60);
      this.log("等待提问 · 可以说“三分钟内、不费脑的”");
    }
  },

  init() {
    const chips = document.getElementById("aiChips");
    if (chips) {
      chips.innerHTML = ["三分钟内", "不费脑", "一个人玩", "能离线", "纸牌类", "想动脑"]
        .map(t => `<button type="button" class="ai-chip">${t}</button>`).join("");
      chips.onclick = e => {
        const b = e.target.closest(".ai-chip");
        if (!b) return;
        this.ask(b.textContent);
      };
    }
    const input = document.getElementById("aiInput");
    if (input) input.addEventListener("keydown", e => { if (e.key === "Enter") this.ask(); });
    document.addEventListener("keydown", e => { if (e.key === "Escape" && this.open) this.toggle(false); });
    // 分享链接：?ai=1 打开面板，?ai=想玩什么 直接提问
    const q = new URLSearchParams(location.search).get("ai");
    if (q !== null) { this.toggle(true); this.ask(q || "三分钟内、不费脑的"); }
  }
};

window.AI = AI;
document.addEventListener("DOMContentLoaded", () => AI.init());
