// The first few seconds after an island grid loses something, worked out in steps of a hundredth of a second.
// f: frequency in Hz. Energy stored in everything that spins (MW·s) decides how quickly it moves when supply and demand don't match.
var Fast = (() => {
  const F0 = 60, DT = 0.01, SLOW = 7, STAGES = [59.3, 59.0, 58.7, 58.4, 58.1], LOW = 57.3, HIGH = 62.2, LONG = 7;
  // o: loads [{id, name, mw}] in the order they'd be switched off, sun, batt {size, e, p}, diesels [{size, p, on}], wheel (MW·s), droop (%), lost (MW gone at t = 0), jump (MW of extra demand)
  function make(o) {
    const M = { t: -0.8, f: F0, o, loads: o.loads.map(l => ({ ...l, on: l.on !== false })), sun: o.sun || 0, tie: o.tie || 0, pb: o.batt ? o.batt.p || 0 : 0, set: 0, log: [], shed: [], min: F0, max: F0, dead: false, over: false, low: 0, stage: 0, hand: 0 };
    M.ds = (o.diesels || []).map(d => ({ size: d.size, on: d.on, p: d.on ? d.p || 0 : 0, base: d.on ? d.p || 0 : 0 }));
    M.spin = (o.wheel || 0) + M.ds.reduce((s, d) => s + (d.on ? d.size * 4 : 0), 0) + 3 + 0.35 * M.loads.reduce((s, l) => s + l.mw, 0); return M;
  }
  const demand = M => M.loads.reduce((s, l) => s + (l.on ? l.mw : 0), 0) + (M.jump || 0), supply = M => M.sun + M.tie + M.pb + M.ds.reduce((s, d) => s + d.p, 0);
  function step(M) {
    if (M.over) return; const o = M.o, was = M.t; M.t += DT;
    if (was < 0 && M.t >= 0) { M.tie = 0; if (o.loseSun) M.sun *= 1 - o.loseSun; if (o.jump) M.jump = o.jump; if (o.trip !== undefined && M.ds[o.trip]) { M.ds[o.trip].on = false; M.ds[o.trip].p = 0; M.spin -= M.ds[o.trip].size * 4; } }
    const err = (F0 - M.f) / F0;
    if (M.t >= 0) {
      // batteries answer almost at once, full power by half a hertz away from 60
      if (o.batt && o.batt.size) { const want = Math.max(-o.batt.size, Math.min(o.batt.e > 0.05 ? o.batt.size : 0, (o.batt.p || 0) + o.batt.size * (F0 - M.f) / 0.5)); M.pb += (want - M.pb) * DT / 0.08; }
      // engines answer by droop: the lower the frequency, the wider they open the throttle, but fuel and steam take time
      for (const d of M.ds) if (d.on) { const share = d.size / Math.max(1, M.ds.reduce((s, q) => s + (q.on ? q.size : 0), 0)), want = Math.max(0, Math.min(d.size, d.base + M.set * share + d.size * err / ((o.droop || 5) / 100))); d.th = (d.th === undefined ? d.p : d.th) + (want - (d.th === undefined ? d.p : d.th)) * DT / 0.3; d.p += (d.th - d.p) * DT / 0.38; }
      // slow correction back toward 60 once things settle
      if (M.t > 2 && M.ds.some(d => d.on)) M.set += Math.max(-1, Math.min(1, (F0 - M.f) * 1.5)) * DT * 1.6;
    }
    const D = demand(M) * (1 + 0.012 * (M.f - F0)), P = supply(M); M.f += F0 * (P - D) / (2 * M.spin) * DT * (M.t < 0 ? 0 : 1); M.gap = P - D;
    if (M.t >= 0) { M.min = Math.min(M.min, M.f); M.max = Math.max(M.max, M.f);
      // relays switch neighborhoods off by themselves when frequency falls too far
      if (M.stage < STAGES.length && M.f < STAGES[M.stage]) { M.low += DT; if (M.low >= 0.06) { const l = M.loads.find(l => l.on); if (l) { l.on = false; l.auto = true; M.shed.push(l); } M.stage++; M.low = 0; } } else M.low = 0;
      if (M.f < LOW || M.f > HIGH) { M.dead = true; M.over = true; for (const l of M.loads) l.on = false; }
    }
    if (Math.round(M.t * 100) % 3 === 0) M.log.push([M.t, M.f]); if (M.t >= LONG) M.over = true;
  }
  const rocof = M => F0 * (M.gap || 0) / (2 * M.spin);
  const run = o => { const M = make(o); while (!M.over) step(M); return M; };
  const flip = (M, i) => { const l = M.loads[i]; if (!l || M.over) return; l.on = !l.on; l.auto = false; M.hand++; const k = M.shed.indexOf(l); if (!l.on && k < 0) M.shed.push(l); if (l.on && k >= 0) M.shed.splice(k, 1); };

  // ---- the picture: a dial, the last few seconds as a graph, and supply against demand ----
  function draw(M, w) {
    const h = 238, gx = 44, gw = w - gx - 14, gy = 12, gh = 138, Y = f => gy + (61 - Math.max(57.2, Math.min(61, f))) / 3.8 * gh, X = t => gx + (t + 0.8) / (LONG + 0.8) * gw, col = M.dead ? '#d92d0a' : Math.abs(M.f - 60) < 0.5 ? '#2f9e63' : M.f > 59.3 ? '#e8790c' : '#d92d0a', D = M.dead ? 0 : demand(M), P = M.dead ? 0 : supply(M), mx = Math.max(6, ...[D, P, M.top || 0]); M.top = mx;
    const parts = [[M.tie, '#8d9aa5', 'Cable'], [M.sun, '#f2b632', 'Sun'], [M.ds.reduce((s, d) => s + d.p, 0), '#c4553a', 'Engines'], [Math.max(0, M.pb), '#7a5bd0', 'Battery']]; let bx = gx, bar = ''; if (!M.dead) for (const [v, c] of parts) { const bw = Math.max(0, v) / mx * gw; bar += `<rect x="${bx.toFixed(1)}" y="196" width="${bw.toFixed(1)}" height="15" fill="${c}"/>`; bx += bw; }
    const step = Math.max(1, Math.floor(M.log.length / 170)), pts = M.log.filter((_, i) => i % step === 0 || i === M.log.length - 1);
    return `<svg viewBox="0 0 ${w} ${h}" width="100%" style="display:block" role="img" aria-label="Frequency ${M.f.toFixed(2)} hertz"><rect x="${gx}" y="${Y(60.5)}" width="${gw}" height="${Y(59.5) - Y(60.5)}" fill="#2f9e6326"/><rect x="${gx}" y="${Y(59.3)}" width="${gw}" height="${gy + gh - Y(59.3)}" fill="#d92d0a14"/>${[61, 60, 59, 58].map(f => `<path d="M${gx} ${Y(f)}H${gx + gw}" stroke="currentColor" opacity="${f === 60 ? 0.5 : 0.16}"/><text x="${gx - 6}" y="${Y(f) + 5}" font-size="13" text-anchor="end" fill="currentColor">${f}</text>`).join('')}<path d="M${gx} ${Y(59.3)}H${gx + gw}" stroke="#d92d0a" stroke-dasharray="5 4"/><text x="${gx + gw}" y="${Y(59.3) + 15}" font-size="12.500" text-anchor="end" fill="currentColor">Places switch off below here</text>${pts.length > 1 ? `<path d="M${pts.map(p => `${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join('L')}" fill="none" stroke="${col}" stroke-width="3.5" stroke-linejoin="round"/>` : ''}<circle cx="${X(M.t)}" cy="${Y(M.f)}" r="6" fill="${col}" stroke="#fff" stroke-width="2"/><text x="${gx + 4}" y="${gy + 20}" font-size="23" font-weight="700" fill="${col}">${M.dead ? 'Blackout' : M.f.toFixed(2) + ' Hz'}</text><text x="${gx}" y="172" font-size="13" fill="currentColor">Demand, ${D.toFixed(1)} MW</text><rect x="${gx}" y="177" width="${D / mx * gw}" height="13" fill="#12302b" opacity=".55"/>${bar}<text x="${gx}" y="${h - 8}" font-size="13" fill="currentColor">Supply, ${P.toFixed(1)} MW</text></svg>`;
  }
  const keys = '<p class="keys"><span><i style="background:#8d9aa5"></i>Cable</span><span><i style="background:#f2b632"></i>Sun</span><span><i style="background:#c4553a"></i>Engines</span><span><i style="background:#7a5bd0"></i>Battery</span></p>';
  return { make, step, run, flip, draw, keys, demand, supply, rocof, SLOW, LONG, STAGES, DT };
})();
if (typeof module !== 'undefined') { module.exports = Fast; globalThis.Fast = Fast; }
