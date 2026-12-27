// Rules of the power company. No drawing here, so it runs in a browser or in Node.
// Time is counted in ticks of 0.1 game hours. Days start at 06:00.
var Sim = (() => {
  const TICK = 0.1, DAYK = 240, START = 60, DIM = 0.93, MELT = 2.4;
  const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
  // r and x: per unit (100 MVA base) per km. mul: price against a wooden pole line. hpt: crew hours per tile.
  const KV = {
    12: { name: 'LV pole line', cap: 10, r: 0.139, x: 0.243, mul: 1, hpt: 1.5 },
    69: { name: 'HV tower line', cap: 50, r: 0.0042, x: 0.0084, mul: 2, hpt: 1 }
  };
  const LAND = { grass: 1000, sand: 1000, road: 1000, wood: 1500, hill: 2000, river: 3000 }, CROSS = 1500, SPLIT = 500;
  const TYPES = {
    plant: { name: 'Power plant', kv: [12, 69] }, sub: { name: 'Substation', kv: [12, 69], w: 2, h: 2, step: 25, max: 3, hours: 16 },
    pole: { name: 'Split pole' }, home: { name: 'Homes', kv: [12], weight: 1 }, shop: { name: 'Shops', kv: [12], weight: 2 },
    mark: { name: 'Landmark', kv: [] }, hospital: { name: 'Hospital', kv: [12], weight: 6 }, works: { name: 'Workshop', kv: [12], weight: 2 }, factory: { name: 'Factory', kv: [69], weight: 3 }, stand: { name: 'Test stand', kv: [69], weight: 2 },
    stadium: { name: 'Stadium', kv: [12], weight: 4 }, tailgate: { name: 'Tailgates', kv: [12], weight: 1 }, corner: { name: 'Shops', kv: [12], weight: 2 }, campus: { name: 'Campus', kv: [12], weight: 2 }, motor: { name: 'Factory', kv: [12], weight: 2 }, data: { name: 'Data center', kv: [69], weight: 4 }, hotel: { name: 'Hotels', kv: [12], weight: 2 }
  };
  // Power plants, worked out as a heat balance. The boiler makes heat, hot steam turns part of it into motion, and the rest has to be carried off by cooling.
  // parts: name, starting size, step, cost of a step, biggest size. heat parts are in MW of heat, the others in MW of electricity.
  // steam: how hot it gets, in °F. price: dollars per MWh of heat in the fuel.
  const STEAM = [700, 850, 1000, 1100], COLD = 311, REAL = 0.62;
  const PLANTS = {
    gas: { name: 'Natural gas plant', short: 'Gas', cost: 36000, hours: 14, price: 16.56, eta: 0.36, parts: { turbine: ['Gas turbine', 16, 8, 8000, 48], gen: ['Generator', 16, 8, 8000, 48] }, water: false },
    coal: { name: 'Coal plant', short: 'Coal', cost: 52000, hours: 24, price: 9.23, steam: 1, hotter: 12000, parts: { boiler: ['Boiler', 68, 28, 8000, 180, 1], cool: ['Cooling', 44, 20, 6000, 124, 1], turbine: ['Steam turbine', 24, 10, 9000, 60], gen: ['Generator', 24, 10, 8000, 60] }, water: true },
    nuclear: { name: 'Nuclear plant', short: 'Nuclear', cost: 90000, hours: 40, price: 2.34, temp: 600, parts: { boiler: ['Reactor', 172, 68, 16000, 376, 1], cool: ['Cooling', 122, 48, 10000, 266, 1], turbine: ['Steam turbine', 50, 20, 16000, 110], gen: ['Generator', 50, 20, 12000, 110] }, water: true }
  }, RENEW = {
    solar: { name: 'Solar farm', short: 'Solar', cost: 18000, hours: 10, size: 10, add: 5, up: 8000, max: 45, water: false },
    wind: { name: 'Wind farm', short: 'Wind', cost: 26000, hours: 16, size: 10, add: 5, up: 11000, max: 35, water: true },
    battery: { name: 'Battery', short: 'Battery', cost: 22000, hours: 8, size: 8, add: 4, up: 6000, max: 32, store: 16, addE: 16, upE: 7000, maxE: 112, water: false },
    diesel: { name: 'Diesel engines', short: 'Diesel', cost: 20000, hours: 10, size: 8, add: 4, up: 8000, max: 24, water: false },
    wheel: { name: 'Flywheel', short: 'Flywheel', cost: 12000, hours: 8, size: 60, add: 60, up: 9000, max: 240, water: false }
  }, DIESEL = 130, SPARE = 1.15, CC = 18000, SCRUB = 14000, UPH = 9;
  for (const K of Object.values(PLANTS)) K.fuel = Math.round(K.price / (K.eta || carnot(K.temp || STEAM[K.steam])));
  // the best any engine could do between two temperatures, times what real plants manage of that
  function carnot(F) { return REAL * (1 - COLD / kelvin(F)); }
  function kelvin(F) { return (F - 32) * 5 / 9 + 273; }
  const RIVAL = 'Crimson Power & Light';
  const LV = S => Levels.find(l => l.id === S.level);
  const inMap = (L, x, y) => x >= 0 && y >= 0 && x < L.w && y < L.h;
  const rnd = S => { S.seed = (S.seed + 0x6D2B79F5) | 0; let t = Math.imul(S.seed ^ (S.seed >>> 15), 1 | S.seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

  // ---- time ----
  const hour = S => (S.k / 10) % 24, day = S => Math.floor((S.k - START) / DAYK) + 1;
  const openK = d => d <= 1 ? START : (d - 1) * DAYK + 80;
  const USERS = new Set(['home', 'shop', 'hospital', 'works', 'factory', 'stand', 'stadium', 'tailgate', 'corner', 'campus', 'motor', 'data', 'hotel']), isUser = n => USERS.has(n.type), isOpen = (S, n) => !isUser(n) || S.k >= openK(n.day);
  // kickoff hour on this day, or 0. Left out, a curve assumes a 6 pm kickoff, the hardest one to cover.
  const kick = (S, d) => { const g = LV(S).games; return (g && g[d === undefined ? Math.floor((S.k - START) / DAYK) + 1 : d]) || 0; };
  const ramp = (v, a, b) => Math.max(0, Math.min(1, (v - a) / (b - a)));
  function curve(type, h, g = 18) {
    if (type === 'stadium' || type === 'tailgate' || type === 'corner') { const t = (h < 6 ? h + 24 : h) - g, shop = 0.2 + 0.8 * Math.exp(-(((h - 13) / 4) ** 4));
      if (type === 'stadium') return !g ? 0.12 : 0.12 + 0.28 * ramp(t, -4, -2.5) * (1 - ramp(t, 4, 5)) + 0.6 * ramp(t, -0.8, 0) * (1 - ramp(t, 3.3, 4));
      if (type === 'tailgate') return !g ? 0.05 : 0.05 + 0.95 * ramp(t, -8, -5) * (1 - 0.85 * ramp(t, -1, 0.2)) * (1 - 0.15 * ramp(t, 3, 4)) * (1 - ramp(t, 6, 8)) + 0.45 * ramp(t, 3.2, 4) * (1 - ramp(t, 5.5, 7.5));
      return !g ? shop : Math.min(1, 0.7 * shop + 0.95 * ramp(t, 3, 4) * (1 - ramp(t, 6.5, 8.5))); }
    if (type === 'data') return 0.97 + 0.03 * Math.exp(-(((h - 15) / 4) ** 2));
    if (type === 'hotel') { const hh = h < 3 ? h + 24 : h; return 0.4 + 0.32 * Math.exp(-(((h - 15.5) / 3.4) ** 2)) + 0.56 * Math.exp(-(((hh - 20) / 2.6) ** 2)); }
    if (type === 'campus') return 0.35 + 0.65 * Math.exp(-(((h - 13) / 5) ** 4));
    if (type === 'shop') return 0.2 + 0.8 * Math.exp(-(((h - 13) / 4) ** 4));
    if (type === 'hospital') return 0.78 + 0.22 * Math.exp(-(((h - 13) / 5) ** 4));
    if (type === 'factory' || type === 'motor') return h >= 6 && h < 22 ? 1 : 0.6;
    if (type === 'works') return 0.25 + 0.75 * Math.exp(-(((h - 11.5) / 4.6) ** 6));
    if (type === 'stand') return (h >= 10 && h < 12) || (h >= 15 && h < 16) ? 1 : 0.18;
    const hh = h < 3 ? h + 24 : h; return 0.42 + 0.2 * Math.exp(-(((hh - 7.5) / 1.8) ** 2)) + 0.58 * Math.exp(-(((hh - 19.5) / 2.8) ** 2));
  }

  // ---- new city ----
  function fresh(id, seed) {
    const L = Levels.find(l => l.id === id);
    const S = { v: 3, level: id, rev: L.rev, k: START, seed: seed === undefined ? (Math.random() * 1e9) | 0 : seed, money: L.budget, crews: L.crews || 1, nodes: [], lines: [], jobs: [], next: 1,
      good: 0, low: 0, risk: [], ev: null, step: 0, seen: {}, over: null, tally: null, reports: [], morning: true };
    for (const n of L.nodes) { const m = { id: S.next++, lvl: 1, ready: true, w: 3, h: 3, ...n }; if (isUser(m)) { m.mw = Math.round((m.lo + rnd(S) * (m.hi - m.lo)) * 2) / 2; m.out = 0; if (m.tank) m.gas = m.tank; } if (m.parts) m.parts = { ...m.parts }; S.nodes.push(m); }
    if (L.oil) S.oil = L.oil[0]; if (L.renew) { S.sky = []; S.wind = []; }
    for (let d = 1; d <= (L.days || 0) + 2; d++) S.risk[d] = L.events && d >= L.events ? (L.risks || [0.1, 0.35, 0.7])[Math.floor(rnd(S) * 3)] : 0;
    if (L.renew) for (let d = 1; d <= (L.days || 8) + 2; d++) { const r = rnd(S); S.sky[d] = L.train ? 0.95 : S.risk[d] > 0.5 ? 0.35 : r < 0.5 ? 0.95 : r < 0.85 ? 0.65 : 0.35; S.wind[d] = Math.round((0.25 + rnd(S) * 0.65) * 100) / 100; }
    for (const l of L.lines || []) { const a = S.nodes[l.a], b = S.nodes[l.b]; S.lines.push({ id: S.next++, a: a.id, b: b.id, kv: l.kv || 12, n: l.n || 1, from: l.from, to: l.to, path: l.path, cross: [], ready: true, heat: 0, cost: l.path.length * 1000 }); }
    if (L.rival) { S.price = L.rate; S.said = []; for (const n of S.nodes) if (picky(n) && n.day === 2) n.won = true; }
    if (L.shift) { S.wx = []; if (!L.train) for (let d = 2; d <= L.days; d++) { const r = rnd(S); S.wx[d] = r < 0.38 ? 'hot' : r < 0.7 ? 'cool' : ''; } }
    if (L.storm) hurSetup(S);
    dawn(S); solve(S); return S;
  }

  // ---- lookups ----
  const node = (S, id) => S.nodes.find(n => n.id === id), line = (S, id) => S.lines.find(l => l.id === id), named = (S, s) => S.nodes.find(n => n.name === s);
  const nameOf = n => n.name || TYPES[n.type].name;
  const lineName = (S, l) => `${nameOf(node(S, l.a))} to ${nameOf(node(S, l.b))}`;
  const covers = (n, x, y) => n.type === 'pole' ? n.x === x && n.y === y : x >= n.x && y >= n.y && x < n.x + n.w && y < n.y + n.h;
  const nodeAt = (S, x, y) => S.nodes.find(n => !n.hidden && covers(n, x, y));
  const linesAt = (S, x, y) => S.lines.filter(l => l.path.some(p => p[0] === x && p[1] === y));
  const full = l => [l.from, ...l.path, l.to];
  // share of its power a line this long turns to heat when it is full
  const wasteFull = (S, kv, tiles) => KV[kv].r * (tiles + 1) * LV(S).km * KV[kv].cap / 100;
  // Reactive power. pf: how much of the current a place draws does real work. Motors and transformers need the rest to build magnetic fields.
  const PF = { home: 0.96, shop: 0.92, corner: 0.92, campus: 0.93, hospital: 0.92, works: 0.8, factory: 0.78, motor: 0.7, stand: 0.8, stadium: 0.95, tailgate: 0.96, data: 0.97, hotel: 0.94 }, tanOf = n => Math.sqrt(1 - PF[n.type] ** 2) / PF[n.type], BANK = 3;
  // how much of a line is used up: MW alone in the early cities, MVA once motors come in
  const amt = l => l.s === undefined ? Math.abs(l.p || 0) : l.s;
  // the last few steps from a capacitor bank into a building run in thick cable, so they never hold anything up
  const lineCap = l => KV[l.kv].cap * l.n * (l.stub ? 2 : 1), subCap = n => TYPES.sub.step * n.lvl;
  const live = l => l.ready && !l.broken && !(l.down > 0);
  const job = (S, id, kind) => S.jobs.find(j => j.ref === id && (!kind || j.kind === kind));
  const working = (S, j) => S.jobs.indexOf(j) < S.crews;

  // ---- substation sides: one side (two tiles) takes HV lines, the other three (six tiles) take LV lines ----
  const SIDES = [[1, 0], [0, 1], [-1, 0], [0, -1]], sideAt = (n, x, y) => x >= n.x + n.w ? 0 : y >= n.y + n.h ? 1 : x < n.x ? 2 : 3;
  const faces = n => { const o = []; for (let i = 0; i < 2; i++) o.push([n.x + 2, n.y + i, 0], [n.x + i, n.y + 2, 1], [n.x - 1, n.y + i, 2], [n.x + i, n.y - 1, 3]); return o; };
  const taken = (S, n, x, y) => S.lines.some(l => { const p = l.a === n.id ? l.path[0] : l.b === n.id ? l.path[l.path.length - 1] : null; return p && p[0] === x && p[1] === y; });
  function faceError(S, n, kv, x, y) {
    if (n.type !== 'sub') return ''; const hv = sideAt(n, x, y) === n.side;
    return kv === 69 && !hv ? 'HV lines connect to the blue HV side' : kv === 12 && hv ? 'That’s the HV side. LV lines use the other three sides' : taken(S, n, x, y) ? 'Another line already connects there' : '';
  }
  // point the HV side at the plant unless told otherwise
  function autoSide(S, x, y) { const p = S.nodes[0], dx = p.x + 1 - x - 0.5, dy = p.y + 1 - y - 0.5; return Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 0 : 2) : dy > 0 ? 1 : 3; }
  const degree = (S, n) => S.lines.filter(l => l.a === n.id || l.b === n.id).length;

  // ---- drawing a route ----
  // start: { id } for a building or split pole, or { line, x, y } to branch off a line. path: tiles in order.
  function check(S, kv, start, path) {
    const L = LV(S), K = KV[kv], R = { err: '', tiles: 0, cost: 0, hours: 0, cross: [], end: null }, fail = e => { R.err = R.err || e; return R; };
    const sn = start.id && node(S, start.id), sl = start.line && line(S, start.line);
    if (sn && !(sn.type === 'pole' ? sn.kv === kv : TYPES[sn.type].kv.includes(kv))) return fail(`${nameOf(sn)} can’t take ${kv} kV`);
    if (sl && sl.kv !== kv) return fail('Different voltages can’t join. Use a substation');
    if (sl) { const e = splitError(S, sl); if (e) return fail(e); }
    if (!path.length) return fail('Drag along the tiles to draw a route');
    const seen = new Set();
    for (let i = 0; i < path.length; i++) {
      const [x, y] = path[i], last = i === path.length - 1, key = x + ',' + y, prev = i ? path[i - 1] : null, next = path[i + 1];
      R.at = [x, y]; if (!inMap(L, x, y)) return fail('Outside the map');
      if (seen.has(key)) return fail('The route crosses itself'); seen.add(key);
      if (prev ? Math.abs(prev[0] - x) + Math.abs(prev[1] - y) !== 1 : !touches(sn || { type: 'pole', x: start.x, y: start.y }, x, y)) return fail('Start right beside the building');
      if (!i && sn && !covers(sn, x, y) && !nodeAt(S, x, y)) { const e = faceError(S, sn, kv, x, y); if (e) return fail(e); }
      const n = nodeAt(S, x, y), ls = linesAt(S, x, y);
      if (n) {
        if (!last) return fail(n.type === 'pole' ? 'Go around the split pole, or end there' : `${nameOf(n)} is in the way`);
        if (n === sn) return fail('That goes back to where it started');
        if (n.type === 'pole' ? n.kv !== kv : !TYPES[n.type].kv.includes(kv)) return fail(n.type === 'pole' ? 'Different voltages can’t join' : n.type === 'mark' ? `${nameOf(n)} is in the way` : `${nameOf(n)} can’t take ${kv} kV. Use a substation`);
        const from = prev || (sn && sn.type === 'pole' ? [sn.x, sn.y] : sl ? [start.x, start.y] : null), fe = from && faceError(S, n, kv, ...from); if (fe) return fail(fe);
        R.end = { id: n.id, at: [x, y] }; break;
      }
      if (ls.length && last) {
        const l = ls[0]; if (l.kv !== kv) return fail('Different voltages can’t join. Cross straight over instead'); if (ls.length > 1) return fail('Two lines already meet here'); if (l === sl) return fail('That goes back to the same line');
        const e = splitError(S, l); if (e) return fail(e); R.end = { line: l.id, at: [x, y] }; R.cost += SPLIT; R.hours += 1; break;
      }
      R.tiles++; R.cost += LAND[L.terrain(x, y)] * K.mul; R.hours += K.hpt;
      if (ls.length) {
        if (ls.length > 1) return fail('Two lines already cross here');
        const f = full(ls[0]), j = f.findIndex(p => p[0] === x && p[1] === y), a = f[j - 1], b = f[j + 1], p0 = prev || (sl ? [start.x, start.y] : null);
        const straightOld = a[0] === b[0] || a[1] === b[1], oldH = a[1] === b[1], straightNew = next && p0 && (p0[0] === next[0] || p0[1] === next[1]), newH = next && next[1] === y;
        if (!straightOld || !straightNew || oldH === newH) return fail('Another line is in the way at the red tile. Go around it, or cross it straight over at a right angle');
        R.cross.push([x, y]); R.cost += CROSS * K.mul; R.hours += 2;
      }
    }
    R.at = null; if (sl) { R.cost += SPLIT; R.hours += 1; }
    // a line can stop on open ground and be finished later
    if (!R.end) { const q = path[path.length - 1]; if (path.length < 2) return fail('Keep going along the tiles'); if (L.terrain(...q) === 'river') return fail('Keep going. A line can’t stop in the water'); R.end = { loose: true, at: q }; }
    if (!R.tiles) { const e = node(S, R.end.id), lo = n => !!(n && n.loose && degree(S, n) === 1); if (sn && e && lo(sn) !== lo(e) && (lo(sn) ? e : sn).type !== 'pole') { R.join = lo(sn) ? [sn.id, e.id] : [e.id, sn.id]; if (faceError(S, lo(sn) ? e : sn, kv, (lo(sn) ? sn : e).x, (lo(sn) ? sn : e).y)) return fail(faceError(S, lo(sn) ? e : sn, kv, (lo(sn) ? sn : e).x, (lo(sn) ? sn : e).y)); return R; } return fail('Leave at least one tile for the line'); }
    if (S.money < R.cost) return fail('Not enough money');
    return R;
  }
  const touches = (n, x, y) => n.type === 'pole' ? Math.abs(n.x - x) + Math.abs(n.y - y) === 1 : !covers(n, x, y) && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(d => covers(n, x + d[0], y + d[1]));
  const edge = (n, x, y) => { const d = [[1, 0], [-1, 0], [0, 1], [0, -1]].find(d => covers(n, x + d[0], y + d[1])); return [x + d[0], y + d[1]]; };
  const splitError = (S, l) => l.broken ? 'Fix that line before splitting it' : '';

  // cut a line in two at a tile and put a split pole there. Unfinished work is shared between the halves.
  function split(S, l, x, y) {
    const i = l.path.findIndex(p => p[0] === x && p[1] === y), P = { id: S.next++, type: 'pole', kv: l.kv, x, y, ready: true, w: 1, h: 1 }; S.nodes.push(P);
    const A = l.path.slice(0, i), B = l.path.slice(i + 1), part = (A.length + 0.5) / l.path.length, on = p => q => p.some(t => t[0] === q[0] && t[1] === q[1]);
    const m = { ...l, id: S.next++, a: P.id, from: [x, y], path: B, cross: l.cross.filter(on(B)), cost: l.cost * (1 - part) };
    l.cost *= part; l.b = P.id; l.to = [x, y]; l.path = A; l.cross = l.cross.filter(on(A)); S.lines.push(m);
    const j = job(S, l.id, 'line');
    if (j) { const done = j.total - j.left, t1 = j.total * part, t2 = j.total - t1, j2 = { ...j, ref: m.id, total: t2, left: Math.min(t2, t2 - Math.max(0, done - t1)) }; j.total = t1; j.left = Math.max(0.05, t1 - done); S.jobs.splice(S.jobs.indexOf(j) + 1, 0, j2); }
    const t = job(S, l.id, 'hard') || job(S, l.id, 'bury'); if (t) { const q = { ...t, id: S.next++, ref: m.id, total: t.total * (1 - part), left: t.left * (1 - part) }; t.total *= part; t.left *= part; S.jobs.splice(S.jobs.indexOf(t) + 1, 0, q); }
    return P;
  }

  // an open end right beside a building becomes the last tile of the line into it
  function attach(S, P, n) {
    const l = S.lines.find(l => l.a === P.id || l.b === P.id), t = [P.x, P.y];
    if (l.b === P.id) { l.path = [...l.path, t]; l.b = n.id; l.to = edge(n, ...t); } else { l.path = [t, ...l.path]; l.a = n.id; l.from = edge(n, ...t); } S.nodes = S.nodes.filter(k => k !== P);
  }
  // once both halves of an extended line are built, they become one line
  function tidy(S) {
    for (const P of S.nodes.filter(n => n.loose)) {
      const two = S.lines.filter(l => l.a === P.id || l.b === P.id).sort((a, b) => a.id - b.id); if (two.length !== 2 || !two.every(live)) continue; const [A, B] = two;
      const o = (l, end) => (end ? l.b : l.a) === P.id ? { a: l.a, b: l.b, from: l.from, to: l.to, path: l.path } : { a: l.b, b: l.a, from: l.to, to: l.from, path: [...l.path].reverse() }, f = o(A, true), g = o(B, false);
      if (f.a === g.b) { delete P.loose; delete P.name; continue; }
      for (const k of ['hard', 'bury']) if (!B[k] || !A[k]) { if (A[k] || B[k]) A[k] = false; }
      Object.assign(A, { a: f.a, from: f.from, b: g.b, to: g.to, path: [...f.path, [P.x, P.y], ...g.path], cross: [...A.cross, ...B.cross], cost: A.cost + B.cost, heat: Math.max(A.heat, B.heat) });
      S.lines = S.lines.filter(l => l !== B); S.nodes = S.nodes.filter(n => n !== P);
    }
  }

  // ---- plants ----
  const tempOf = n => PLANTS[n.kind].temp || STEAM[n.steam === undefined ? 0 : n.steam], effOf = n => { const K = PLANTS[n.kind]; return K.eta ? K.eta * (n.cc ? 1.5 : 1) : carnot(tempOf(n)); };
  // the electricity each part could support by itself. Boiler: heat times efficiency. Cooling: the waste heat it can carry off.
  const partMW = (n, k) => { const v = n.parts[k] * (k === 'gen' ? n.pf || 1 : 1), e = effOf(n); return k === 'boiler' ? v * e : k === 'cool' ? v * e / (1 - e) : v * (k === 'turbine' && n.cc ? 1.5 : 1); }, plantCap = n => isRenew(n) || isTie(n) ? n.avail || 0 : n.parts ? Math.floor(Math.min(...Object.keys(n.parts).map(k => partMW(n, k))) * 10 + 1e-6) / 10 : Infinity;
  const weakest = n => { const c = plantCap(n); return Object.keys(n.parts).filter(k => partMW(n, k) < c + 0.11); }, fuelOf = (S, n) => n.kind === 'solar' ? 0 : n.kind === 'wind' ? 0.01 : n.kind === 'battery' ? (n.mode === 'price' ? 60 : 900) : n.kind === 'diesel' ? DIESEL : n.kind === 'wheel' ? 999 : isTie(n) ? tieCost(hour(S)) : n.parts ? PLANTS[n.kind].price / effOf(n) : LV(S).fuel || 0;
  // what each part would be doing at P MW, in its own units
  const duty = (n, k, P) => { const e = effOf(n); return k === 'boiler' ? P / e : k === 'cool' ? P / e - P : k === 'turbine' && n.cc ? P / 1.5 : P; };
  // the same plant once a list of upgrades is in. plan: { boiler: 1, steam: 2, cc: 1 }
  function after(n, plan) { if (n.kind in RENEW) { const K = RENEW[n.kind]; return { ...n, size: n.size + (plan.size || 0) * K.add, ...(n.store ? { store: n.store + (plan.store || 0) * K.addE } : {}) }; } const m = { ...n, parts: { ...n.parts } }; for (const k in plan) { if (!plan[k]) continue; if (k === 'cc' || k === 'scrub') m[k] = true; else if (k === 'steam') m.steam = Math.min(STEAM.length - 1, (m.steam || 0) + plan[k]); else m.parts[k] += PLANTS[n.kind].parts[k][2] * plan[k]; } return m; }
  const pending = (S, n) => { const p = {}; for (const j of S.jobs) if (j.kind === 'part' && j.ref === n.id) p[j.part] = (p[j.part] || 0) + 1; return p; };
  // ---- sun, wind and storage ----
  // the sun is up from about 6:20 to 6:40, highest at half past twelve. The sea breeze builds through the afternoon.
  const sun = h => Math.max(0, Math.sin(Math.PI * (h - 6.3) / 12.4)) ** 1.2 * (h > 6.3 && h < 18.7 ? 1 : 0), breeze = h => 0.5 + 0.5 * Math.exp(-(((h - 18) / 3.6) ** 2));
  // what the mainland charges, by the hour: cheap overnight, dear when everyone's home
  const tieCost = h => h < 6 || h >= 23 ? 28 : h >= 17 && h < 22 ? 105 : 48;
  const isRenew = n => n.kind in RENEW, isTie = n => n.kind === 'tie', ROUND = 0.9;
  function setAvail(S, ps, h) { const d = day(S); for (const n of ps) { if (n.kind === 'solar') n.avail = n.size * sun(h) * (S.sky ? S.sky[d] || 0.8 : 0.8) * (S.flat ? 1 : 0.95 + 0.05 * Math.sin(h * 5 + n.id)); else if (n.kind === 'wind') n.avail = n.size * breeze(h) * (S.wind ? S.wind[d] || 0.5 : 0.5) * (S.flat ? 1 : 0.9 + 0.1 * Math.sin(h * 3.1 + n.id)); else if (n.kind === 'battery') n.avail = Math.min(n.size, Math.max(0, n.e || 0) / TICK); else if (n.kind === 'diesel') n.avail = S.oil === undefined || S.oil > 0.05 ? n.size : 0; else if (n.kind === 'tie') n.avail = n.size; else if (n.kind === 'wheel') n.avail = 0; } }
  // batteries lose a tenth of what goes in
  const battStep = (S, dt) => { if (S.oil !== undefined) { let u = 0; for (const n of S.nodes) if (n.kind === 'diesel' && n.ready) u += Math.max(n.p || 0, S.isl && S.isl.spin ? n.size * 0.05 : 0); S.oil = Math.max(0, S.oil - u * dt); } for (const n of S.nodes) if (n.kind === 'battery' && n.ready) n.e = Math.max(0, Math.min(n.store, (n.e || 0) - (n.p > 0 ? n.p : n.p * ROUND) * dt)); };
  const sky = v => v > 0.85 ? 'Sunny' : v > 0.5 ? 'Partly cloudy' : 'Cloudy', gust = v => v > 0.65 ? 'Windy' : v > 0.4 ? 'Light breeze' : 'Calm';
  // ---- an island on its own ----
  const isl = S => S.isl || (S.isl = { droop: 5, spin: false, order: [] }), cutOff = S => S.nodes.some(n => isTie(n) && n.down > 0);
  // who gets switched off first when frequency drops: the player's list, with anyone new added by how badly they need power
  function shedOrder(S) { const I = isl(S), us = S.nodes.filter(n => isUser(n) && !n.hidden); I.order = I.order.filter(i => us.some(n => n.id === i)); for (const n of us.filter(n => !I.order.includes(n.id)).sort((a, b) => TYPES[a.type].weight - TYPES[b.type].weight || b.hi - a.hi)) { const at = I.order.findIndex(i => TYPES[node(S, i).type].weight > TYPES[n.type].weight); at < 0 ? I.order.push(n.id) : I.order.splice(at, 0, n.id); } return I.order; }
  // the grid exactly as it stands, handed to the fast simulation
  function fastSetup(S, kind) {
    const I = isl(S), ids = shedOrder(S), us = S.nodes.filter(n => isUser(n) && n.load > 0).sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)), P = S.nodes.filter(n => n.type === 'plant' && n.ready && !(n.down > 0) && S.lines.some(l => live(l) && (l.a === n.id || l.b === n.id))), of = k => P.filter(n => n.kind === k), sum = (a, f) => a.reduce((s, n) => s + f(n), 0), load = sum(us, n => n.load), sunP = sum(of('solar').concat(of('wind')), n => n.p || 0), b = of('battery');
    const ds = of('diesel').map(n => ({ size: n.size, on: I.spin || n.p > 0.1, p: Math.max(n.p || 0, I.spin ? n.size * 0.1 : 0) })), pb = sum(b, n => n.p || 0), rest = load - sunP - pb - sum(ds, d => d.on ? d.p : 0);
    const o = { loads: us.map(n => ({ id: n.id, name: n.name, mw: n.load })), sun: sunP, wheel: sum(of('wheel'), n => n.size), droop: I.droop, diesels: ds, batt: b.length ? { size: sum(b, n => n.size), e: sum(b, n => n.e || 0), p: pb } : null };
    if (kind === 'cut') o.tie = Math.max(0, rest); else { const on = ds.filter(d => d.on); if (on.length) on[0].p = Math.max(0, on[0].p + rest); else if (o.batt) o.batt.p += rest; }
    if (kind === 'cloud') o.loseSun = 0.65; if (kind === 'jump') o.jump = 2.5; if (kind === 'trip') o.trip = ds.findIndex(d => d.on); return o;
  }
  const nearWater = (L, x, y) => { for (let a = x - 3; a < x + 6; a++) for (let b = y - 3; b < y + 6; b++) if (inMap(L, a, b) && L.terrain(a, b) === 'river') return true; return false; };
  function plantError(S, kind, x, y) {
    const L = LV(S), K = PLANTS[kind] || RENEW[kind]; if (L.kinds && !L.kinds.includes(kind)) return 'Not in this city'; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { const a = x + i, b = y + j; if (!inMap(L, a, b)) return 'Outside the map'; const n = nodeAt(S, a, b); if (n) return `${nameOf(n)} is here`; if (linesAt(S, a, b).length) return 'A line is in the way'; if (L.terrain(a, b) === 'river') return 'Needs dry land'; if (L.terrain(a, b) === 'road') return 'Keep the road clear'; }
    const close = L.shift && S.nodes.find(n => !n.hidden && (isUser(n) || n.type === 'sub') && ((a, b) => (a === 0 && b < 0) || (b === 0 && a < 0))(Math.max(n.x - x - 3, x - n.x - n.w), Math.max(n.y - y - 3, y - n.y - n.h))); if (close) return `Too close to ${nameOf(close)}. Leave a tile between them for the line`;
    if (K.water && !nearWater(L, x, y)) return kind === 'wind' ? 'Build it within 3 tiles of the water, where the wind is' : 'Needs water within 3 tiles, to cool its steam'; return S.money < K.cost ? 'Not enough money' : '';
  }
  // the most these places will all want at the same moment on a normal day
  const CURVES = {}; const peakOf = list => { let m = 0; for (let i = 0; i < 48; i++) { let s = 0; for (const n of list) s += (n.mw === undefined ? n.hi : n.mw) * (CURVES[n.type] = CURVES[n.type] || Array.from({ length: 48 }, (_, j) => curve(n.type, j / 2)))[i]; if (s > m) m = s; } return m; };

  // the biggest plant can fail any day. Firm capacity is what's left when it does.
  // what a plant can promise: sun and wind can't promise anything
  const sure = n => n.parts ? plantCap(n) : isTie(n) || n.kind === 'battery' || n.kind === 'diesel' ? n.size : 0;
  const less1 = c => c.length ? c.reduce((a, b) => a + b, 0) - Math.max(...c) : 0;
  const firmCap = S => less1(S.nodes.filter(n => n.type === 'plant' && n.ready).map(sure));
  // the separate systems: everything joined by working lines, with its plants, its busiest moment and what's left if one plant fails
  function areas(S) {
    const seen = new Set(), out = []; for (const s of S.nodes) { if (s.type !== 'plant' || seen.has(s.id)) continue; const ids = new Set([s.id]), q = [s.id]; while (q.length) { const k = q.pop(), o = node(S, k); if (o.sw && o.open) continue; for (const l of S.lines) if (live(l) && (l.a === k || l.b === k)) { const m = l.a === k ? l.b : l.a; if (!ids.has(m)) { ids.add(m); q.push(m); } } } ids.forEach(i => seen.add(i));
      const N = S.nodes.filter(n => ids.has(n.id)), ps = N.filter(n => n.type === 'plant' && n.ready), us = N.filter(n => isUser(n) && isOpen(S, n)); if (!us.length && ps.length < 2) continue; out.push({ ids, ps, us, cap: ps.reduce((a, p) => a + sure(p), 0), firm: less1(ps.map(sure)), peak: peakOf(us) }); } return out;
  }
  // ---- prices and the other power company ----
  const PMIN = 40, PMAX = 80, score = S => mood(S) + (LV(S).rival.price - S.price) * 1.5, picky = n => isUser(n) && n.day > 1 && !n.sure;
  // the evening before a place would open, it picks a company. Not good enough yet means another day with the other guys.
  function choosing(S) { const L = LV(S), d = day(S), s = score(S); S.said = []; for (const n of S.nodes) if (picky(n) && n.day === d + 1 && !n.won) { if (s >= L.rival.need) { n.won = true; S.said.push([n.id, 1]); } else { n.day++; n.no = (n.no || 0) + 1; S.said.push([n.id, 0]); } } }
  // a customer with a deal cuts back to 30% when you're short, for up to 5 hours a day, and gets paid every morning for being ready to
  const DEAL = 0.3, DEALH = 5, dealCost = n => Math.round(n.mw * 160 / 100) * 100, dealable = n => ['data', 'factory', 'works', 'motor'].includes(n.type), asked = n => n.dr ? { ...n, mw: n.mw * DEAL } : n;

  // ---- protection: a fault shuts off everything up to the nearest breaker ----
  function zone(S, l) {
    const ls = new Set([l.id]), subs = new Set(), q = [l], seen = new Set(); while (q.length) { const k = q.pop(); for (const id of [k.a, k.b]) { if (seen.has(id)) continue; seen.add(id); const n = node(S, id); if (!n || n.brk || (n.sw && n.open) || n.type === 'plant') continue; if (n.type === 'sub') { if (l.kv === 12) subs.add(n.id); continue; } for (const m of S.lines) if (m.kv === l.kv && !ls.has(m.id) && (m.a === id || m.b === id)) { ls.add(m.id); q.push(m); } } }
    ls.delete(l.id); return { lines: [...ls], subs: [...subs] };
  }
  function clear(S, l) { if (!LV(S).protect) return; const z = zone(S, l); for (const id of z.lines) { const m = line(S, id); if (live(m)) { m.down = 5; m.from3 = l.id; } } for (const id of z.subs) { const n = node(S, id); n.down = Math.max(n.down || 0, 5); n.from3 = l.id; } }
  // who would lose power if this line, substation or plant stopped working
  function without(S, o) {
    const c = JSON.parse(JSON.stringify({ level: S.level, k: S.k, nodes: S.nodes, lines: S.lines, sky: S.sky, wind: S.wind, flat: true })); solve(c); const was = new Set(c.nodes.filter(n => n.load > 0).map(n => n.id)), q = c.lines.find(l => l.id === o.id && o.path) || c.nodes.find(n => n.id === o.id);
    if (o.path) { if (!live(q)) return null; q.broken = true; clear(c, q); } else q.down = 9; solve(c); return c.nodes.filter(n => was.has(n.id) && !(n.load > 0));
  }

  // the way back from one place to the nearest plant, and whatever is blocking it
  function trace(S, n) {
    const block = l => l.broken ? { id: l.id, why: l.burned ? 'burned' : 'broken' } : !l.ready ? { id: l.id, why: 'building' } : l.down > 0 ? { id: l.id, why: l.from3 ? 'fault' : 'off' } : null, stop = k => !k.ready ? { id: k.id, why: 'building' } : k.down > 0 ? { id: k.id, why: k.type === 'plant' ? 'plantdown' : 'subdown' } : k.sw && k.open ? { id: k.id, why: 'switch' } : null;
    const D = { [n.id]: 0 }, from = {}, Q = [n.id], done = new Set(); let end = null;
    while (Q.length) { Q.sort((a, b) => D[a] - D[b]); const i = Q.shift(); if (done.has(i)) continue; done.add(i); const k = node(S, i); if (k.type === 'plant' && i !== n.id) { end = i; break; } for (const l of S.lines) if (l.a === i || l.b === i) { const m = l.a === i ? l.b : l.a, q = node(S, m); if (!q) continue; const c = D[i] + l.path.length + 1 + (block(l) ? 1000 : 0) + (stop(q) ? 1000 : 0) + (q.type === 'plant' && q.kind === 'battery' ? 300 : 0); if (D[m] === undefined || c < D[m]) { D[m] = c; from[m] = [i, l.id]; Q.push(m); } } }
    if (end === null) return { lines: [], blocks: [], cut: true, any: S.lines.some(l => l.a === n.id || l.b === n.id) };
    const lines = [], blocks = []; let i = end; const b0 = stop(node(S, end)); if (b0) blocks.push(b0); while (i !== n.id) { const [m, id] = from[i], b = block(line(S, id)); lines.push(id); if (b) blocks.push(b); const s = stop(node(S, m)); if (s && m !== n.id) blocks.push(s); i = m; } return { lines, blocks };
  }

  // ---- the hurricane ----
  // L.storm: { day, from, till, x: [lo, hi] }. The forecast narrows every morning. Wind is worst just east of the eye.
  const HARD = 900, HARDH = 2, BURY = 2800, BURYH = 3, POLE = 400, WALL = 9000, WALLH = 10, AID = [6000, 10000], AIDMAX = 4;
  function hurSetup(S) {
    const H = LV(S).storm, x = H.x[0] + rnd(S) * (H.x[1] - H.x[0]), r = [0, 12, 8, 4, 1.5], g = [null]; for (let d = 1; d <= H.day; d++) { const w = r[Math.max(1, 5 - (H.day - d + 1))] || 1.5; g[d] = [Math.round((x + (rnd(S) * 1.3 - 0.65) * w) * 10) / 10, w]; }
    S.hur = { x: Math.round(x * 10) / 10, g, k: (H.day - 1) * DAYK + H.from * 10, end: (H.day - 1) * DAYK + H.till * 10, hits: null, aid: 0, out: 0 };
  }
  // 'before', 'on' or 'after'
  const phase = S => !S.hur ? '' : S.k < S.hur.k ? 'before' : S.k < S.hur.end ? 'on' : 'after';
  const windAt = (L, cx, x, y) => { const d = x - cx; return Math.exp(-(((d - 2) / (d > 2 ? 26 : 16)) ** 2)) * (0.62 + 0.38 * y / L.h); };
  const cast = S => S.hur.g[Math.min(day(S), S.hur.g.length - 1)];
  const spots = S => { const [c, w] = cast(S); return [-1, -0.5, 0, 0.5, 1].map(q => c + q * w); };
  const tileRisk = (L, l, cx, p) => l.bury ? 0 : windAt(L, cx, ...p) * 0.4 * ({ wood: 2.2, sand: 1.5, river: 1.5 }[L.terrain(...p)] || 1) * (l.hard ? 0.2 : 1);
  const lineRisk = (S, l, as) => { if (l.kv !== 12 || !l.path.length) return 0; const L = LV(S), q = as ? { ...l, ...as } : l, X = spots(S); return X.reduce((s, cx) => s + 1 - l.path.reduce((m, p) => m * (1 - tileRisk(L, q, cx, p)), 1), 0) / X.length; };
  const lowSub = (S, n) => { const L = LV(S); for (let x = n.x - 2; x < n.x + n.w + 2; x++) for (let y = n.y - 2; y < n.y + n.h + 2; y++) if (inMap(L, x, y) && L.terrain(x, y) === 'river') return true; return false; };
  const floods = (S, n, cx) => !n.wall && lowSub(S, n) && n.x + 1 > cx - 5 && n.x + 1 < cx + 17;
  const floodRisk = (S, n) => spots(S).filter(cx => floods(S, n, cx)).length / 5;
  const people = n => Math.round((n.mw || n.lo) * 9) * 100;
  // roll every pole at once, then let them fall one by one while the storm passes over
  function landfall(S) {
    const H = S.hur, L = LV(S), T = H.end - H.k, hits = []; H.lost = []; if (L.storm.hits) { H.hits = L.storm.hits.map(([i, n, t]) => ({ k: H.k + t, id: L.nodes.length + 1 + i, n })).filter(h => { const l = line(S, h.id); return l && !l.hard && !l.bury; }); return; } for (const l of S.lines) if (l.kv === 12 && l.ready && !l.broken) { const n = l.path.filter(p => rnd(S) < tileRisk(L, l, H.x, p)).length; if (n) hits.push({ k: H.k + 5 + Math.floor(rnd(S) * (T - 15)), id: l.id, n }); }
    for (const n of S.nodes) if (n.type === 'sub' && n.ready && floods(S, n, H.x)) hits.push({ k: H.k + Math.floor(T * (0.45 + rnd(S) * 0.2)), id: n.id, sub: 1 }); H.hits = hits.sort((a, b) => a.k - b.k);
  }
  function hurTick(S) {
    const H = S.hur; if (S.k === H.k) { landfall(S); say(S, 'landfall'); }
    while (H.hits && H.hits.length && S.k >= H.hits[0].k) { const h = H.hits.shift(), l = line(S, h.id), n = node(S, h.id); if (h.sub && n) { n.flood = true; n.down = 9999; H.lost.push(n.id); S.tally.faults++; } else if (l && !l.broken) { l.poles = h.n; breakLine(S, l, `The hurricane took down ${h.n} pole${h.n > 1 ? 's' : ''}`); H.lost.push(l.id); } solve(S); }
    if (S.k === H.end) { S.crews += H.aid; H.here = H.aid; H.outAt = S.nodes.filter(n => isUser(n) && isOpen(S, n) && !(n.load > 0)).map(n => n.id); say(S, 'after'); }
    if (H.late && S.k >= H.late.k) { S.crews += H.late.n; H.here = (H.here || 0) + H.late.n; H.late = null; }
  }
  // if this one thing were fixed right now, who would get power back
  const fixOn = (c, id) => { const o = line(c, id) || node(c, id); if (!o) return; o.broken = false; o.ready = true; o.down = 0; o.flood = false; }, darkSet = c => c.nodes.filter(n => isUser(n) && isOpen(c, n) && !(n.load > 0)).map(n => n.id);
  // walk down the job list in order: what each repair brings back once the ones above it are done
  function restore(S) {
    const c = JSON.parse(JSON.stringify({ level: S.level, k: S.k, nodes: S.nodes, lines: S.lines, flat: true })), out = {}; solve(c); let was = darkSet(c);
    const one = id => { fixOn(c, id); solve(c); const now = darkSet(c), got = was.filter(i => !now.includes(i)); was = now; return got; };
    for (const j of S.jobs) if (['repair', 'dry', 'line'].includes(j.kind)) out[j.ref] = one(j.ref); const all = JSON.stringify(c.nodes), al = JSON.stringify(c.lines), w0 = was;
    for (const o of broken(S)) if (!out[o.id]) { c.nodes = JSON.parse(all); c.lines = JSON.parse(al); was = w0; out[o.id] = one(o.id); } return out;
  }
  const broken = S => [...S.nodes.filter(n => n.flood), ...S.lines.filter(l => l.broken)];
  const fixHours = o => o.flood ? 12 : repairHours(o);

  function placeError(S, x, y) {
    const L = LV(S); for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
      const a = x + i, b = y + j; if (!inMap(L, a, b)) return 'Outside the map'; const n = nodeAt(S, a, b); if (n) return `${nameOf(n)} is here`;
      if (linesAt(S, a, b).length) return 'A line is in the way'; if (L.terrain(a, b) === 'river') return 'Needs dry land'; if (L.terrain(a, b) === 'road') return 'Keep the road clear';
    }
    return S.money < L.cost.sub ? 'Not enough money' : '';
  }

  // ---- linear power flow ----
  function gauss(A, b) {
    const n = b.length;
    for (let i = 0; i < n; i++) {
      let p = i; for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r;
      if (Math.abs(A[p][i]) < 1e-9) continue;
      if (p !== i) { [A[p], A[i]] = [A[i], A[p]]; [b[p], b[i]] = [b[i], b[p]]; }
      for (let r = i + 1; r < n; r++) { const f = A[r][i] / A[i][i]; if (!f) continue; for (let c = i; c < n; c++) A[r][c] -= f * A[i][c]; b[r] -= f * b[i]; }
    }
    const x = new Array(n).fill(0);
    for (let i = n - 1; i >= 0; i--) { let s = b[i]; for (let c = i + 1; c < n; c++) s -= A[i][c] * x[c]; x[i] = Math.abs(A[i][i]) < 1e-9 ? 0 : s / A[i][i]; }
    return x;
  }
  // Angles carry MW. Voltage falls by r times p along each line. Plants and fed substations hold 100%.
  function flow(S, N, lines) {
    const n = N.length, km = LV(S).km, pos = new Map(N.map((k, i) => [k.id, i]));
    const E = lines.map(l => { const d = (l.path.length + 1) * km; return { l, a: pos.get(l.a), b: pos.get(l.b), x: KV[l.kv].x * d / l.n, r: KV[l.kv].r * d / l.n }; });
    const lap = () => { const A = N.map(() => new Array(n).fill(0)); for (const e of E) { const b = 1 / e.x; A[e.a][e.a] += b; A[e.b][e.b] += b; A[e.a][e.b] -= b; A[e.b][e.a] -= b; } return A; };
    const pin = (A, b, i, v) => { A[i] = new Array(n).fill(0); A[i][i] = 1; b[i] = v; };
    let A = lap(), b = N.map(k => ((k.p || 0) - (k.load || 0)) / 100); pin(A, b, N.findIndex(k => k.type === 'plant'), 0);
    const th = gauss(A, b); for (const e of E) e.p = (th[e.a] - th[e.b]) / e.x;
    const Q = LV(S).q; if (Q) { A = lap(); b = N.map(k => ((k.qgen || 0) - (k.q || 0)) / 100); pin(A, b, N.findIndex(k => k.type === 'plant'), 0); const qh = gauss(A, b); for (const e of E) e.q = (qh[e.a] - qh[e.b]) / e.x; }
    // voltage falls by r times p plus x times q
    A = lap(); b = new Array(n).fill(0); for (const e of E) { const q = e.r * e.p / e.x + (e.q || 0); b[e.a] += q; b[e.b] -= q; }
    N.forEach((k, i) => { if (k.type === 'plant' || (k.type === 'sub' && E.some(e => e.l.kv === 69 && (e.a === i || e.b === i)))) pin(A, b, i, 1); });
    const V = gauss(A, b); N.forEach((k, i) => k.v = Math.max(LV(S).steady ? 0.95 : 0.5, Math.min(1.05, V[i])));
    for (const e of E) { const vm = (N[e.a].v + N[e.b].v) / 2; e.l.p = e.p * 100; if (Q) { e.l.q = e.q * 100; e.l.s = Math.hypot(e.l.p, e.l.q); } const am = amt(e.l); e.l.loss = Math.min(e.r * (am / 100 / vm) ** 2 * 100, am * 0.6); e.l.load = am / lineCap(e.l); }
    N.forEach((k, i) => { if (k.type === 'sub') { k.thru = Math.abs(E.reduce((s, e) => s + (e.l.kv === 69 ? (e.a === i ? -1 : e.b === i ? 1 : 0) * e.l.p : 0), 0)); if (Q) { k.thruQ = Math.abs(E.reduce((s, e) => s + (e.l.kv === 69 ? (e.a === i ? -1 : e.b === i ? 1 : 0) * e.l.q : 0), 0)); k.thru = Math.hypot(k.thru, k.thruQ); } k.use = k.thru / subCap(k); } });
  }

  const lit = n => n.load > 0 && n.v >= DIM;
  // work out who has power right now
  function solve(S) {
    const h = hour(S), G = kick(S), off = new Set(S.nodes.filter(n => !n.ready || n.down > 0 || (n.sw && n.open)).map(n => n.id));
    const L = S.lines.filter(l => live(l) && !off.has(l.a) && !off.has(l.b)), seen = new Set(), now = { want: 0, got: 0, loss: 0, open: 0, lit: 0 };
    const Q = LV(S).q; for (const l of S.lines) { l.p = l.load = l.loss = 0; if (Q) { l.q = l.s = 0; const a = node(S, l.a), b = node(S, l.b); l.stub = l.path.length < 2 && !!((a.cap && isUser(b)) || (b.cap && isUser(a))); } }
    for (const n of S.nodes) { n.load = n.v = n.p = n.thru = n.use = 0; n.cut = false; n.shed = n.fs > 0; if (Q) n.q = n.qgen = 0; if (isUser(n)) { n.want = isOpen(S, n) && !n.hidden ? n.mw * curve(n.type, h, G) * (S.flat ? 1 : weather(wx(S), h) * (n.vary || 1) * (1 + 0.035 * Math.sin(h * 1.9 + n.id) + 0.02 * Math.sin(h * 4.3 + n.id * 2))) : 0; now.want += n.want; } }
    const done = new Set(), gen = LV(S).gen; now.fuel = 0; now.cap = 0; now.need = 0; for (const n of S.nodes) n.held = false;
    for (const s of S.nodes.filter(n => n.type === 'plant' && n.ready && !(n.down > 0))) {
      if (done.has(s.id)) continue; const ids = new Set([s.id]), q = [s.id]; while (q.length) { const k = q.pop(); for (const l of L) { const m = l.a === k ? l.b : l.b === k ? l.a : 0; if (m && !ids.has(m)) { ids.add(m); q.push(m); } } }
      const N = S.nodes.filter(n => ids.has(n.id)), I = LV(S).island && isl(S); const ps = N.filter(n => n.type === 'plant'); for (const p of ps) done.add(p.id);
      let us = N.filter(n => isUser(n) && isOpen(S, n) && !n.hidden && !(n.fs > 0));
      // a generator is rated in MVA, so poor power factor leaves less of it for real work
      if (Q) { const P = us.reduce((s, n) => s + n.mw, 0), q = Math.max(0, us.reduce((s, n) => s + n.mw * tanOf(n), 0) - N.reduce((s, n) => s + (n.cap || 0), 0)); for (const p of ps) p.pf = P ? P / Math.hypot(P, q) : 1; now.pf0 = P ? P / Math.hypot(P, q) : 1; }
      if (LV(S).renew) { setAvail(S, ps, h); now.cap += ps.reduce((q, p) => q + plantCap(p), 0); }
      else if (gen) { // a place is only switched on when the plants can cover the evening peak with some to spare
        const cap = ps.reduce((q, p) => q + plantCap(p), 0), ok = []; now.cap += cap; const F = LV(S).firm, room = F ? S.nodes.reduce((q, p) => q + (p.type === 'plant' && p.ready && (p.parts) && (ps.includes(p) || p.down > 0) ? plantCap(p) : 0), 0) : cap; us.sort((a, b) => (b.type === 'hospital') - (a.type === 'hospital') || a.day - b.day || a.id - b.id); for (const n of us) if (peakOf(F ? [...ok, n].map(asked) : [...ok, n]) * SPARE <= room + 0.01) ok.push(n); else n.held = true; us = ok;
      }
      // not enough to go around: call in the deals first, then switch places off, least critical first
      for (const n of us) now.need += n.want; const SH = shifty(S); if (SH) { const main = ps.some(p => !p.plan); for (const p of ps) if (p.plan) p.solo = !main; } if (gen && (LV(S).firm || LV(S).renew || SH)) { const cap = ps.reduce((q, p) => q + ready(S, p), 0); let sum = us.reduce((s, n) => s + n.want, 0); now.short = now.short || sum > cap + 0.01;
        if (now.short) { for (const n of us) if (n.dr && (n.drh || 0) < DEALH && sum > cap) { sum -= n.want * (1 - DEAL); n.want *= DEAL; n.cut = true; } const oi = I && shedOrder(S), off = oi ? [...us].sort((a, b) => oi.indexOf(a.id) - oi.indexOf(b.id)) : [...us].sort((a, b) => TYPES[a.type].weight - TYPES[b.type].weight || b.want - a.want); while (sum > cap + 0.01 && off.length) { const n = off.shift(); sum -= n.want; n.shed = true; us = us.filter(q => q !== n); } } }
      let need = 0; for (const n of us) { n.load = n.want; need += n.want; if (Q) n.q = n.want * tanOf(n); }
      if (SH) for (const p of ps) if (p.plan) { p.p = Math.min(need, ready(S, p) * LOW); need -= p.p; }
      for (const p of ps.sort((a, b) => fuelOf(S, a) - fuelOf(S, b))) { const g = Math.min(need, ready(S, p) - p.p); p.p += g; need -= g; now.fuel += p.kind === 'battery' ? 0 : us.length || !p.plan ? burn(S, p, p.p) : 0; }
      if (I && I.spin) for (const p of ps) if (p.kind === 'diesel' && p.p < p.size * 0.1) now.fuel += (p.size * 0.1 - p.p) * DIESEL;
      if (LV(S).renew) { // whatever sun and wind is left over goes into the batteries, and they can fill up on cheap power overnight
        let extra = ps.reduce((q, p) => q + (p.kind === 'solar' || p.kind === 'wind' ? plantCap(p) - p.p : 0), 0); const tie = ps.find(isTie), cheap = tieCost(h) < 40; for (const b of ps) if (b.kind === 'battery' && b.p < 0.01) { let c = Math.min(b.size, (b.store - (b.e || 0)) / ROUND / TICK); if (c < 0.01) continue; const a = Math.min(c, extra); extra -= a; let left = a; for (const p of ps) if (p.kind === 'solar' || p.kind === 'wind') { const x = Math.min(left, plantCap(p) - p.p); p.p += x; left -= x; } b.p = -a; c -= a; if (cheap && b.night && tie && c > 0.01) { const x = Math.min(c, tie.size - tie.p); tie.p += x; b.p -= x; now.fuel += x * tieCost(h); } } now.spill = (now.spill || 0) + extra; } if (need > 0.01) ps[ps.length - 1].p += need;
      if (Q) { let net = 0; for (const n of N) { if (n.cap) n.q = -n.cap; net += n.q || 0; } const all = ps.reduce((s, p) => s + p.p, 0) || 1; for (const p of ps) p.qgen = net * p.p / all; now.q = (now.q || 0) + net; }
      if (N.length > 1) { const E = L.filter(l => ids.has(l.a)); flow(S, N, E);
        // redispatch: when an HV line is overloaded, run a pricier plant harder if that takes the strain off
        if (gen && ps.length > 1) { const hot = () => Math.max(0, ...E.map(l => l.kv === 69 ? l.load : 0)); let h0 = hot(); if (h0 > 0.98) { const net = ps.reduce((s, p) => s + (p.qgen || 0), 0), tot = ps.reduce((s, p) => s + p.p, 0), set = () => { if (Q) for (const p of ps) p.qgen = net * p.p / tot; flow(S, N, E); }; for (let i = 0; i < 14 && h0 > 0.98; i++) { let done = false; for (const a of ps) { for (const b of ps) { if (a === b || a.p < 1.5 || b.p + 1.5 > ready(S, b)) continue; a.p -= 1.5; b.p += 1.5; set(); const h = hot(); if (h < h0 - 0.004) { h0 = h; now.fuel += 1.5 * (fuelOf(S, b) - fuelOf(S, a)); now.redo = b.id; done = true; break; } a.p += 1.5; b.p -= 1.5; } if (done) break; } if (!done) { set(); break; } } } }
      }
    }
    for (const n of S.nodes) if (isUser(n) && isOpen(S, n) && !n.hidden) { now.open++; if (lit(n)) now.lit++; now.got += n.load; }
    now.avg = now.got ? now.fuel / now.got : 0; for (const l of L) now.loss += l.loss; S.now = now; return now;
  }

  // ---- the shift plan ----
  // In cities with shift: true, every gas plant after the first is an extra turbine that only runs when the plan says so.
  // plan: [start, stop] in half hours since 6 am, kept from day to day. now: today's changes, a list of the same.
  // It takes half an hour to start, can't go below LOW of its size, and burns IDLE of its full fuel just to keep turning.
  const LOW = 0.3, IDLE = 0.3, clock = S => Math.floor(((S.k - START) % DAYK) / 5), spans = n => n.now || [n.plan];
  const shifty = S => !!LV(S).shift && S.nodes.some(n => n.plan), turning = (n, i) => !n.plan || n.solo || spans(n).some(([a, b]) => i >= a && i < b), warm = (n, i) => !n.plan || n.solo || spans(n).some(([a, b]) => (i > a || a === 0) && i < b);
  // what a plant can give this minute, and what its fuel costs per hour at that output
  const ready = (S, n) => LV(S).shift && !warm(n, clock(S)) ? 0 : plantCap(n), burn = (S, n, p) => LV(S).shift && n.plan ? (turning(n, clock(S)) ? fuelOf(S, n) * (plantCap(n) * IDLE + p * (1 - IDLE)) : 0) : p * fuelOf(S, n);
  // the weather the forecast missed: a hot afternoon, or clouds
  const weather = (kind, h) => { const x = h < 6 ? h + 24 : h; return kind === 'hot' ? 1 + 0.28 * Math.exp(-(((x - 15.7) / 2.5) ** 2)) : kind === 'cool' ? 1 - 0.15 * Math.exp(-(((x - 18) / 3.5) ** 2)) : 1; }, wx = S => (S.wx || [])[day(S)] || '';
  const extras = S => S.nodes.filter(n => n.plan);
  // today's size of every plant, half hour by half hour, counting work that will be finished in time
  function sizes(S) { const e = etas(S), from = S.morning ? 0 : ((S.k - START) % DAYK) / 10, P = S.nodes.filter(n => n.type === 'plant'); return P.map(n => ({ n, cap: Array.from({ length: 48 }, (_, i) => { const js = S.jobs.filter(j => j.ref === n.id && from + e[j.id][1] <= i / 2 + 0.01); if (!n.ready && !js.some(j => j.kind === 'plant')) return 0; const q = {}; for (const j of js) if (j.kind === 'part') q[j.part] = (q[j.part] || 0) + 1; return plantCap(after(n, q)); }) })); }
  // one day on paper. need: MW each half hour. P: sizes(). plans: { id: [start, stop] }
  function paper(S, need, P, plans) { let cost = 0, short = 0, dark = 0, at = -1; for (let i = 0; i < 48; i++) { let left = need[i] || 0, c = 0; const X = P.filter(p => p.n.plan).map(p => { const s = plans[p.n.id], on = p.cap[i] > 0 && (Array.isArray(s[0]) ? s : [s]).some(([a, b]) => i >= a && i < b), w = on && (Array.isArray(s[0]) ? s : [s]).some(([a, b]) => (i > a || a === 0) && i < b); return { p, on, w, f: fuelOf(S, p.n), g: 0 }; }), M = P.filter(p => !p.n.plan).map(p => ({ p, on: true, w: true, f: fuelOf(S, p.n), g: 0, base: 1 })); for (const x of X) if (x.w) { x.g = Math.min(left, x.p.cap[i] * LOW); left -= x.g; } for (const x of [...M, ...X].sort((a, b) => a.f - b.f)) { if (x.w) { const g = Math.min(left, x.p.cap[i] - x.g); x.g += g; left -= g; } c += x.base ? x.g * x.f : x.on ? x.f * (x.p.cap[i] * IDLE + x.g * (1 - IDLE)) : 0; } cost += c / 2; if (left > 0.05) { dark += 0.5; if (left > short) { short = left; at = i; } } } return { cost, short, dark, at }; }
  // about the cheapest plan that would have kept everyone lit. It tries every start and stop, one extra turbine at a time
  function hindsight(S, need, P) { const X = P.filter(p => p.n.plan); if (!X.length || X.some(p => p.n.solo)) return null; const plans = {}; for (const p of X) plans[p.n.id] = [0, 48]; let B = { ...paper(S, need, P, plans) }; const better = r => r.dark < B.dark || (r.dark === B.dark && r.cost < B.cost - 0.01); for (let k = 0; k < (X.length > 1 ? 2 : 1); k++) for (const p of X) { let keep = plans[p.n.id]; for (let a = 0; a < 48; a++) for (let b = a ? a + 1 : 0; b <= 48; b++) { plans[p.n.id] = [a, b]; const r = paper(S, need, P, plans); if (better(r)) { B = r; keep = [a, b]; } } plans[p.n.id] = keep; } return { ...B, plans }; }

  // ---- satisfaction ----
  // One day dark costs a home section about 4 points, and that doubles every day after. Shops count double.
  const anger = n => { const d = (n.out || 0) / 24; return 4 * TYPES[n.type].weight * (d < 1 ? d : 2 ** (d - 1)); };
  // people living near a coal plant put up with its smoke until it has a scrubber
  const smoke = S => { let c = 0; for (const p of S.nodes) if (p.type === 'plant' && p.kind === 'coal' && !p.scrub && p.ready && p.p > 0) for (const n of S.nodes) if (isUser(n) && isOpen(S, n) && Math.hypot(n.x + n.w / 2 - p.x - 1.5, n.y + n.h / 2 - p.y - 1.5) < 9) c++; return c; };
  const mood = S => Math.max(0, Math.min(100, 70 + S.good - 3 * smoke(S) - S.nodes.reduce((s, n) => s + (isUser(n) ? anger(n) : 0), 0)));
  const rate = S => (S.price || LV(S).rate) * (mood(S) >= 80 ? 1.15 : 1);

  // while the storm is overhead there's nothing anybody can do, so only the big news stops the clock
  const say = (S, kind, o) => S.hur && phase(S) === 'on' && ['over', 'trip', 'gen', 'fault', 'burn'].includes(kind) ? 0 : (S.stop = S.stop || []).push({ kind, ...o });
  function dawn(S) {
    const d = day(S), h = LV(S); for (const n of S.nodes) if (n.now) delete n.now; for (const n of S.nodes) if (isUser(n)) n.vary = 0.93 + rnd(S) * 0.16; S.tally = { day: d, income: 0, dark: 0, mood: mood(S), peak: 0, peakLine: '', faults: 0 }; S.rec = { day: d, tot: [], l: {}, u: {}, exp: null };
    S.ev = S.ev && (S.ev.squirrel || S.ev.line) ? S.ev : null; if (h.events && d >= h.events && d <= h.days && rnd(S) < S.risk[d]) S.ev = { k: S.k + 30 + Math.floor(rnd(S) * 130), storm: S.risk[d] > 0.2 };
    if (h.rushFault && h.rushFault.includes(d)) S.ev = { k: S.k + (h.games[d] - 6) * 10 - 6, truck: true };
    if (h.firm) { let c = 0; for (const n of S.nodes) { n.drh = 0; if (n.dr && isOpen(S, n) && d > 1) c += dealCost(n); } S.money -= c; S.tally.deals = c; if (h.genfail) S.evg = d >= h.genfail && d <= h.days && rnd(S) < 0.45 ? { k: S.k + 30 + Math.floor(rnd(S) * 130) } : null; }
    if (h.oil && d > 1) S.oil = Math.min(h.oil[0], S.oil + h.oil[1]);
    if (h.cuts && h.cuts[d]) S.evc = { k: S.k + Math.round((h.cuts[d][0] - 6) * 10 + rnd(S) * 10), dur: h.cuts[d][1] };
    S.ev2 = h.twice && S.ev && rnd(S) < 0.5 ? { k: S.ev.k + 10 + Math.floor(rnd(S) * 50), storm: true } : null; S.evs = h.subfail && d >= h.subfail && d <= h.days && rnd(S) < 0.28 ? { k: S.k + 40 + Math.floor(rnd(S) * 120) } : null;
  }

  function breakLine(S, l, why, burned) { l.broken = true; l.burned = !!burned; l.why = why; l.down = 0; l.heat = 0; S.tally.faults++; mark(S, l, burned ? 'burned down' : small(why)); }
  // the hour before kickoff to half an hour after it, when the crowd files in and the load jumps
  const kickK = S => { const g = kick(S); return g ? S.k - ((S.k - START) % DAYK) + (g - 6) * 10 : 0; };
  const rushing = S => { const k = !S.morning && kickK(S); return !!k && S.k >= k - 10 && S.k < k + 5; };
  function gameTick(S) {
    const k = kickK(S); if (!k) return; const N = S.nodes.find(n => n.type === 'stadium'); if (!N || !isOpen(S, N)) return;
    if (S.k === k - 10) { S.rush = { dark: 0, most: 0, flips: 0, out: [] }; say(S, 'rush', { ref: N.id }); }
    if (S.rush && S.k > k - 10 && S.k <= k + 5) { const R = S.rush, d = S.nodes.filter(n => isUser(n) && isOpen(S, n) && !(n.load > 0)); R.dark += d.length * TICK; for (const n of d) if (!R.out.includes(n.name)) R.out.push(n.name); if (!(N.load > 0)) R.field = (R.field || 0) + TICK; for (const l of S.lines) if (l.load > R.most) R.most = l.load; }
    if (S.k === k + 5 && S.rush) { const R = S.rush; R.ok = R.dark < 0.05; R.lit = N.load > 0 && !(R.field > 0.35); R.pay = R.ok ? 9000 : R.lit ? 4000 : 0; S.money += R.pay; S.tally.game = R; S.tally.income += R.pay; S.good = Math.max(-30, Math.min(30, S.good + (R.ok ? 9 : R.lit ? 5 : -12))); (S.games = S.games || []).push({ day: day(S), ok: R.ok, lit: R.lit }); say(S, 'kicked', { ref: N.id }); }
    if (S.k === k + 40 && S.rush && S.rush.lit) S.roll = S.k + 60;
  }
  // flip a switch on paper: who goes dark, and how full every line gets
  function whatIf(S, n) { const c = JSON.parse(JSON.stringify({ level: S.level, k: S.k, nodes: S.nodes, lines: S.lines, sky: S.sky, wind: S.wind, flat: true })), a = c.nodes.find(q => q.id === n.id); solve(c); const was = new Set(c.nodes.filter(q => q.load > 0).map(q => q.id)), old = Object.fromEntries(c.lines.map(l => [l.id, amt(l)])); a.open = !a.open; solve(c); return { off: c.nodes.filter(q => was.has(q.id) && !(q.load > 0)), on: c.nodes.filter(q => !was.has(q.id) && q.load > 0 && isUser(q)), lines: c.lines.filter(l => Math.abs(amt(l) - old[l.id]) > 0.15).map(l => ({ id: l.id, was: old[l.id], now: amt(l), load: l.load })).sort((x, y) => y.load - x.load), top: Math.max(0, ...c.lines.map(l => l.load || 0)) }; }
  const small = s => s[0].toLowerCase() + s.slice(1);
  const buildHours = l => l.path.length * KV[l.kv].hpt;
  const repairCost = (S, l) => l.poles ? l.poles * POLE : l.burned ? Math.round(l.path.reduce((s, p) => s + LAND[LV(S).terrain(...p)], 0) * KV[l.kv].mul * 1.5 / 100) * 100 : 0;
  const repairHours = l => l.poles ? 3 + 3 * l.poles : l.burned ? Math.round(buildHours(l) * 1.5 + 2) : 4;
  function emergency(S) {
    // steel towers stand up to storms, squirrels and trucks, so only LV lines get hit
    const ls = S.lines.filter(l => l.kv === 12 && live(l) && Math.abs(l.p) > 0.05); if (!ls.length || (!S.ev2 && !L0(S).twice && S.lines.some(l => l.broken))) return;
    const L = LV(S), w = ls.map(l => l.path.reduce((s, p) => s + (L.terrain(...p) === 'wood' ? 3 : 1), 0)); let r = rnd(S) * w.reduce((a, b) => a + b, 0), i = 0; while ((r -= w[i]) > 0 && i < ls.length - 1) i++;
    const sta = S.ev.truck && S.nodes.find(n => n.type === 'stadium'), l = sta && ls.some(l => l.a === sta.id || l.b === sta.id) ? ls.filter(l => l.a === sta.id || l.b === sta.id).sort((a, b) => Math.abs(b.p) - Math.abs(a.p))[0] : S.ev.line && line(S, S.ev.line) ? line(S, S.ev.line) : S.ev.squirrel || S.ev.truck ? ls.sort((a, b) => Math.abs(b.p) - Math.abs(a.p))[0] : ls[i], why = S.ev.truck ? 'A tailgate trailer backed into a pole' : S.ev.squirrel ? 'A squirrel shorted the line' : S.ev.storm ? ['Lightning hit a pole', 'Wind blew a branch onto the line'][Math.floor(rnd(S) * 2)] : ['A squirrel shorted the line', 'A truck hit a pole'][Math.floor(rnd(S) * 2)];
    breakLine(S, l, why); clear(S, l); solve(S); say(S, 'fault', { ref: l.id, why });
  }

  const L0 = S => LV(S);
  function subFails(S) { const n = S.nodes.filter(n => n.type === 'sub' && n.ready && !(n.down > 0) && n.thru > 0.1); if (!n.length) return; const o = n[Math.floor(rnd(S) * n.length)]; o.down = 8; S.tally.faults++; solve(S); say(S, 'subfail', { ref: o.id }); }
  function finishJob(S, j) {
    S.jobs = S.jobs.filter(k => k !== j); const l = line(S, j.ref), n = node(S, j.ref);
    if (j.kind === 'line' && l) l.ready = true; if (j.kind === 'plant' && n) n.ready = true; if (j.kind === 'part' && n) { Object.assign(n, after(n, { [j.part]: 1 })); }
    if (j.kind === 'repair' && l) { for (const o of [...S.lines, ...S.nodes]) if (o.from3 === l.id) { o.down = 0; delete o.from3; } l.broken = l.burned = false; delete l.poles; l.why = ''; l.heat = 0; l.trips = 0; }
    if (j.kind === 'hard' && l) l.hard = true; if (j.kind === 'bury' && l) { l.bury = true; delete l.hard; } if (j.kind === 'wall' && n) n.wall = true; if (j.kind === 'dry' && n) { n.flood = false; n.down = 0; }
    if (j.kind === 'sub' && n) n.ready = true; if (j.kind === 'bigger' && n) n.lvl++; say(S, 'done', { job: j.kind, ref: j.ref, part: j.part }); tidy(S);
  }

  // ---- one tick ----
  function step(S) {
    if (S.over || S.morning || S.fast) return; S.k++; const dt = TICK, L = LV(S);
    if (S.hur) hurTick(S); const blow = phase(S) === 'on';
    if (!blow) for (const j of S.jobs.slice(0, S.crews)) { j.left -= dt; if (j.left <= 1e-6) finishJob(S, j); }
    for (const o of [...S.lines, ...S.nodes]) if (o.down > 0 && !o.flood) { o.down -= dt; if (o.down <= 0) { o.down = 0; o.heat = 0; } }
    if (S.evg && S.k >= S.evg.k) { S.evg = null; const p = S.nodes.filter(n => n.type === 'plant' && n.parts && n.ready && !(n.down > 0) && n.p > 0.5).sort((a, b) => b.p - a.p)[0]; if (p) { p.down = L.train ? 3 : 6; S.tally.faults++; solve(S); say(S, 'genfail', { ref: p.id }); } }
    if (L.island) { for (const n of S.nodes) if (n.fs > 0) n.fs = Math.max(0, n.fs - dt); const T = S.nodes.find(isTie); if (T.away && !(T.down > 0)) { T.away = false; say(S, 'joined', { ref: T.id }); }
      if (S.evc && S.k >= S.evc.k && !(T.down > 0)) { solve(S); S.fast = { kind: 'cut', o: fastSetup(S, 'cut'), dur: S.evc.dur }; T.down = S.evc.dur; T.away = true; if (S.evc.dur > 5) S.evd = { k: S.k + 20 + Math.floor(rnd(S) * 30) }; S.evc = null; S.tally.faults++; say(S, 'fast', { ref: T.id }); return; }
      if (S.evd && S.k >= S.evd.k && T.down > 0) { solve(S); const c = ['jump']; if (S.nodes.some(n => n.kind === 'solar' && n.p > 2)) c.push('cloud', 'cloud'); const kind = c[Math.floor(rnd(S) * c.length)]; S.fast = { kind, o: fastSetup(S, kind) }; S.evd = T.down > 12 ? { k: S.k + 110 + Math.floor(rnd(S) * 120) } : null; say(S, 'fast', { ref: T.id }); return; } }
    if (S.ev && S.k >= S.ev.k) { emergency(S); S.ev = null; }
    if (S.ev2 && S.k >= S.ev2.k) { const e = S.ev; S.ev = S.ev2; emergency(S); S.ev = e; S.ev2 = null; } if (S.evs && S.k >= S.evs.k) { subFails(S); S.evs = null; }
    const now = solve(S); if (L.renew) { battStep(S, dt); const T = S.tally; for (const p of S.nodes) if (p.type === 'plant' && p.p > 0) { T.src = T.src || {}; T.src[p.kind] = (T.src[p.kind] || 0) + p.p * dt; } T.spill = (T.spill || 0) + (now.spill || 0) * dt; } if (L.games) gameTick(S);
    if (L.shift && shifty(S)) { const i = clock(S), d = day(S); for (const n of S.nodes) if (n.plan && n.ready && turning(n, i) && (!n.solo || n.p > 0)) { S.tally.ran = S.tally.ran || {}; S.tally.ran[n.id] = (S.tally.ran[n.id] || 0) + dt; } if (wx(S) && (S.k - START) % DAYK === 70 && S.nodes.some(n => n.plan && n.ready)) say(S, 'weather', { hot: wx(S) === 'hot' }); if (now.short && S.nodes.some(n => n.shed) && S.shortDay !== d) { S.shortDay = d; say(S, 'short', { ref: S.nodes.find(n => n.shed).id }); } }
    for (const o of [...S.lines, ...S.nodes.filter(n => n.type === 'sub')]) {
      const u = o.kv ? o.load : o.use, T = S.tally; if (o.kv && u > T.peak) { T.peak = u; T.peakLine = lineName(S, o); }
      if (u > 1.001) {
        const d = day(S); if (o.overDay !== d) { o.overDay = d; say(S, 'over', { ref: o.id }); }
        o.heat = (o.heat || 0) + (u * u - 1) * dt * MELT;
        if (o.heat >= 1) {
          o.heat = 0; T.faults++; o.trips = o.tripDay === d ? (o.trips || 0) + 1 : 1; o.tripDay = d; S.seen.trips = (S.seen.trips || 0) + 1;
          if (o.kv && o.trips >= 2) { breakLine(S, o, 'Burned down after overloading twice', true); solve(S); say(S, 'burn', { ref: o.id }); } else { o.down = 2; mark(S, o, 'shut itself off'); solve(S); say(S, 'trip', { ref: o.id }); }
        }
      }
      else o.heat = Math.max(0, (o.heat || 0) - dt / 1.5);
    }
    const slow = S.hur && phase(S) !== 'before' ? 0.4 : 1; let dark = 0; if (L.firm) for (const n of S.nodes) { if (n.cut) n.drh = (n.drh || 0) + dt; if (n.type === 'data' && isOpen(S, n) && !(n.load > 0) && !n.held) { S.money -= 3000 * dt; S.tally.fines = (S.tally.fines || 0) + 3000 * dt; } }
    for (const n of S.nodes) if (isUser(n) && isOpen(S, n) && !n.hidden) {
      if (n.tank) {
        if (n.load > 0) { n.gas = Math.min(n.tank, n.gas + dt); n.onGen = false; n.dead = 0; }
        else if (n.gas > 0) { if (!n.onGen) { n.onGen = true; n.warned = false; say(S, 'gen', { ref: n.id }); } n.gas = Math.max(0, n.gas - dt); if (n.type === 'hospital' && n.gas <= 1 && !n.warned) { n.warned = true; say(S, 'genlow', { ref: n.id }); } n.out = Math.max(0, n.out - dt * 0.35); continue; }
        else if (n.type === 'hospital') { n.onGen = false; n.dead = (n.dead || 0) + dt; if (n.dead >= 2 && !S.free) { S.over = { win: false, hospital: n.name, mood: mood(S) }; } }
      }
      if (!(n.load > 0)) { n.out += dt * slow; dark += slow; if (S.hur && phase(S) !== 'before') { S.hur.out += dt * people(n); } } else if (n.v < DIM) { n.out += dt * 0.4; dark += 0.4; } else n.out = Math.max(0, n.out - dt * 0.35);
    }
    if (now.open) S.good = Math.max(-30, Math.min(30, S.good + (dark ? -2 * dark / Math.max(4, now.open) : 0.13) * dt));
    const fuel = L.gen ? now.avg : L.fuel || 0, cost = (now.got + now.loss) * dt * fuel, earn = now.got * dt * rate(S) - cost; S.tally.made = (S.tally.made || 0) + cost; S.tally.lost = (S.tally.lost || 0) + now.loss * dt * fuel; S.tally.lostMwh = (S.tally.lostMwh || 0) + now.loss * dt; S.tally.genMwh = (S.tally.genMwh || 0) + (now.got + now.loss) * dt; S.money += earn; S.tally.income += earn; S.tally.dark += dark * dt;
    if (S.k % 5 === 0) record(S);
    if ((S.k - START) % DAYK === 0) night(S);
  }

  function night(S) {
    const L = LV(S), m = mood(S), T = { ...S.tally, after: m, lines: S.nodes.filter(n => isUser(n) && n.out > 0.5).map(n => n.name) }; S.reports.push(T); S.last = T; S.prev = S.rec; S.morning = true;
    if (S.over) return; if (!L.days) { dawn(S); return; }
    S.low = m < 25 ? S.low + 1 : 0; dawn(S); if (L.rival) choosing(S);
    if (S.low >= 2 && !S.free) S.over = { win: false, taken: true, mood: m };
    else if (day(S) > L.days) { const all = S.now.lit === S.now.open && (!L.rival || S.nodes.every(n => !isUser(n) || n.day <= L.days)), shown = Math.round(m), win = all && shown >= 60; S.over = { win, all, mood: m, stars: win ? 1 + (shown >= (L.stars || [78, 92])[0]) + (shown >= (L.stars || [78, 92])[1]) : 0 }; }
  }
  // what tomorrow could ask for, using the top of each estimate
  function forecast(S, d) {
    const out = [], e = (d - 1) * DAYK + START; for (let i = 0; i <= 48; i++) { const h = (6 + i / 2) % 24; let lo = 0, hi = 0; for (const n of S.nodes) if (isUser(n) && !n.hidden && openK(n.day) <= e + i * 5) { const c = curve(n.type, h, kick(S, d)), k = isOpen(S, n); lo += c * (k ? n.mw : n.lo); hi += c * (k ? n.mw : n.hi); } out.push([lo, hi]); } return out;
  }

  // ---- curves: one reading every half hour from 06:00, index 0 to 48 ----
  const r1 = v => Math.round(v * 10) / 10, slot = S => Math.round(((S.k - START) % DAYK || (S.k > START && !S.morning ? DAYK : 0)) / 5);
  function record(S) {
    const i = slot(S), R = S.rec; R.tot[i] = [r1(S.now.want), r1(S.now.got)]; if (shifty(S) && i < 48) { (R.need = R.need || [])[i] = S.now.need; (R.caps = R.caps || {}); for (const n of S.nodes) if (n.type === 'plant' && n.ready) (R.caps[n.id] = R.caps[n.id] || Array(48).fill(0))[i] = plantCap(n); for (const n of extras(S)) if (turning(n, i)) (R.on = R.on || {}, R.on[n.id] = R.on[n.id] || []).push([i, i + 1]); }
    for (const l of S.lines) if (l.ready) (R.l[l.id] = R.l[l.id] || [])[i] = r1(amt(l)); for (const n of S.nodes) if (isUser(n) && isOpen(S, n)) (R.u[n.id] = R.u[n.id] || [])[i] = [r1(n.want), r1(n.load)];
  }
  // a normal day at one place once it is open, whatever the date
  const typical = (n, mw, g) => Array.from({ length: 49 }, (_, i) => r1(mw * curve(n.type, (6 + i / 2) % 24, g)));
  const mark = (S, l, what) => (S.rec.ev = S.rec.ev || []).push({ id: l.id, h: hour(S), what });
  // hours until each job is done, given the crews and the order
  function etas(S) { const c = new Array(S.crews).fill(0), out = {}; for (const j of S.jobs) { const i = c.indexOf(Math.min(...c)); out[j.id] = [c[i], c[i] + j.left]; c[i] += j.left; } return out; }
  // what today should look like: the same city with typical demand and the work that will be finished in time
  function expect(S, ahead = 0, pick = 0.5, noTie) {
    const held = new Set(), subs = {}, c = JSON.parse(JSON.stringify({ level: S.level, k: S.k, nodes: S.nodes, lines: S.lines, sky: S.sky, wind: S.wind, flat: true })), e = etas(S), from = S.morning ? 0 : ((S.k - START) % DAYK) / 10, base = S.k - ((S.k - START) % DAYK) + ahead * DAYK, out = { tot: [], l: {}, u: {} }, at = {};
    for (const j of S.jobs) if (j.kind === 'dry' || j.kind === 'line' || j.kind === 'repair' || j.kind === 'sub' || j.kind === 'plant') at[j.ref] = from + e[j.id][1] - ahead * 24;
    c.isl = S.isl; if (S.oil !== undefined) c.oil = Math.min(LV(S).oil[0], S.oil + ahead * LV(S).oil[1]); for (const n of c.nodes) { n.down = isTie(n) && noTie ? 1e6 : n.flood ? 9999 : 0; n.fs = 0; if ((n.parts || isRenew(n)) && ahead) Object.assign(n, after(n, pending(S, n))); if (ahead) delete n.now; if (isUser(n) && !isOpen(S, n)) n.mw = n.lo + (n.hi - n.lo) * pick; } for (const l of c.lines) l.down = 0;
    for (let i = 0; i <= 48; i++) {
      c.k = base + i * 5; for (const o of [...c.lines, ...c.nodes]) if (at[o.id] !== undefined && i / 2 >= at[o.id]) { o.ready = true; o.broken = false; if (o.flood) { o.flood = false; o.down = 0; } }
      solve(c); for (const n of c.nodes) if (n.type === 'sub') (subs[n.id] = subs[n.id] || [])[i] = n.use || 0; else if (n.held && i < 48) held.add(n.name); if (LV(S).renew) { const g = k => r1(c.nodes.reduce((s, n) => s + (n.kind === k && n.p > 0 ? n.p : 0), 0)); (out.src = out.src || [])[i] = [g('solar'), g('wind'), g('battery'), g('tie'), r1(Math.max(0, c.now.want - c.now.got)), r1(c.nodes.reduce((s, n) => s + (n.kind === 'battery' && n.p < 0 ? -n.p : 0), 0)), r1(g('diesel') + (LV(S).mix ? g('gas') + g('coal') + g('nuclear') : 0))]; for (let q = 0; q < 5; q++) battStep(c, TICK); } out.tot[i] = r1(c.now.want); (out.need = out.need || [])[i] = c.now.need || 0; for (const l of c.lines) (out.l[l.id] = out.l[l.id] || [])[i] = l.ready ? r1(amt(l)) : 0; for (const n of c.nodes) if (isUser(n)) (out.u[n.id] = out.u[n.id] || [])[i] = r1(n.want);
    }
    out.held = [...held]; out.s = subs; return out;
  }
  // a loop exists when a connected piece has at least as many lines as places
  function loop(S) { const seen = new Set(); for (const s of S.nodes.filter(n => n.type === 'plant')) { const q = [s.id], ids = new Set(q); while (q.length) { const k = q.pop(); for (const l of S.lines) if (live(l)) { const m = l.a === k ? l.b : l.b === k ? l.a : 0; if (m && !ids.has(m)) { ids.add(m); q.push(m); } } } if (S.lines.filter(l => live(l) && ids.has(l.a)).length >= ids.size) return true; } return false; }
  const tripIn = o => { const u = o.kv ? o.load : o.use; return u > 1.001 ? (1 - (o.heat || 0)) / ((u * u - 1) * MELT) : Infinity; };

  // the same question, asked of the forecast: how many hours until it shuts off today, and how many until it's back under its limit
  function tripSoon(S, o, more = 1) {
    const u0 = o.kv ? o.load : o.use; if (!(u0 > 1.001)) return { t: Infinity, cool: 0 }; const E = expect(S), A = o.kv ? (E.l[o.id] || []).map(v => v / lineCap(o)) : E.s[o.id] || [], i0 = clock(S), f = A[i0] > 0.05 ? Math.max(0.8, Math.min(1.4, u0 / A[i0])) : 1; let heat = o.heat || 0, t = 0, cool = 0;
    for (let i = i0; i < 48; i++) { const u = (i === i0 ? u0 : (A[i] || 0) * f) * more; for (let q = 0; q < 5; q++) { heat = u > 1.001 ? heat + (u * u - 1) * TICK * MELT : Math.max(0, heat - TICK / 1.5); t += TICK; if (heat >= 1) return { t, cool }; } if (u > 1.001) cool = t; }
    return { t: Infinity, cool };
  }

  // ---- actions ----
  const loose = (S, kv, x, y) => { const n = { id: S.next++, type: 'pole', kv, x, y, w: 1, h: 1, ready: true, loose: true, name: 'Open end' }; S.nodes.push(n); return n; };
  const act = {
    line(S, kv, start, path) {
      const R = check(S, kv, start, path); if (R.err) return R.err; if (R.join) { const P = node(S, R.join[0]); S.made = S.lines.find(l => l.a === P.id || l.b === P.id).id; attach(S, P, node(S, R.join[1])); solve(S); return ''; } S.money -= R.cost;
      const a = start.id ? node(S, start.id) : split(S, line(S, start.line), start.x, start.y), b = R.end.id ? node(S, R.end.id) : R.end.loose ? loose(S, kv, ...R.end.at) : split(S, line(S, R.end.line), ...R.end.at);
      const tiles = path.slice(0, -1).map(p => [...p]), l = { id: S.next++, a: a.id, b: b.id, kv, n: LV(S).thick || 1, from: a.type === 'pole' ? [a.x, a.y] : edge(a, ...path[0]), to: [...R.end.at], path: tiles, cross: R.cross, ready: false, heat: 0, cost: R.cost };
      S.lines.push(l); for (const n of [a, b]) if (n.loose && degree(S, n) > 2) { delete n.loose; delete n.name; } S.jobs.push({ id: S.next++, kind: 'line', ref: l.id, total: R.hours, left: R.hours }); S.made = l.id; solve(S); return '';
    },
    sub(S, x, y, side) { const e = placeError(S, x, y); if (e) return e; S.money -= LV(S).cost.sub; const k = S.nodes.filter(n => n.type === 'sub').length, n = { ...(k ? { name: `Substation ${k + 1}` } : {}), id: S.next++, type: 'sub', side: side === undefined ? autoSide(S, x, y) : side, x, y, w: 2, h: 2, lvl: 1, ready: false, heat: 0, cost: LV(S).cost.sub }; S.nodes.push(n); for (const P of S.nodes.filter(k => k.loose && degree(S, k) === 1 && touches(n, k.x, k.y))) if (!faceError(S, n, P.kv, P.x, P.y)) attach(S, P, n); S.jobs.push({ id: S.next++, kind: 'sub', ref: n.id, total: TYPES.sub.hours, left: TYPES.sub.hours }); S.made = n.id; solve(S); return ''; },
    plant(S, kind, x, y) { const e = plantError(S, kind, x, y), K = PLANTS[kind] || RENEW[kind]; if (e) return e; if (RENEW[kind]) { S.money -= K.cost; const c = S.nodes.filter(n => n.kind === kind).length, n = { id: S.next++, type: 'plant', kind, name: K.name + (c ? ' ' + (c + 1) : ''), x, y, w: 3, h: 3, ready: false, size: K.size, ...(kind === 'battery' ? { store: K.store, e: 0, mode: 'peak', night: false } : {}), cost: K.cost }; S.nodes.push(n); S.jobs.push({ id: S.next++, kind: 'plant', ref: n.id, total: K.hours, left: K.hours }); S.made = n.id; solve(S); return ''; } S.money -= K.cost; const n = { id: S.next++, type: 'plant', kind, name: K.name, x, y, w: 3, h: 3, ready: false, parts: Object.fromEntries(Object.entries(K.parts).map(([k, v]) => [k, v[1]])), ...(K.steam === undefined ? {} : { steam: K.steam }), cost: K.cost }; if (LV(S).shift) { const c = extras(S).length; n.plan = LV(S).train ? [0, 48] : [20, 34]; n.name = 'Extra gas turbine' + (c ? ' ' + (c + 1) : ''); } S.nodes.push(n); S.jobs.push({ id: S.next++, kind: 'plant', ref: n.id, total: K.hours, left: K.hours }); S.made = n.id; solve(S); return ''; },
    // part: boiler, cool, turbine, gen, or the extras steam, cc and scrub
    partError(S, n, k) { if (isRenew(n)) { const K = RENEW[n.kind], q = pending(S, n)[k] || 0; return !n.ready ? 'Wait until it is built' : k === 'store' ? (n.store + K.addE * (q + 1) > K.maxE ? 'As big as it gets' : S.money < K.upE ? 'Not enough money' : '') : n.size + K.add * (q + 1) > K.max ? 'As big as it gets' : S.money < K.up ? 'Not enough money' : ''; } const K = PLANTS[n.kind], c = act.partCost(n, k), q = pending(S, n)[k] || 0; return !n.ready ? 'Wait until it is built' : k === 'cc' && n.plan ? 'Steam takes hours to warm up, so it only suits a plant that runs all day' : n.room && n.room[k] && n.parts[k] + K.parts[k][2] * (q + 1) > n.room[k] ? 'No more room at this site' : (k === 'cc' || k === 'scrub') && (n[k] || q) ? 'Already installed' : (k === 'steam' && (K.steam === undefined || (n.steam || 0) + q + 1 >= STEAM.length)) || (n.parts[k] && n.parts[k] + K.parts[k][2] * (q + 1) > K.parts[k][4] + 0.01) ? 'As big as it gets' : S.money < c ? 'Not enough money' : ''; },
    partCost: (n, k) => isRenew(n) ? (k === 'store' ? RENEW[n.kind].upE : RENEW[n.kind].up) : k === 'cc' ? CC : k === 'scrub' ? SCRUB : k === 'steam' ? PLANTS[n.kind].hotter : PLANTS[n.kind].parts[k][3],
    part(S, n, k) { const e = act.partError(S, n, k); if (e) return e; S.money -= act.partCost(n, k); n.cost += act.partCost(n, k); const t = k === 'cc' ? 12 : UPH; S.jobs.push({ id: S.next++, kind: 'part', part: k, ref: n.id, total: t, left: t }); return ''; },
    planCost: (n, plan) => Object.keys(plan).reduce((s, k) => s + plan[k] * act.partCost(n, k), 0),
    // order a whole design at once, or none of it
    design(S, n, plan) { if (S.money < act.planCost(n, plan)) return 'Not enough money'; for (const k in plan) for (let i = 0; i < plan[k]; i++) { const e = act.part(S, n, k); if (e) return e; } return ''; },
    // four more hours of generator fuel at one place
    tank(S, n) { const c = LV(S).cost.tank, m = n.type === 'hospital' ? 12 : 8; if ((n.tank || 0) >= m) return 'That’s the most it can hold'; if (S.money < c) return 'Not enough money'; S.money -= c; n.tank = (n.tank || 0) + 4; n.gas = (n.gas || 0) + 4; return ''; },
    breakerError(S, l, x, y) { return l.broken ? 'Fix that line first' : S.lines.some(q => q.cross.some(p => p[0] === x && p[1] === y)) ? 'Not where two lines cross' : S.money < LV(S).cost.brk ? 'Not enough money' : ''; },
    breaker(S, l, x, y) { const e = act.breakerError(S, l, x, y); if (e) return e; S.money -= LV(S).cost.brk; const P = split(S, l, x, y); P.brk = true; P.name = 'Breaker'; S.made = P.id; solve(S); return ''; },
    switchError(S, l, x, y) { return l.broken ? 'Fix that line first' : S.lines.some(q => q.cross.some(p => p[0] === x && p[1] === y)) ? 'Not where two lines cross' : S.money < LV(S).cost.sw ? 'Not enough money' : ''; },
    addSwitch(S, l, x, y) { const e = act.switchError(S, l, x, y); if (e) return e; S.money -= LV(S).cost.sw; const P = split(S, l, x, y), used = new Set(S.nodes.filter(n => n.sw).map(n => n.name)); let i = 0; while (used.has('Switch ' + String.fromCharCode(65 + i))) i++; P.sw = true; P.open = false; P.name = 'Switch ' + String.fromCharCode(65 + i); S.made = P.id; solve(S); return ''; },
    flip(S, n) { if (!n.sw) return 'That isn’t a switch'; n.open = !n.open; if (S.rush) S.rush.flips++; solve(S); return ''; },
    capError(S, l, x, y) { return l.broken ? 'Fix that line first' : S.lines.some(q => q.cross.some(p => p[0] === x && p[1] === y)) ? 'Not where two lines cross' : S.money < LV(S).cost.cap ? 'Not enough money' : ''; },
    // a bank of capacitors: makes the reactive power that motors ask for, right where it's needed
    addCap(S, l, x, y) { const e = act.capError(S, l, x, y); if (e) return e; S.money -= LV(S).cost.cap; const P = split(S, l, x, y); P.cap = BANK; P.name = 'Capacitor bank'; S.made = P.id; solve(S); return ''; },
    moreCap(S, n) { if (n.cap >= BANK * 4) return 'That’s the most it can hold'; if (S.money < LV(S).cost.cap) return 'Not enough money'; S.money -= LV(S).cost.cap; n.cap += BANK; solve(S); return ''; },
    lessCap(S, n) { S.money += Math.round(LV(S).cost.cap * 0.4); if (n.cap > BANK) { n.cap -= BANK; solve(S); return; } delete n.cap; n.loose = true; n.name = 'Open end'; tidy(S); if (S.nodes.includes(n) && degree(S, n) > 1) { delete n.loose; delete n.name; } solve(S); },
    // what the fast simulation decided becomes what happened
    settle(S, M) { const F = S.fast; S.fast = null; if (!F) return; for (const l of M.loads) if (!l.on) { const n = node(S, l.id); if (n) n.fs = M.dead ? 3 : 1.5; } S.tally.hz = Math.min(S.tally.hz || 60, M.min); S.good = Math.max(-30, Math.min(30, S.good + (M.dead ? -16 : M.shed.length ? -2 * M.shed.length : F.kind === 'cut' ? 5 : 1))); (S.fasts = S.fasts || []).push({ day: day(S), kind: F.kind, dead: M.dead, shed: M.shed.length, min: M.min }); solve(S); },
    deal(S, n) { if (!dealable(n)) return 'Only big customers can cut back like that'; n.dr = !n.dr; solve(S); return ''; },
    unswitch(S, n) { delete n.sw; delete n.open; n.loose = true; n.name = 'Open end'; S.money += Math.round(LV(S).cost.sw * 0.4); tidy(S); if (S.nodes.includes(n) && degree(S, n) > 1) { delete n.loose; delete n.name; } solve(S); },
    unbreaker(S, n) { delete n.brk; n.loose = true; n.name = 'Open end'; S.money += Math.round(LV(S).cost.brk * 0.4); tidy(S); if (S.nodes.includes(n) && degree(S, n) > 1) { delete n.loose; delete n.name; } solve(S); },
    bigger(S, n) { const c = LV(S).cost.up; if (!n.ready) return 'Wait until it is built'; if (n.lvl >= TYPES.sub.max) return 'Fully expanded'; if (job(S, n.id, 'bigger')) return 'Already on the list'; if (S.money < c) return 'Not enough money'; S.money -= c; n.cost += c; S.jobs.push({ id: S.next++, kind: 'bigger', ref: n.id, total: 12, left: 12 }); return ''; },
    hire(S) { const c = LV(S).cost.hire; if (S.crews >= 3) return 'Three crews is the limit'; if (S.money < c) return 'Not enough money'; S.money -= c; S.crews++; return ''; },
    // ---- getting ready for a storm, and cleaning up after it ----
    hardCost: l => l.path.length * HARD, buryCost: l => l.path.length * BURY, aidCost: S => AID[phase(S) === 'before' ? 0 : 1],
    toughen(S, l, k) { const c = k === 'bury' ? act.buryCost(l) : act.hardCost(l), t = l.path.length * (k === 'bury' ? BURYH : HARDH); if (l.kv !== 12) return 'Steel towers are already tough enough'; if (l.bury || (l.hard && k === 'hard')) return 'Already done'; if (!l.ready || l.broken) return 'Wait until it’s working'; if (job(S, l.id, 'hard') || job(S, l.id, 'bury')) return 'Already on the list'; if (S.money < c) return 'Not enough money'; S.money -= c; l.cost += c; S.jobs.push({ id: S.next++, kind: k, ref: l.id, total: t, left: t }); return ''; },
    wall(S, n) { if (n.wall) return 'Already done'; if (job(S, n.id, 'wall')) return 'Already on the list'; if (S.money < WALL) return 'Not enough money'; S.money -= WALL; n.cost += WALL; S.jobs.push({ id: S.next++, kind: 'wall', ref: n.id, total: WALLH, left: WALLH }); return ''; },
    aid(S) { const H = S.hur, c = act.aidCost(S), p = phase(S); if (p === 'on') return 'The roads are closed until the storm passes'; if ((H.here || 0) + (p === 'before' ? H.aid : (H.late ? H.late.n : 0)) >= AIDMAX) return 'That’s every crew they can spare'; if (S.money < c) return 'Not enough money'; S.money -= c; if (p === 'before') H.aid++; else { const k = S.morning ? S.k + 120 : S.k + 180; H.late = { n: (H.late ? H.late.n : 0) + 1, k: H.late ? H.late.k : k }; } return ''; },
    dry(S, n, where) { if (!n.flood) return 'It isn’t flooded'; if (job(S, n.id, 'dry')) return 'Already on the list'; const j = { id: S.next++, kind: 'dry', ref: n.id, total: 12, left: 12 }; if (where === 'first') S.jobs.unshift(j); else S.jobs.push(j); return ''; },
    setPrice(S, by) { S.price = Math.max(PMIN, Math.min(PMAX, S.price + by)); return ''; },
    move(S, j, by) { const i = S.jobs.indexOf(j), k = i + by; if (i < 0 || k < 0 || k >= S.jobs.length) return; S.jobs[i] = S.jobs[k]; S.jobs[k] = j; },
    first(S, j) { S.jobs = [j, ...S.jobs.filter(k => k !== j)]; },
    refund(S, o) { const j = job(S, o.id, o.path ? 'line' : o.type === 'plant' ? 'plant' : 'sub'); return o.burned ? 0 : Math.round(o.cost * (j && j.left === j.total ? 1 : 0.4)); },
    remove(S, o) {
      S.money += act.refund(S, o); S.jobs = S.jobs.filter(j => j.ref !== o.id);
      if (o.kv && o.path) S.lines = S.lines.filter(l => l !== o); else { for (const l of S.lines.filter(l => l.a === o.id || l.b === o.id)) act.remove(S, l); S.nodes = S.nodes.filter(n => n !== o); }
      S.nodes = S.nodes.filter(n => n.type !== 'pole' || S.lines.some(l => l.a === n.id || l.b === n.id)); solve(S);
    },
    // the shift plan. now: 'on' starts it this minute, 'off' stops it, or give a list of spans for the rest of today
    setPlan(S, n, a, b) { if (!n.plan) return 'That plant runs all day'; n.plan = [Math.max(0, Math.min(48, a)), Math.max(0, Math.min(48, b))]; solve(S); return ''; },
    today(S, n, how) { if (!n.plan || !n.ready) return 'It isn’t ready yet'; const i = clock(S), past = spans(n).filter(s => s[0] < i).map(([a, b]) => [a, Math.min(b, i)]), later = Array.isArray(how) ? how : how === 'on' ? [[i, Math.max(i + 2, n.plan[1], ...spans(n).map(s => s[1]))]] : []; const run = past.length && past[past.length - 1][1] === i ? past.pop() : null; if (run) { if (later.length && later[0][0] === i) later[0] = [run[0], later[0][1]]; else past.push(run); } n.now = [...past, ...later].filter(s => s[1] > s[0]); solve(S); return ''; },
    begin(S) { S.rec.exp = expect(S); S.morning = false; record(S); },
    // where: 'first' puts it ahead of everything, 'last' waits its turn
    repair(S, l, where) { if (!l.broken) return 'That line is fine'; if (job(S, l.id, 'repair')) return 'Already on the list'; const c = repairCost(S, l), t = repairHours(l); if (S.money < c) return 'Not enough money'; S.money -= c; const j = { id: S.next++, kind: 'repair', ref: l.id, total: t, left: t }; if (where === 'first') S.jobs.unshift(j); else S.jobs.push(j); return ''; }
  };
  return { LOW, IDLE, tripSoon, clock, spans, shifty, turning, warm, wx, extras, sizes, paper, hindsight, sure, areas, score, picky, PMIN, PMAX, phase, windAt, cast, lineRisk, lowSub, floodRisk, people, restore, broken, fixHours, AIDMAX, WALL, trace, DIESEL, isl, cutOff, shedOrder, fastSetup, RENEW, isRenew, isTie, tieCost, sun, breeze, sky, gust, battStep, firmCap, DEAL, DEALH, dealCost, dealable, asked, PF, tanOf, BANK, amt, kick, kickK, rushing, whatIf, PLANTS, STEAM, COLD, REAL, carnot, kelvin, tempOf, effOf, duty, after, pending, SPARE, plantCap, partMW, weakest, fuelOf, plantError, peakOf, zone, without, smoke, faceError, SIDES, faces, taken, autoSide, degree, TICK, DAYK, START, DIM, KV, LAND, CROSS, SPLIT, TYPES, RIVAL, hash, LV, inMap, hour, day, openK, isUser, isOpen, curve, fresh, node, line, named, nameOf, lineName, covers, nodeAt, linesAt, full, lineCap, wasteFull, subCap, live, job, working, check, touches, placeError, solve, lit, anger, mood, rate, step, forecast, breakLine, repairCost, repairHours, etas, expect, typical, loop, tripIn, slot, act };
})();
if (typeof module !== 'undefined') { module.exports = Sim; globalThis.Sim = Sim; }
