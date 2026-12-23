/* ==========================================================
 * 玩转奶蛙 · 运行观测
 * 记录关键操作的次数、失败数与耗时，供 health.html 与排查使用。
 * 数据只存本机 localStorage，键 naiwa_obs_v1，最多保留最近 200 条。
 * ========================================================== */
const Obs = {
  STORE: "naiwa_obs_v1",
  MAX: 200,

  now() {
    return (window.performance && performance.now) ? performance.now() : Date.now();
  },

  list() {
    try {
      const a = JSON.parse(localStorage.getItem(this.STORE) || "[]");
      return Array.isArray(a) ? a : [];
    } catch (e) { return []; }
  },

  /* 记一条操作：name 操作名，ms 耗时毫秒，ok 是否成功，meta 摘要（可选） */
  record(name, ms, ok, meta) {
    const row = {
      t: Date.now(),
      name: String(name || "unknown"),
      ms: Math.round((Number(ms) || 0) * 10) / 10,
      ok: ok !== false
    };
    if (meta) row.meta = String(meta).slice(0, 80);
    const a = this.list();
    a.push(row);
    try { localStorage.setItem(this.STORE, JSON.stringify(a.slice(-this.MAX))); } catch (e) { /* 写不进去时放弃，不打断主流程 */ }
    return row;
  },

  /* 汇总：总数、失败数、总耗时，以及按操作名分组的次数/失败/平均与最大耗时 */
  summary() {
    const a = this.list();
    const byName = {};
    let fails = 0, totalMs = 0;
    for (const r of a) {
      const ms = Number(r.ms) || 0;
      const b = byName[r.name] || (byName[r.name] = { count: 0, fails: 0, totalMs: 0, maxMs: 0, avgMs: 0 });
      b.count++;
      b.totalMs += ms;
      b.maxMs = Math.max(b.maxMs, ms);
      if (r.ok === false) { b.fails++; fails++; }
      totalMs += ms;
    }
    Object.keys(byName).forEach(k => {
      const b = byName[k];
      b.avgMs = Math.round((b.totalMs / b.count) * 10) / 10;
      b.totalMs = Math.round(b.totalMs * 10) / 10;
      b.maxMs = Math.round(b.maxMs * 10) / 10;
    });
    return {
      total: a.length,
      fails,
      totalMs: Math.round(totalMs * 10) / 10,
      byName,
      lastTs: a.length ? a[a.length - 1].t : 0
    };
  },

  clear() {
    try { localStorage.removeItem(this.STORE); } catch (e) { /* 忽略 */ }
  }
};

window.Obs = Obs;
window.addEventListener("error", e => {
  Obs.record("window.error", 0, false, (e && e.message) || "脚本错误");
});
window.addEventListener("unhandledrejection", e => {
  Obs.record("promise.reject", 0, false, (e && e.reason && e.reason.message) || "未处理的异步错误");
});
