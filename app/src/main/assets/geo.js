// Calculos de rutas. Punto = [lat, lon, altura|null, ms|null, tramo]
const Geo = (() => {
  const R = Math.PI / 180;
  const dist = (a, b) => {
    const s = Math.sin((b[0] - a[0]) * R / 2) ** 2 + Math.cos(a[0] * R) * Math.cos(b[0] * R) * Math.sin((b[1] - a[1]) * R / 2) ** 2;
    return 12742000 * Math.asin(Math.sqrt(s));
  };
  const cumulative = p => { const c = [0]; for (let i = 1; i < p.length; i++) c[i] = c[i - 1] + (p[i][4] === p[i - 1][4] ? dist(p[i - 1], p[i]) : 0); return c; };

  // Media movil de la altura: quita el temblor del GPS antes de sumar desnivel
  const smooth = p => p.map((q, i) => {
    if (q[2] == null) return null;
    let s = 0, n = 0;
    for (let k = Math.max(0, i - 3); k <= Math.min(p.length - 1, i + 3); k++) if (p[k][2] != null) { s += p[k][2]; n++; }
    return s / n;
  });

  function stats(p) {
    const st = { dist: 0, up: 0, down: 0, max: null, min: null, time: 0, moving: 0 };
    const el = smooth(p);
    let ref = null;
    for (let i = 0; i < p.length; i++) {
      if (i && p[i][4] === p[i - 1][4]) {
        const d = dist(p[i - 1], p[i]);
        st.dist += d;
        if (p[i][3] && p[i - 1][3]) {
          const dt = (p[i][3] - p[i - 1][3]) / 1000;
          if (dt > 0) { st.time += dt; if (d / dt > 0.3) st.moving += dt; }
        }
      }
      const e = el[i];
      if (e == null) continue;
      st.max = st.max == null ? e : Math.max(st.max, e);
      st.min = st.min == null ? e : Math.min(st.min, e);
      if (ref == null) ref = e;
      else if (Math.abs(e - ref) >= 5) { if (e > ref) st.up += e - ref; else st.down += ref - e; ref = e; }
    }
    return st;
  }

  // Horario de sendero: 4 km/h en llano, 400 m/h subiendo, 600 m/h bajando; el mayor mas la mitad del menor
  const estimate = s => { const h = s.dist / 4000, v = s.up / 400 + s.down / 600; return 3600 * (Math.max(h, v) + Math.min(h, v) / 2); };

  function project(a, b, q) {
    const kx = Math.cos(q[0] * R) * 111320, ky = 110574;
    const ax = (a[1] - q[1]) * kx, ay = (a[0] - q[0]) * ky, dx = (b[1] - a[1]) * kx, dy = (b[0] - a[0]) * ky, l = dx * dx + dy * dy;
    const t = l ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l)) : 0;
    return { d: Math.hypot(ax + t * dx, ay + t * dy), t };
  }

  function simplify(p, tol) {
    if (p.length < 3) return p.slice();
    const keep = new Uint8Array(p.length); keep[0] = keep[p.length - 1] = 1;
    const st = [[0, p.length - 1]];
    while (st.length) {
      const [a, b] = st.pop(); let m = 0, k = -1;
      for (let i = a + 1; i < b; i++) { const d = project(p[a], p[b], p[i]).d; if (d > m) { m = d; k = i; } }
      if (m > tol) { keep[k] = 1; st.push([a, k], [k, b]); }
    }
    return p.filter((_, i) => keep[i]);
  }

  // Punto de la ruta mas cercano. Si el camino pasa dos veces por el sitio, prefiere seguir desde donde ibamos.
  function locate(p, cum, q, prev) {
    const c = []; let best = Infinity;
    for (let i = 1; i < p.length; i++) {
      if (p[i][4] !== p[i - 1][4]) continue;
      const r = project(p[i - 1], p[i], q);
      if (r.d < best) best = r.d;
      if (r.d <= best + 25) c.push({ d: r.d, at: cum[i - 1] + r.t * (cum[i] - cum[i - 1]) });
    }
    if (!c.length) { let k = 0; p.forEach((a, i) => { if (dist(a, q) < dist(p[k], q)) k = i; }); return { d: dist(p[k], q), at: cum[k] }; } // solo puntos sueltos
    const near = c.filter(x => x.d <= best + 25);
    if (prev == null) return near.reduce((a, b) => b.d < a.d - 25 ? b : a, near[0]);
    return near.reduce((a, b) => { const f = x => x.d + Math.min(400, Math.abs(x.at - prev)) * 0.5; return f(b) < f(a) ? b : a; }, near[0]);
  }

  const txt = (n, t) => { for (const c of n.children) if (c.localName === t) return c.textContent.trim(); return ''; };
  function parseGpx(xml) {
    const read = s => { const d = new DOMParser().parseFromString(s, 'text/xml'); return d.getElementsByTagName('parsererror').length ? null : d; }, raw = xml.replace(/^\uFEFF/, '').trim();
    // Algunos relojes y webs escriben mal las extensiones o dejan un & suelto: sin eso el recorrido se lee igual
    const doc = read(raw) || read(raw.replace(/<extensions\b[\s\S]*?<\/extensions>/g, '').replace(/&(?!(?:[a-z]+|#\d+|#x[\da-f]+);)/gi, '&amp;').replace(/&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[\da-f]+);)[a-z]+;/gi, ' '));
    if (!doc) throw Error('xml');
    const all = (n, t) => [...n.getElementsByTagNameNS('*', t)];
    const pt = (n, s) => {
      const e = parseFloat(txt(n, 'ele')), t = Date.parse(txt(n, 'time'));
      return [parseFloat(n.getAttribute('lat')), parseFloat(n.getAttribute('lon')), isNaN(e) ? null : e, isNaN(t) ? null : t, s];
    };
    const ok = p => isFinite(p[0]) && isFinite(p[1]) && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180;
    const out = [];
    for (const t of all(doc, 'trk')) {
      const pts = []; all(t, 'trkseg').forEach((s, i) => all(s, 'trkpt').forEach(n => pts.push(pt(n, i))));
      out.push({ name: txt(t, 'name'), desc: txt(t, 'desc') || txt(t, 'cmt'), pts: pts.filter(ok), wps: [] });
    }
    for (const t of all(doc, 'rte')) out.push({ name: txt(t, 'name'), desc: txt(t, 'desc'), pts: all(t, 'rtept').map(n => pt(n, 0)).filter(ok), wps: [] });
    const good = out.filter(r => r.pts.length > 1);
    if (!good.length) return good;
    const md = all(doc, 'metadata')[0];
    if (!good[0].name && md) good[0].name = txt(md, 'name');
    for (const n of all(doc, 'wpt')) {
      const p = pt(n, 0); if (!ok(p)) continue;
      const w = { lat: p[0], lon: p[1], ele: p[2], name: txt(n, 'name') || 'Punto' };
      let b = good[0], bd = Infinity;
      if (good.length > 1) for (const r of good) for (const q of r.pts) { const d = dist(q, p); if (d < bd) { bd = d; b = r; } }
      b.wps.push(w);
    }
    return good;
  }

  const x = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '');
  function toGpx(routes) {
    const o = ['<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="El Montanero Ripolletense" xmlns="http://www.topografix.com/GPX/1/1">'];
    for (const r of routes) for (const w of r.wps || []) o.push(`<wpt lat="${w.lat}" lon="${w.lon}">${w.ele != null ? `<ele>${w.ele}</ele>` : ''}<name>${x(w.name)}</name></wpt>`);
    for (const r of routes) {
      o.push(`<trk><name>${x(r.name)}</name>${r.desc ? `<desc>${x(r.desc)}</desc>` : ''}<trkseg>`);
      r.pts.forEach((p, i) => {
        if (i && p[4] !== r.pts[i - 1][4]) o.push('</trkseg><trkseg>');
        o.push(`<trkpt lat="${p[0]}" lon="${p[1]}">${p[2] != null ? `<ele>${p[2]}</ele>` : ''}${p[3] ? `<time>${new Date(p[3]).toISOString()}</time>` : ''}</trkpt>`);
      });
      o.push('</trkseg></trk>');
    }
    return o.join('\n') + '\n</gpx>\n';
  }

  // Une los caminos sueltos de una relacion de OpenStreetMap en una linea continua
  function joinWays(ways) {
    const segs = [];
    for (const w of ways) {
      if (w.length < 2) continue;
      const s = segs[segs.length - 1], near = (a, b) => dist(a, b) < 20;
      if (s) {
        const e = s[s.length - 1], a = w[0], z = w[w.length - 1];
        if (near(e, a)) { s.push(...w.slice(1)); continue; }
        if (near(e, z)) { s.push(...w.slice().reverse().slice(1)); continue; }
        if (near(s[0], a)) { s.reverse(); s.push(...w.slice(1)); continue; }
        if (near(s[0], z)) { s.reverse(); s.push(...w.slice().reverse().slice(1)); continue; }
      }
      segs.push(w.slice());
    }
    return segs.flatMap((s, i) => s.map(p => [p[0], p[1], null, null, i]));
  }

  const tileXY = (p, z) => { const n = 2 ** z, l = p[0] * R; return [Math.floor((p[1] + 180) / 360 * n), Math.floor((1 - Math.asinh(Math.tan(l)) / Math.PI) / 2 * n)]; };
  // Teselas alrededor de la ruta para llevarla sin cobertura
  function corridor(p, z0, z1) {
    const s = new Set();
    for (let z = z0; z <= z1; z++) for (let i = 0; i < p.length; i++) {
      const steps = i && p[i][4] === p[i - 1][4] ? Math.ceil(dist(p[i - 1], p[i]) / 200) : 1;
      for (let k = 1; k <= steps; k++) {
        const f = k / steps, a = steps > 1 ? p[i - 1] : p[i];
        const [x, y] = tileXY([a[0] + (p[i][0] - a[0]) * f, a[1] + (p[i][1] - a[1]) * f], z);
        for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) s.add(z + '/' + (x + dx) + '/' + (y + dy));
      }
    }
    return [...s];
  }
  return { dist, cumulative, smooth, stats, estimate, simplify, locate, parseGpx, toGpx, joinWays, corridor };
})();
if (typeof module !== 'undefined') module.exports = Geo;
