/* ============================================================
 * 玩转奶蛙 · 实时排行（点击 / 评论 / 评分）
 * 数据全部存在本机 localStorage：
 *   naiwa_stats_v1  -> { "<gameId>": { clicks: number, ratings: { "<voterId>": 2..10 } } }
 *   naiwa_comments_v1 -> 评论数组（与 social.js 共用同一个键）
 * 评分采用五星十分制：每星 2 分，落库值 2/4/6/8/10。
 * 后续接云端时，只需把 stats()/write() 换成接口读写。
 * ============================================================ */
(function () {
  "use strict";

  const K_STATS = "naiwa_stats_v1";
  const K_CMT = "naiwa_comments_v1";
  const K_DEVICE = "naiwa_device_id";
  const TOP_N = 8;

  const $ = id => document.getElementById(id);

  function read(key, fb) {
    try {
      const v = JSON.parse(localStorage.getItem(key));
      return v == null ? fb : v;
    } catch (e) { return fb; }
  }
  /* 写盘失败（配额满、隐私模式）时给出提示并返回 false，调用方据此不刷新界面 */
  function write(key, val) {
    try {
      localStorage.setItem(key, JSON.stringify(val));
      return true;
    } catch (e) {
      tip("保存失败：浏览器存储已满或不可用，请清理后重试");
      return false;
    }
  }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }
  function tip(msg) { if (typeof toast === "function") toast(msg); }

  const Rank = {
    tab: "clicks",

    /* ---------- 读取 ---------- */
    stats() {
      const s = read(K_STATS, {});
      return (s && typeof s === "object" && !Array.isArray(s)) ? s : {};
    },
    gameStat(id) {
      const s = this.stats()[id];
      return { clicks: (s && s.clicks) || 0, ratings: (s && s.ratings) || {} };
    },
    ratingOf(id) {
      const rs = this.gameStat(id).ratings;
      const vals = Object.keys(rs).map(k => Number(rs[k])).filter(n => n >= 2 && n <= 10);
      if (!vals.length) return { avg: 0, count: 0 };
      const sum = vals.reduce((a, b) => a + b, 0);
      return { avg: Math.round((sum / vals.length) * 10) / 10, count: vals.length };
    },
    deviceId() {
      let id = localStorage.getItem(K_DEVICE);
      if (!id) {
        id = "d" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
        localStorage.setItem(K_DEVICE, id);
      }
      return id;
    },
    /* 登录后按账号记，未登录按浏览器记，保证一人一票 */
    voterId() {
      const me = window.Auth && Auth.current ? Auth.current() : null;
      return me ? "u:" + me.id : "d:" + this.deviceId();
    },
    myRating(id) {
      const rs = this.gameStat(id).ratings;
      const v = Number(rs[this.voterId()]);
      if (v >= 2 && v <= 10) return v;
      // 登录前在本机打过的分，登录后仍然认
      const d = Number(rs["d:" + this.deviceId()]);
      return d >= 2 && d <= 10 ? d : 0;
    },

    /* ---------- 写入 ---------- */
    bumpClick(id) {
      if (!id) return;
      const all = this.stats();
      const s = all[id] || { clicks: 0, ratings: {} };
      s.clicks = (s.clicks || 0) + 1;
      all[id] = s;
      if (!write(K_STATS, all)) return;   // 没落库就不刷新，避免界面显示假数字
      this.render();
    },
    rate(id, score) {
      if (!id || !(score >= 2 && score <= 10)) return;
      const all = this.stats();
      const s = all[id] || { clicks: 0, ratings: {} };
      s.ratings = s.ratings || {};
      s.ratings[this.voterId()] = score;
      // 登录后把匿名票并入账号，避免同一个人算两票
      const me = window.Auth && Auth.current ? Auth.current() : null;
      if (me) delete s.ratings["d:" + this.deviceId()];
      all[id] = s;
      if (!write(K_STATS, all)) return;
      this.render();
      this.updateRateUI();
      tip(`已评 ${score} 分 ⭐`);
    },

    /* ---------- 榜单计算 ---------- */
    rows() {
      const games = Store.getGames();
      const cmts = read(K_CMT, []);
      const clickSum = games.reduce((n, g) => n + this.gameStat(g.id).clicks, 0);
      const list = games.map(g => {
        const st = this.gameStat(g.id);
        const rating = this.ratingOf(g.id);
        return {
          game: g,
          clicks: st.clicks,
          comments: cmts.filter(c => c.gameId === g.id).length,
          rating: rating.avg,
          ratingCount: rating.count,
          share: clickSum ? st.clicks / clickSum : 0
        };
      });
      if (this.tab === "clicks") {
        return list.filter(x => x.clicks > 0).sort((a, b) => b.clicks - a.clicks || a.game.name.localeCompare(b.game.name));
      }
      if (this.tab === "comments") {
        return list.filter(x => x.comments > 0).sort((a, b) => b.comments - a.comments || b.clicks - a.clicks);
      }
      return list.filter(x => x.ratingCount > 0).sort((a, b) => b.rating - a.rating || b.ratingCount - a.ratingCount);
    },

    /* ---------- 渲染 ---------- */
    render() {
      const wrap = $("rankList");
      if (!wrap || typeof Store === "undefined") return;
      const tab = this.tab;
      const tipText = {
        clicks: "按「开始游戏」的打开次数排，占比是这条游戏占全部点击的份额。",
        comments: "按评论区条数排，删掉的评论不计。",
        rating: "五星十分制（每星 2 分），按平均分排，同分看评分人数。"
      }[tab];
      if ($("rankTip")) $("rankTip").textContent = tipText + "数据只存本机，随操作实时更新。";

      const rows = this.rows();
      if (!rows.length) {
        const empty = {
          clicks: "还没有人开始游戏，去玩一局就能上榜啦～",
          comments: "还没有评论，进游戏后打开评论区说两句吧～",
          rating: "还没有评分，点开任意游戏打星即可上榜～"
        }[tab];
        wrap.innerHTML = `<p class="rank-empty">${empty}</p>`;
        return;
      }

      wrap.innerHTML = rows.slice(0, TOP_N).map((r, i) => {
        const g = r.game;
        const cover = g.icon || g.cover || "assets/img/frog-stand.jpg";
        let sub = "", value = "";
        if (tab === "clicks") {
          sub = `占全部点击 ${(r.share * 100).toFixed(1)}%`;
          value = `${r.clicks} 次`;
        } else if (tab === "comments") {
          sub = g.addedBy === "admin" ? "管理员添加" : "官方精选";
          value = `${r.comments} 条`;
        } else {
          sub = `${r.ratingCount} 人评分`;
          value = `${r.rating.toFixed(1)} 分`;
        }
        return `<div class="rank-row" data-rank-play="${g.id}" title="点开《${esc(g.name)}》">
          <span class="rank-no">${i + 1}</span>
          <img class="rank-cover" src="${cover}" alt="" loading="lazy"
               onerror="this.style.visibility='hidden'">
          <div class="rank-main">
            <h4>${esc(g.name)}</h4>
            <span>${sub}</span>
          </div>
          <span class="rank-value">${value}</span>
        </div>`;
      }).join("");

      wrap.querySelectorAll("[data-rank-play]").forEach(el => {
        el.onclick = () => {
          const g = Store.getGames().find(x => x.id === el.dataset.rankPlay);
          if (g) Player.open(g);
        };
      });
    },

    setTab(tab, scroll) {
      this.tab = tab;
      document.querySelectorAll(".rank-tab").forEach(b => {
        const on = b.dataset.rank === tab;
        b.classList.toggle("active", on);
        b.setAttribute("aria-selected", String(on));
      });
      const label = $("rankBoardName");
      if (label) label.textContent = { clicks: "点击榜", comments: "评论榜", rating: "评分榜" }[tab] || "点击榜";
      this.render();
      if (scroll) this.scrollToBoard();
    },

    scrollToBoard() {
      const el = $("rankSection");
      if (!el) return;
      const top = el.getBoundingClientRect().top + window.pageYOffset - 78;
      window.scrollTo({ top: top, behavior: "smooth" });
    },

    /* ---------- 试玩弹窗里的评分条 ---------- */
    updateRateUI() {
      const bar = $("rateBar");
      if (!bar) return;
      const g = window.Social && Social.game;
      if (!g) { bar.classList.add("hidden"); return; }
      bar.classList.remove("hidden");
      const mine = this.myRating(g.id);
      const { avg, count } = this.ratingOf(g.id);
      $("rateStars").querySelectorAll(".rate-star").forEach(s => {
        s.classList.toggle("on", Number(s.dataset.star) <= Math.round(mine / 2));
      });
      $("rateScore").textContent = mine
        ? `你的评分 ${mine} 分 · 平均 ${avg.toFixed(1)} 分（${count} 人）`
        : (count ? `平均 ${avg.toFixed(1)} 分（${count} 人）` : "暂无评分");
    },

    /* ---------- 实时：多标签页同步 ---------- */
    listen() {
      window.addEventListener("storage", e => {
        if (e.key === K_STATS || e.key === K_CMT) {
          this.render();
          this.updateRateUI();
        }
      });
    },

    init() {
      if (!$("rankList")) return;
      document.querySelectorAll(".rank-tab").forEach(b => {
        b.addEventListener("click", () => this.setTab(b.dataset.rank, true));
      });
      const stars = $("rateStars");
      if (stars) {
        stars.addEventListener("click", e => {
          const btn = e.target.closest(".rate-star");
          if (!btn) return;
          const g = window.Social && Social.game;
          if (!g) return;
          this.rate(g.id, Number(btn.dataset.star) * 2);
        });
      }
      if ($("rateBar")) $("rateBar").classList.add("hidden");
      this.listen();
      this.setTab(this.tab);
    }
  };

  /* 计数与刷新由调用点显式触发，不在此改写 Player / Social 的方法 */
  window.Rank = Rank;
  Rank.init();
})();
