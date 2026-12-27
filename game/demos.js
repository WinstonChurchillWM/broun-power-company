// Demonstrations drawn with the real map, so what people see in a lesson is what they will do in the game.
(() => {
  const home = (name, x, y, mw) => ({ type: 'home', name, x, y, w: 3, h: 2, day: 1, lo: mw, hi: mw }), plant = (x, y) => ({ type: 'plant', x, y, w: 3, h: 3 });
  const base = { demo: true, km: 0.5, steady: true, budget: 1e9, crews: 9, rate: 1, kv: [12, 69], cost: { hire: 1, sub: 1, up: 1 }, days: 0, steps: [], tips: [], learned: [] };
  Levels.push(
    { ...base, id: 'dDraw', w: 10, h: 6, terrain: (x, y) => x === 4 && y < 2 ? 'wood' : x === 5 && y < 2 ? 'wood' : 'grass', nodes: [plant(0, 1), home('Homes', 7, 2, 3)] },
    { ...base, id: 'dStep', w: 18, h: 7, terrain: (x, y) => x === 5 ? 'river' : 'grass', nodes: [plant(0, 2), home('Homes', 15, 0, 4), home('More homes', 15, 4, 4)] },
    { ...base, id: 'dCross', w: 14, h: 9, terrain: () => 'grass', nodes: [plant(0, 3), home('Homes', 5, 7, 4), home('Downtown', 10, 0, 6)] },
    { ...base, id: 'dSplit', w: 13, h: 9, terrain: () => 'grass', nodes: [plant(0, 3), home('Homes', 5, 7, 3), home('More homes', 9, 3, 3)] }
  );
  const { act } = Sim, row = (y, a, b) => { const r = []; for (let x = a; a <= b ? x <= b : x >= b; x += a <= b ? 1 : -1) r.push([x, y]); return r; }, col = (x, a, b) => { const r = []; for (let y = a; a <= b ? y <= b : y >= b; y += a <= b ? 1 : -1) r.push([x, y]); return r; };
  const fresh = (id, h = 13) => { const S = Sim.fresh(id, 7); S.k = h * 10; S.flat = true; Sim.solve(S); return S; };
  const lay = (S, kv, from, path) => { const e = act.line(S, kv, { id: from }, path); if (e) throw Error('demo: ' + e); const l = Sim.line(S, S.made); l.ready = true; S.jobs = []; Sim.solve(S); return l; };
  const station = (S, x, y) => { act.sub(S, x, y, 2); const n = Sim.node(S, S.made); n.ready = true; S.jobs = []; Sim.solve(S); return n; };

  // a small live map. frame(t) returns { S, ui, hand, zoom, at }
  function mini(box, frame) {
    const cv = box.querySelector('canvas'), cx = cv.getContext('2d'); let t0 = performance.now();
    const go = () => {
      const w = cv.clientWidth || 480, h = cv.clientHeight || 230, d = Math.min(2, devicePixelRatio || 1); if (cv.width !== Math.round(w * d)) { cv.width = w * d; cv.height = h * d; }
      const f = frame((performance.now() - t0) / 1000), L = Sim.LV(f.S), b = Art.bounds(L), z = Math.min(w / (b.w + 40), h / (b.h + 124)) * (f.zoom || 1), foc = f.at ? Art.iso(...f.at) : [b.cx, b.cy - 14], ui = { tool: null, hover: null, sel: null, tile: null, marks: [], route: null, bad: '', flow: performance.now() / 1000, time: performance.now() / 1000, still: false, when: () => '', plain: true, ...f.ui };
      Art.draw(cx, f.S, { x: foc[0], y: foc[1], z }, w, h, d, ui);
      if (f.hand) { const p = Art.iso(...f.hand); cx.setTransform(d * z, 0, 0, d * z, d * (w / 2 - foc[0] * z), d * (h / 2 - foc[1] * z)); cx.translate(p[0], p[1]); cx.scale(1 / z, 1 / z); cx.beginPath(); cx.arc(0, 0, f.press ? 12 : 17, 0, 7); cx.fillStyle = f.press ? 'rgba(255,176,31,.95)' : 'rgba(255,255,255,.65)'; cx.fill(); cx.lineWidth = 3; cx.strokeStyle = '#12302b'; cx.stroke(); }
    };
    go.mini = true; go.restart = () => t0 = performance.now(); return go;
  }
  // steps play in order and repeat. Each has a caption, a length in seconds, and a picture for u from 0 to 1.
  function play(box, steps) {
    const cap = box.querySelector('.steps'); let shown = -1; const total = steps.reduce((s, q) => s + q.s, 0);
    cap.innerHTML = steps.map((q, i) => `<li><b>${i + 1}</b><span>${q.cap}</span></li>`).join('');
    return mini(box, t => { let u = t % total, i = 0; while (u > steps[i].s) u -= steps[i++].s; if (i !== shown) { shown = i; [...cap.children].forEach((e, j) => e.className = j === i ? 'on' : j < i ? 'was' : ''); } return steps[i].at(Math.min(1, u / steps[i].s)); });
  }
  const along = (p, u) => { const v = Math.max(0, Math.min(p.length - 1, u * (p.length - 1))), i = Math.floor(v), f = v - i, a = p[i], b = p[Math.min(p.length - 1, i + 1)]; return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]; };
  // the route as it looks while someone drags it
  const drag = (S, kv, id, path, u) => { const n = Math.floor(u * path.length + 0.001), p = path.slice(0, n); return { S, hand: u <= 0 ? path[0] : along(path, u), press: true, ui: { tool: { kv, start: { id }, path: p }, route: p.length ? Sim.check(S, kv, { id }, p) : null } }; };
  const canvas = '<canvas class="mini"></canvas>';

  Lessons.draw = { title: 'How to build a power line', text: ['Watch once, then you’ll do it for real.', ''], game: 'Every tile you cross costs money and crew time, so shorter is usually better.', html: canvas + '<ol class="steps"></ol>',
    run(box) {
      const A = fresh('dDraw'), P = A.nodes[0].id, path = row(2, 3, 7), B = fresh('dDraw'); lay(B, 12, P, path); const C = fresh('dDraw'); act.line(C, 12, { id: P }, path); const D = fresh('dDraw', 20); lay(D, 12, D.nodes[0].id, path);
      return play(box, [
        { cap: 'Choose <strong>Power line</strong> in the bar at the bottom.', s: 1.8, at: () => ({ S: A, ui: { marks: [A.nodes[0]] } }) },
        { cap: 'Press on the <strong>power plant</strong> and keep holding.', s: 1.8, at: u => ({ S: A, hand: [2, 2], press: u > 0.5, ui: { tool: { kv: 12, start: { id: P }, path: [] } } }) },
        { cap: '<strong>Drag tile by tile</strong> until you reach the homes, then let go.', s: 3, at: u => drag(A, 12, P, path, u) },
        { cap: 'Tap <strong>Build it</strong>. The line is see-through until your crew builds it.', s: 2.4, at: () => ({ S: C, ui: { when: () => 'done today' } }) },
        { cap: '<strong>Start the day</strong>. The crew builds it and the lights come on.', s: 3.4, at: u => u < 0.3 ? { S: B } : { S: D } }
      ]);
    } };

  Lessons.steps = { title: 'HV line, substation, LV lines', text: ['High voltage is for the long trip. It’s far too strong for a house, so a substation near town steps it down, and LV lines carry it the last stretch.', ''], game: 'The buttons are in the same order: HV line, Substation, LV line.', html: canvas + '<ol class="steps"></ol>',
    run(box) {
      const path = [...row(3, 3, 8), [9, 3]], p1 = [[12, 2], [13, 2], [13, 1], [14, 1], [15, 1]], p2 = [[12, 3], [13, 3], [13, 4], [14, 4], [15, 4]];
      const A = fresh('dStep'), bad = row(3, 3, 14), B = fresh('dStep'), sb = station(B, 10, 2), C = fresh('dStep'), sc = station(C, 10, 2), tp = row(3, 3, 10); lay(C, 69, C.nodes[0].id, tp); const D = fresh('dStep'), sd = station(D, 10, 2); lay(D, 69, D.nodes[0].id, tp); lay(D, 12, sd.id, p1); lay(D, 12, sd.id, p2);
      const E = fresh('dStep'), se = station(E, 10, 2); lay(E, 69, E.nodes[0].id, tp); lay(E, 12, se.id, p1);
      return play(box, [
        { cap: '<strong>Put a substation near the homes.</strong> It can go on any dry, empty land, and it fills 4 tiles.', s: 3.6, at: u => { const x = Math.round(7 + 3 * Math.min(1, u * 1.6)), y = u < 0.3 ? 4 : u < 0.55 ? 3 : 2; return u > 0.8 ? { S: B } : { S: A, hand: [x + 0.5, y + 0.5], press: u > 0.68, ui: { tool: { sub: true }, hover: [x, y] } }; } },
        { cap: '<strong>Run an HV line</strong> from the plant to the substation. This is the long trip.', s: 3.6, at: u => u < 0.75 ? drag(B, 69, B.nodes[0].id, tp, u / 0.75) : { S: C } },
        { cap: '<strong>Run LV lines</strong> from the substation to each neighborhood. This is the last stretch.', s: 4, at: u => u < 0.42 ? drag(C, 12, sc.id, p1, u / 0.42) : u < 0.55 ? { S: E } : u < 0.9 ? drag(E, 12, se.id, p2, (u - 0.55) / 0.35) : { S: D } },
        { cap: 'High voltage goes in the <strong>blue side</strong>. Low voltage comes out the <strong>yellow sides</strong>.', s: 4, at: () => ({ S: D }) }
      ]);
    } };

  Lessons.cross = { title: 'Crossing is not connecting', text: ['Two lines can share a tile without touching. Tap each one to see where the power goes.', ''], game: 'To cross, draw straight over the other line and keep going. To connect, end your line on it.', html: '<div class="sw n3" id="cr"><button data-i="0" aria-pressed="true">Crossing</button><button data-i="1" aria-pressed="false">Same voltage</button><button data-i="2" aria-pressed="false">HV to LV</button></div>' + canvas + '<p class="cap" id="crt"></p>',
    run(box) {
      const A = fresh('dCross'), sa = station(A, 10, 4); lay(A, 69, A.nodes[0].id, row(4, 3, 10)); lay(A, 12, A.nodes[0].id, [...row(3, 3, 6), ...col(6, 4, 7)]); lay(A, 12, sa.id, [[10, 3], [10, 2], [10, 1]]);
      const B = fresh('dSplit'); lay(B, 12, B.nodes[0].id, row(4, 3, 9)); act.line(B, 12, { line: B.lines[0].id, x: 6, y: 4 }, col(6, 5, 7)); for (const l of B.lines) l.ready = true; B.jobs = []; Sim.solve(B);
      const C = fresh('dStep'), sc = station(C, 10, 2); lay(C, 69, C.nodes[0].id, row(3, 3, 10)); lay(C, 12, sc.id, [[12, 2], [13, 2], [13, 1], [14, 1], [15, 1]]); lay(C, 12, sc.id, [[12, 3], [13, 3], [13, 4], [14, 4], [15, 4]]);
      const T = ['The HV line hops over the LV line. That half circle is how engineers draw it on a circuit diagram: the wires cross but never touch. It works for any two lines and costs a little extra.', 'Same voltage, so they can connect. The yellow dot marks the split, and both branches share the line behind it.', 'Different voltages can never connect directly. A substation sits between them and changes high voltage into the voltage homes use.']; let m = 0; const say = () => box.querySelector('#crt').textContent = T[m]; say();
      box.querySelector('#cr').onclick = e => { const b = e.target.closest('button'); if (!b) return; m = +b.dataset.i; box.querySelectorAll('#cr button').forEach((q, i) => q.setAttribute('aria-pressed', i === m)); say(); };
      return mini(box, () => ({ S: [A, B, C][m], zoom: [2.1, 1.5, 1.45][m], at: [[6.6, 4.2], [6, 4.4], [11.5, 3]][m], ui: { marks: m === 0 ? [{ x: 6, y: 4, w: 1, h: 1 }] : m === 2 ? [sc] : [] } }));
    } };

  Lessons.sides = { title: 'A substation has two kinds of sides', text: ['It fills 4 tiles. One whole side is for high voltage, and the other three are for low voltage.', ''], game: 'The spots light up while you draw a line, so you can see where it’s allowed to connect. Each spot takes one line.', html: canvas + '<ol class="steps"></ol>',
    run(box) {
      const A = fresh('dStep'), B = fresh('dStep'); station(B, 10, 2); const D = fresh('dStep'), d = station(D, 10, 2); lay(D, 69, D.nodes[0].id, row(3, 3, 10)); lay(D, 12, d.id, [[12, 2], [13, 2], [13, 1], [14, 1], [15, 1]]); lay(D, 12, d.id, [[12, 3], [13, 3], [13, 4], [14, 4], [15, 4]]); const at = [10.5, 2.5], zoom = 2.6;
      return play(box, [
        { cap: '<strong>Blue is HV.</strong> It’s one side, two tiles wide, and only HV lines connect there.', s: 3.6, at: () => ({ S: B, at, zoom, ui: { faces: 69 } }) },
        { cap: '<strong>Yellow is LV.</strong> The other three sides have six spots for LV lines.', s: 3.6, at: () => ({ S: B, at, zoom, ui: { faces: 12 } }) },
        { cap: '<strong>Rotate it</strong> before you build. Pointing blue at the plant usually keeps the HV line short.', s: 4, at: u => ({ S: A, at, zoom, ui: { tool: { sub: true, at: [10, 2], side: [2, 3, 0, 1, 2][Math.min(4, Math.floor(u * 5))] } } }) },
        { cap: 'Power comes in blue and goes out yellow.', s: 4, at: () => ({ S: D, at, zoom: 1.9 }) }
      ]);
    } };
})();
