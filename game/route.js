// Finds the shortest legal way for a line to reach a spot, tile by tile, so a thumb only has to say where.
// Follows the same rules as Sim.check: no diagonals, no going through buildings, cross other lines straight over.
const Route = (() => {
  const D = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  const takes = (n, kv) => n.type === 'pole' ? n.kv === kv : n.type !== 'mark' && Sim.TYPES[n.type].kv.includes(kv);
  // path is what has been settled so far. Returns the tiles to add to reach (x, y), or null when there is no way.
  function find(S, kv, start, path, x, y) {
    const L = Sim.LV(S), sn = start.id && Sim.node(S, start.id), goal = Sim.nodeAt(S, x, y), key = (a, b) => a + b * L.w;
    if (!Sim.inMap(L, x, y) || (goal && (goal === sn || !takes(goal, kv)))) return null;
    const lines = new Map(), solid = new Map(), used = new Set(path.map(p => key(...p))), plot = n => { const o = []; for (let i = 0; i < (n.w || 1); i++) for (let j = 0; j < (n.h || 1); j++) o.push([n.x + i, n.y + j]); return o; };
    for (const n of S.nodes) if (!n.hidden) for (const p of plot(n)) solid.set(key(...p), n);
    for (const p of sn ? plot(sn) : [[start.x, start.y]]) used.add(key(...p));
    // a line already on the map can only be crossed at a right angle, so note which way it runs. -1 can't be crossed.
    for (const l of S.lines) { const f = Sim.full(l); l.path.forEach((p, i) => { const k = key(...p), a = f[i], b = f[i + 2]; lines.set(k, lines.has(k) || !a || !b ? -1 : a[1] === b[1] ? 0 : a[0] === b[0] ? 1 : -1); }); }
    // cheapest first. A state is a tile plus the direction it was entered from. Turns and crossings cost a little extra.
    const best = new Map(), from = new Map(), heap = [], swap = (i, j) => { [heap[i], heap[j]] = [heap[j], heap[i]]; };
    const push = q => { let i = heap.push(q) - 1; while (i && heap[i][0] < heap[(i - 1) >> 1][0]) { swap(i, (i - 1) >> 1); i = (i - 1) >> 1; } };
    const pop = () => { const top = heap[0], end = heap.pop(); if (heap.length) { heap[0] = end; for (let i = 0; ;) { let m = i; for (const c of [2 * i + 1, 2 * i + 2]) if (c < heap.length && heap[c][0] < heap[m][0]) m = c; if (m === i) break; swap(i, m); i = m; } } return top; };
    const go = (cx, cy, d0, cost, first, back) => {
      const over = !first && lines.has(key(cx, cy)); // on top of another line: keep going straight
      for (let d = 0; d < 4; d++) {
        if (over && d !== d0) continue; const nx = cx + D[d][0], ny = cy + D[d][1], k = key(nx, ny); if (!Sim.inMap(L, nx, ny) || used.has(k)) continue;
        const n = solid.get(k), at = goal ? n === goal : nx === x && ny === y, run = lines.get(k); if (n && !at) continue;
        if (first && sn && !n && Sim.faceError(S, sn, kv, nx, ny)) continue; if (n && !(first && sn && sn.type !== 'pole') && Sim.faceError(S, n, kv, cx, cy)) continue;
        if (run !== undefined && !at && (run < 0 || run === d % 2)) continue;
        const c = cost + 1 + (d0 >= 0 && d0 !== d ? 0.02 : 0) + (run !== undefined && !at ? 0.3 : 0), s = k * 4 + d; if (best.get(s) <= c) continue; best.set(s, c); from.set(s, back); push([c, nx, ny, d, at]);
      }
    };
    if (path.length) { const p = path[path.length - 1], q = path[path.length - 2]; go(...p, q ? D.findIndex(d => d[0] === p[0] - q[0] && d[1] === p[1] - q[1]) : -1, 0, false, null); }
    else for (const p of sn ? plot(sn) : [[start.x, start.y]]) go(...p, -1, 0, true, null);
    while (heap.length) {
      const [c, cx, cy, d, at] = pop(), s = key(cx, cy) * 4 + d; if (c > best.get(s)) continue;
      if (at) { const out = []; for (let k = s; k !== null; k = from.get(k)) { const t = k >> 2; out.unshift([t % L.w, Math.floor(t / L.w)]); } return out; }
      go(cx, cy, d, c, false, s);
    }
    return null;
  }
  return { find, takes };
})();
if (typeof module !== 'undefined') module.exports = Route;
