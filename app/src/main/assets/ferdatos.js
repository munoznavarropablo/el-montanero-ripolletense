'use strict';
// Lectura de vias ferratas de OpenStreetMap: junta tramos, carteles y nombres en una sola ficha por ferrata. Sin pantalla.
const FerData = (() => {
  const dist = (a, b) => { const R = Math.PI / 180, s = Math.sin((b[0] - a[0]) * R / 2) ** 2 + Math.cos(a[0] * R) * Math.cos(b[0] * R) * Math.sin((b[1] - a[1]) * R / 2) ** 2; return 12742000 * Math.asin(Math.sqrt(s)); };
  const query = b => `[out:json][timeout:90];(way["highway"="via_ferrata"](${b});nwr["via_ferrata_scale"](${b});nwr["climbing"="via_ferrata"](${b});nwr["sport"="via_ferrata"](${b});relation["route"="via_ferrata"](${b});nwr["sport"="climbing"]["name"~"ferra(da|ta)",i](${b});nwr["tourism"~"attraction|information"]["name"~"ferra(da|ta)",i](${b});way["highway"="path"]["name"~"v[ií]a ferra(da|ta)",i](${b}););out tags geom qt;`;
  const AUX = /\b(acc[eé]s|acceso|aproximaci[oó]n?|d'aproximaci[oó]|retorn\w*|regreso|retour|escape|bajada|baixada|descens\w*|descenso|sortida|salida)\b/i;
  const isName = n => /v[ií]as?\s+(?:f|h)erra(da|ta)|^ferra(da|ta)\b|\bferrata\b/i.test(n || '');
  const SHUT = /tancad|cerrad|clausurad|desmantelad|ferm[ée]e?\b|closed/i;
  const tidy = n => String(n || '').replace(/^\s*(inicio|inici|cartel|entrada|fin|final|start)\s+(de\s+(la\s+)?)?/i, '').replace(/\((tancada|cerrada|clausurada)[^)]*\)/ig, '').replace(/[([]?\bK\s?\d\s?[+-]?(\s?[/-]\s?K?\d\+?)?\b\+?[)\]]?/ig, '').replace(/["“”]/g, "").replace(/\s+i$/i, "").replace(/^\s+|[\s,;.-]+$/g, '').replace(/\s+/g, ' ');
  const key = n => tidy(n).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/v[i]as?\s+(f|h)erra(da|ta)|ferra(da|ta)|equipada|\b(de|del|la|las|el|els|les|los|lo|du|des|d|l|i|y)\b/g, '').replace(/[^a-z0-9]/g, '');
  const gradeIn = s => { const m = /\bK\s?([1-7])\s?(\+)?/i.exec(s || '') || /^\s*([1-7])\s*(\+)?/.exec(s || ''); return m ? +m[1] + (m[2] ? .5 : 0) : 0; }; // 3+ -> 3.5
  function read(els) {
    const it = els.map(e => {
      const t = e.tags || {}, g = (e.geometry || []).filter(Boolean).map(p => [p.lat, p.lon]), at = e.lat != null ? [e.lat, e.lon] : g.length ? g[Math.floor(g.length / 2)] : e.bounds ? [(e.bounds.minlat + e.bounds.maxlat) / 2, (e.bounds.minlon + e.bounds.maxlon) / 2] : null; if (!at) return null;
      const vf = t.highway === 'via_ferrata' || t.climbing === 'via_ferrata' || t.sport === 'via_ferrata' || t.route === 'via_ferrata' || t.via_ferrata === 'yes', nm = isName(t.name); if (!vf && !nm) return null; if (nm && !vf && (t.information === 'office' || t.amenity || t.shop || /hotel|apartment|guest_house/.test(t.tourism || ''))) return null;
      return { t, g, at, vf, id: `${e.type[0]}${e.id}`, k: vf || nm ? key(t.name) : '', part: /tirolina|^pont|^puente|tram[o]?\b|slope|varian/i.test(t.name || ''), aux: AUX.test(t.name || '') ? /retorn|regreso|retour|bajada|baixada|descens|sortida|salida/i.test(t.name) ? 'v' : /escape/i.test(t.name) ? 'e' : 'i' : '' };
    }).filter(Boolean);
    const near = (a, b) => { const A = a.g.length ? [a.g[0], a.at, a.g[a.g.length - 1]] : [a.at], B = b.g.length ? [b.g[0], b.at, b.g[b.g.length - 1]] : [b.at]; let m = 1e9; for (const x of A) for (const y of B) m = Math.min(m, dist(x, y)); return m; }, G = [];
    for (const x of it.filter(x => x.k && !x.part && !x.aux)) { const g = G.find(g => (g.k === x.k || (Math.min(g.k.length, x.k.length) > 5 && (g.k.includes(x.k) || x.k.includes(g.k)))) && g.l.some(y => near(x, y) < 1500)); if (g) { g.l.push(x); if (x.k.length < g.k.length) g.k = x.k; } else G.push({ k: x.k, l: [x] }); }
    let rest = it.filter(x => !x.aux && (!x.k || x.part)), moved = true; // tramos sin nombre: al de al lado, y asi en cadena
    while (moved) { moved = false; rest = rest.filter(x => { let b = null, m = 160; for (const g of G) for (const y of g.l) { const d = near(x, y); if (d < m) { m = d; b = g; } } if (b) { b.l.push(x); moved = true; } return !b; }); }
    for (const x of rest.filter(x => x.vf)) { const g = G.find(g => !g.k && g.l.some(y => near(x, y) < 200)); if (g) g.l.push(x); else G.push({ k: '', l: [x] }); }
    for (const x of it.filter(x => x.aux)) { let b = null, m = 900; for (const g of G) { const d = Math.min(...g.l.map(y => near(x, y))) - (key(x.t.name.replace(AUX, '').replace(/cam[ií](no)?\s/i, '')).includes(g.k) && g.k ? 600 : 0); if (d < m) { m = d; b = g; } } if (b) (b.aux = b.aux || []).push(x); } // accesos, retornos y escapes
    return G.map(g => {
      const T = g.l.map(x => x.t), first = g.l.find(x => x.t.via_ferrata === 'start') || g.l.find(x => x.k && x.t.highway === 'via_ferrata') || g.l.find(x => x.k) || g.l[0], ways = g.l.filter(x => x.g.length > 1 && x.t.highway === 'via_ferrata'), all = f => T.map(f).filter(Boolean);
      const names = g.l.filter(x => x.k && !x.part).map(x => tidy(x.t.name)).sort((a, b) => a.length - b.length), len = ways.reduce((s, x) => s + x.g.slice(1).reduce((a, p, i) => a + dist(x.g[i], p), 0), 0), n = names.find(isName) || names[0] || '';
      if (!g.k && !ways.length) return null; if (!g.k && len < 90) return null; // un paso equipado suelto no es una ferrata
      const at = first.g.length ? first.g[0] : first.at, o = { id: first.id, n, a: [+at[0].toFixed(5), +at[1].toFixed(5)] }, k = Math.max(0, ...T.flatMap(t => [gradeIn(t.via_ferrata_scale), gradeIn((/K\s?[1-7]\s?\+?/i.exec(t.name || '') || [''])[0])])); if (k) o.k = k;
      if (len > 20) o.l = Math.round(len); const c = f => T.filter(f).length, b = c(t => t.bridge && t.bridge !== 'no' || /pont|puente/i.test(t.name || '')), z = c(t => t.aerialway === 'zip_line' || /tirolina/i.test(t.name || '')); if (b) o.b = b; if (z) o.z = z; if (c(t => t.ladder || (t.rungs && t.rungs !== 'no'))) o.r = 1; if (c(t => t.overhang === 'yes')) o.o = 1;
      const shut = T.some(t => SHUT.test(t.name || '') || SHUT.test(t.description || '') || SHUT.test(t.note || '')) || (T.every(t => /^(no|private)$/.test(t.access || '')) && T.length > 0); if (shut) o.x = 1; const fee = all(t => t.fee).find(f => f !== 'no'); if (fee) o.f = fee === 'yes' ? 1 : String(fee).slice(0, 40); if (T.some(t => t.access === 'customers')) o.f = o.f || 1;
      const w = all(t => t.website || t.url || t['contact:website']).find(u => /^https?:\/\/[^\s"'<>]+$/.test(u)); if (w) o.w = w.slice(0, 200); const wk = all(t => t.wikipedia).find(u => /^[a-z]{2,3}:/.test(u)); if (wk) o.q = wk; const d = all(t => t.description).find(x => x.length > 25); if (d) o.d = d.slice(0, 300);
      const cut = l => l.filter(x => x.g.length > 1).map(x => { const p = x.g.map(q => [+q[0].toFixed(5), +q[1].toFixed(5)]); return p.filter((q, i) => !i || i === p.length - 1 || dist(q, p[i - 1]) > 4); }), geo = cut(ways); if (geo.length) o.g = geo; for (const k of ['i', 'v', 'e']) { const l = cut((g.aux || []).filter(x => x.aux === k)); if (l.length) o[k] = l; } return o;
    }).filter(o => o && !(o.n && !o.g && /cartel|plan de|panneau|^(via|vía) (ferrada|ferrata)$/i.test(o.n)));
  }
  return { query, read, tidy, key, gradeIn, dist, isName };
})();
if (typeof module !== 'undefined') module.exports = FerData;
