'use strict';
// Calculos sobre el camino: firme, cruces, subidas, cortar, unir y trozos en coche. Sin pantalla: se puede probar suelto
const Way = (() => {
  const G = typeof Geo !== 'undefined' ? Geo : require('./geo.js'), R = Math.PI / 180;
  const bear = (a, b) => (Math.atan2((b[1] - a[1]) * Math.cos(a[0] * R), b[0] - a[0]) / R + 360) % 360, turn = (a, b) => (b - a + 540) % 360 - 180; // + derecha, - izquierda
  const HARD = /^(asphalt|paved|concrete.*|paving_stones|sett|chipseal|cobblestone|unhewn_cobblestone|metal)$/, ROAD = /^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|service|road|cycleway|pedestrian)(_link)?$/, CARS = /^(trunk|primary|secondary|tertiary)(_link)?$/;
  const kind = t => t.highway === 'via_ferrata' ? 'ferrata' : HARD.test(t.surface || '') && !/^(path|footway|steps|bridleway)$/.test(t.highway) ? 'asfalto' : t.highway === 'track' || (ROAD.test(t.highway) && t.surface && !HARD.test(t.surface)) ? 'pista' : ROAD.test(t.highway) ? 'asfalto' : /^(asphalt|concrete.*|paving_stones)$/.test(t.surface || '') ? 'asfalto' : 'sendero';
  const shut = t => { const f = t.foot || t.access; return f === 'no' || f === 'private' ? 1 : 0; }, SAC = ['hiking', 'mountain_hiking', 'demanding_mountain_hiking', 'alpine_hiking', 'demanding_alpine_hiking', 'difficult_alpine_hiking'];
  const at = (P, cum, d) => { d = Math.max(0, Math.min(cum[cum.length - 1], d)); let a = 0, b = cum.length - 1; while (b - a > 1) { const m = a + b >> 1; cum[m] <= d ? a = m : b = m; } const l = cum[b] - cum[a], t = l ? (d - cum[a]) / l : 0; return [P[a][0] + (P[b][0] - P[a][0]) * t, P[a][1] + (P[b][1] - P[a][1]) * t]; };
  function scan(P, ways) {
    const cum = G.cumulative(P), tot = cum[cum.length - 1]; if (tot < 50) return null; const grid = new Map(), C = .0006, W = ways.filter(w => w.geometry && w.geometry.length > 1 && w.tags && !/^(corridor|proposed|construction|elevator|platform|raceway)$/.test(w.tags.highway)), key = (a, b) => a + '_' + b;
    W.forEach((w, wi) => { for (let i = 1; i < w.geometry.length; i++) { const a = w.geometry[i - 1], b = w.geometry[i]; if (!a || !b) continue; const s = [wi, i, [a.lat, a.lon], [b.lat, b.lon]], n = Math.max(1, Math.ceil(Math.max(Math.abs(b.lat - a.lat), Math.abs(b.lon - a.lon)) / C)), seen = new Set(); for (let k = 0; k <= n; k++) { const y = Math.floor((a.lat + (b.lat - a.lat) * k / n) / C), x = Math.floor((a.lon + (b.lon - a.lon) * k / n) / C); for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const q = key(y + dy, x + dx); if (!seen.has(q)) { seen.add(q); if (!grid.has(q)) grid.set(q, []); grid.get(q).push(s); } } } } });
    const off = (a, b, q) => { const kx = Math.cos(q[0] * R) * 111320, ky = 110574, ax = (a[1] - q[1]) * kx, ay = (a[0] - q[0]) * ky, dx = (b[1] - a[1]) * kx, dy = (b[0] - a[0]) * ky, l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l)) : 0; return Math.hypot(ax + t * dx, ay + t * dy); };
    const near = (q, dir) => { let b = null, m = 32; for (const s of grid.get(key(Math.floor(q[0] / C), Math.floor(q[1] / C))) || []) { const d = off(s[2], s[3], q); if (d > 32) continue; const t = Math.abs(turn(bear(s[2], s[3]), dir)), c = d + Math.min(t, 180 - t) / 90 * 14; if (c < m) { m = c; b = s; } } return b && W[b[0]]; };
    const step = Math.max(15, tot / 4000), runs = [], sum = { sendero: 0, pista: 0, asfalto: 0, ferrata: 0, nada: 0 }; let priv = 0, cars = 0, sac = 0, sacM = 0;
    for (let d = step / 2; d < tot; d += step) { const q = at(P, cum, d), w = near(q, bear(at(P, cum, d - 8), at(P, cum, d + 8))), k = w ? kind(w.tags) : 'nada', p = w ? shut(w.tags) : 0; sum[k] += step; priv += p * step; if (w && CARS.test(w.tags.highway)) cars += step; if (w) { const s = SAC.indexOf(w.tags.sac_scale) + 1; if (s > sac) { sac = s; sacM = 0; } if (s && s === sac) sacM += step; } const l = runs[runs.length - 1]; if (l && l[2] === k && l[3] === p) l[1] = d + step / 2; else runs.push([d - step / 2, d + step / 2, k, p]); }
    // Trocitos de menos de 60 m entre dos iguales: suelen ser ruido del GPS
    for (let i = 1; i < runs.length - 1; i++) if (runs[i][1] - runs[i][0] < 60 && runs[i - 1][2] === runs[i + 1][2] && runs[i - 1][3] === runs[i + 1][3] && !runs[i][3]) { sum[runs[i][2]] -= runs[i][1] - runs[i][0]; sum[runs[i - 1][2]] += runs[i][1] - runs[i][0]; runs[i - 1][1] = runs[i + 1][1]; runs.splice(i, 2); i--; }
    const ok = 1 - sum.nada / tot; for (const k in sum) sum[k] = Math.round(Math.max(0, sum[k]));
    return { v: 1, tot: Math.round(tot), ok: +ok.toFixed(2), sum, priv: Math.round(priv), cars: Math.round(cars), sac, sacM: Math.round(sacM), runs: runs.map(r => [Math.round(r[0]), Math.round(r[1]), r[2], r[3]]), cues: cues(P, cum, W) };
  }
  // Un aviso solo donde de verdad hay que elegir: un cruce donde otro camino podria confundir
  function cues(P, cum, W) {
    const deg = new Map(), tot = cum[cum.length - 1], out = [];
    W.forEach(w => { const n = w.nodes || []; n.forEach((id, i) => { const g = w.geometry[i]; if (!g) return; if (!deg.has(id)) deg.set(id, { q: [g.lat, g.lon], e: [] }); for (const s of [-1, 1]) if (n[i + s] != null && w.geometry[i + s]) { let k = i + s, l = 0, a = g; while (w.geometry[k]) { l += G.dist([a.lat, a.lon], [w.geometry[k].lat, w.geometry[k].lon]); a = w.geometry[k]; if (l > 18 || !w.geometry[k + s]) break; k += s; } deg.get(id).e.push({ b: bear([g.lat, g.lon], [a.lat, a.lon]), w }); } }); });
    for (const { q, e } of deg.values()) {
      if (e.length < 3) continue; const hit = []; // cada vez que la ruta pasa por el cruce
      for (let i = 1; i < P.length; i++) { if (P[i][4] !== P[i - 1][4]) continue; const a = P[i - 1], b = P[i], kx = Math.cos(q[0] * R) * 111320, ky = 110574, ax = (a[1] - q[1]) * kx, ay = (a[0] - q[0]) * ky; if (Math.hypot(ax, ay) > cum[i] - cum[i - 1] + 20) continue; const dx = (b[1] - a[1]) * kx, dy = (b[0] - a[0]) * ky, l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l)) : 0, d = Math.hypot(ax + t * dx, ay + t * dy), c = cum[i - 1] + t * (cum[i] - cum[i - 1]); if (d > 18) continue; const h = hit[hit.length - 1]; if (h && c - h.c < 60) { if (d < h.d) { h.c = c; h.d = d; } } else hit.push({ c, d }); }
      for (const h of hit) {
        if (h.c < 15 || h.c > tot - 15) continue; const p = at(P, cum, h.c), inn = bear(at(P, cum, h.c - 22), p), go = bear(p, at(P, cum, h.c + 22)), t = turn(inn, go), back = (inn + 180) % 360, used = new Set(), mark = (b, lim) => { let k = -1, m = lim; e.forEach((x, i) => { const z = Math.abs(turn(x.b, b)); if (!used.has(i) && z < m) { m = z; k = i; } }); if (k >= 0) used.add(k); return k; }; const g = mark(go, 50); mark(back, 50);
        const alt = e.filter((_, i) => !used.has(i)).map(x => Math.abs(turn(inn, x.b))).filter(x => x < 150); if (!alt.length) continue; const A = Math.abs(t), ahead = Math.min(...alt); if (A < 30 && ahead > 55) continue; // se sigue recto y nadie duda
        const nm = g >= 0 && e[g].w.tags.name, s = t > 0 ? 'derecha' : 'izquierda'; out.push({ at: h.c, q: [+p[0].toFixed(5), +p[1].toFixed(5)], t: Math.round(t), s: A < 22 ? 'sigue recto' : A < 50 ? `sigue por la ${s}` : A < 140 ? `gira a la ${s}` : `gira del todo a la ${s}`, n: nm || '' });
      }
    }
    out.sort((a, b) => a.at - b.at); const o = []; for (const c of out) { const l = o[o.length - 1]; if (l && c.at - l.at < 30) { if (Math.abs(c.t) > Math.abs(l.t)) o[o.length - 1] = c; } else o.push(c); } return o.map(c => [Math.round(c.at), ...c.q, c.s, c.n]);
  }
  // Subidas: de un minimo a un maximo, perdonando bajadas cortas
  function climbs(P) {
    const cum = G.cumulative(P), el = G.smooth(P), o = []; let lo = -1, hi = -1; const end = () => { if (lo >= 0 && hi > lo) { const up = el[hi] - el[lo], d = cum[hi] - cum[lo]; if (up >= 60 && d > 0 && up / d >= .03) o.push({ a: cum[lo], b: cum[hi], up, d, g: up / d * 100, top: el[hi] }); } };
    el.forEach((e, i) => { if (e == null) return; if (lo < 0) { lo = hi = i; return; } if (e > el[hi]) hi = i; else if (el[hi] - e > Math.max(25, (el[hi] - el[lo]) * .2)) { end(); lo = hi = i; } else if (e <= el[lo] && hi === lo) lo = hi = i; else if (e < el[lo]) { end(); lo = hi = i; } }); end(); return o;
  }
  // Quedarse con [i, j] o quitarlo. Si al quitar los extremos casi se tocan, el camino sigue sin salto
  const keepPart = (P, i, j) => P.slice(i, j + 1);
  function dropPart(P, i, j) {
    if (i <= 0) return P.slice(j); if (j >= P.length - 1) return P.slice(0, i + 1); const A = P.slice(0, i + 1), B = P.slice(j).map(p => p.slice()), a = P[i], b = P[j], gap = G.dist(a, b);
    if (a[4] === b[4] && gap < 60) { if (a[3] && b[3]) { const sh = b[3] - a[3] - gap / 1.1 * 1000; B.forEach(p => { if (p[3]) p[3] = Math.round(p[3] - sh); }); } return A.concat(gap < 1 ? B.slice(1) : B); }
    const z = Math.max(...A.map(p => p[4] || 0)) + 1, m = Math.min(...B.map(p => p[4] || 0)); B.forEach(p => { p[4] = (p[4] || 0) - m + z; }); return A.concat(B);
  }
  function join(A, B) { // en el orden que menos hueco deje, o por la hora si las dos la tienen
    const ta = A[0][3], tb = B[0][3], z = l => l[l.length - 1], rev = l => l.slice().reverse().map(p => [p[0], p[1], p[2], null, p[4]]); let o;
    if (ta && tb && z(A)[3] && z(B)[3] && (z(A)[3] <= tb || z(B)[3] <= ta)) o = z(A)[3] <= tb ? [A, B] : [B, A]; else { const c = [[A, B], [B, A], [A, rev(B)], [rev(A), B]].map((x, i) => ({ x, d: G.dist(z(x[0]), x[1][0]) + (i > 1 ? 200 : 0) })); o = c.sort((a, b) => a.d - b.d)[0].x; }
    const s = Math.max(...o[0].map(p => p[4] || 0)), gap = G.dist(z(o[0]), o[1][0]), m = Math.min(...o[1].map(p => p[4] || 0)), timed = o.every(l => l.every(p => p[3])) && z(o[0])[3] <= o[1][0][3], clean = l => timed ? l : l.map(p => [p[0], p[1], p[2], null, p[4]]);
    return { gap, pts: clean(o[0]).concat(clean(o[1]).map(p => [p[0], p[1], p[2], p[3], (p[4] || 0) - m + s + (gap < 60 && !timed ? 0 : 1)])) };
  }
  // Trozo en coche al final (o al principio) de una salida a pie: velocidad media de mas de 22 km/h durante 2 minutos
  function carCut(P) {
    const n = P.length; if (n < 20 || !P[0][3] || !P[n - 1][3]) return null; const cum = G.cumulative(P), v = (i, j) => { const t = (P[j][3] - P[i][3]) / 1000; return t > 0 ? G.dist(P[i], P[j]) / t * 3.6 : 0; }, win = i => { let j = i; while (j < n - 1 && P[j][3] - P[i][3] < 60000) j++; return j; }; const fast = P.map((_, i) => { const j = win(i); return P[j][3] - P[i][3] >= 20000 && v(i, j) > 22; }), F = fast.map((x, i) => x ? i : -1).filter(i => i >= 0); if (F.length < 2) return null;
    const tail = (() => { const e = F[F.length - 1]; if ((P[n - 1][3] - P[win(e)][3]) / 1000 > 900) return null; let s = e; for (let k = F.length - 2; k >= 0 && (P[s][3] - P[F[k]][3]) / 1000 < 480; k--) s = F[k]; return s > 0 && P[n - 1][3] - P[s][3] > 120000 && cum[n - 1] - cum[s] > 1200 && s > n * .05 && cum[s] > 300 ? s : null; })();
    return tail == null ? null : { from: tail, dist: cum[n - 1] - cum[tail], secs: (P[n - 1][3] - P[tail][3]) / 1000 };
  }
  return { bear, turn, at, scan, climbs, keepPart, dropPart, join, carCut, kind, SAC };
})();
if (typeof module !== 'undefined') module.exports = Way;
