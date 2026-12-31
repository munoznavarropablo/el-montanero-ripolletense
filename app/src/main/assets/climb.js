'use strict';
// Escalada y boulder: datos de OpenStreetMap y OpenBeta, mas el cuaderno propio.
// Sector = { id, name, parent, lat, lon, boulder, rock, face, rule, count, note, src, climbs: [{ name, grade, len, bolts, pitches, kind, note, state }] }
const Climb = (() => {
  // Orden de dificultad para escalas francesa y Fontainebleau (5c < 6a < 6a+). Otras escalas: null.
  const rank = g => { const m = /^\s*([3-9])\s*([abc])?\s*(\+)?/i.exec(g || ''); return !m || /^\s*(V|5\.\d)/i.test(g) ? null : m[1] * 10 + (m[2] ? 'abc'.indexOf(m[2].toLowerCase()) * 3 : 0) + (m[3] ? 1 : 0); };
  const band = g => { const r = rank(g); return r == null ? '?' : r < 60 ? '5' : r < 70 ? '6' : r < 80 ? '7' : '8'; };
  const n = v => { const x = parseFloat(v); return isFinite(x) && x > 0 ? x : null; };
  function gradeOf(t) {
    for (const k of ['french', 'font', 'uiaa', 'yds_class', 'yds', 'v']) if (t['climbing:grade:' + k]) return t['climbing:grade:' + k];
    const k = Object.keys(t).find(k => /^climbing:grade:[a-z_]+$/.test(k)); return k ? t[k] : '';
  }
  // Linea sobre una foto de Wikimedia: «x,y|x,yB|x,yA», de 0 a 1; B es un seguro y A la reunion
  const topoPath = p => { const l = String(p || '').split('|').map(x => /^(\d?\.?\d+),(\d?\.?\d+)([A-Z]?)$/.exec(x.trim())).filter(Boolean).map(m => [+m[1], +m[2], m[3]]).filter(q => q[0] <= 1 && q[1] <= 1); return l.length > 1 ? l : null; };
  const at = e => e.lat != null ? [e.lat, e.lon] : e.center ? [e.center.lat, e.center.lon] : null;

  function fromOsm(els) {
    const by = new Map(els.map(e => [e.type + e.id, e])), T = e => e.tags || {};
    const isRoute = e => ['route', 'route_bottom'].includes(T(e).climbing);
    const skip = e => ['route_top', 'bolt', 'abseil_route', 'access'].includes(T(e).climbing) || T(e).indoor === 'yes' || T(e).leisure || T(e).building || T(e).shop || T(e).club || T(e).amenity === 'school' || T(e).climbing === 'gym';
    const inWay = new Set(); els.forEach(e => { if (e.type === 'way' && isRoute(e)) (e.nodes || []).forEach(i => inWay.add('node' + i)); });
    const sites = els.filter(e => !isRoute(e) && !skip(e) && at(e) && (T(e).climbing || T(e).sport === 'climbing')), key = e => e.type + e.id;
    const parent = new Map(), owner = new Map(), sk = new Set(sites.map(key));
    for (const s of sites) for (const m of s.members || []) { const k = m.type + m.ref; if (sk.has(k)) parent.set(k, s); else if (by.has(k) && isRoute(by.get(k))) owner.set(k, key(s)); }
    const crag = new Map(sites.map(e => {
      const t = T(e), [lat, lon] = at(e), p = parent.get(key(e));
      return [key(e), { id: 'osm-' + key(e), name: t.name || '', parent: p ? T(p).name || '' : '', lat, lon, boulder: t.climbing === 'boulder' || (!!t['climbing:boulder'] && t['climbing:boulder'] !== 'no' && !t['climbing:sport']),
        rock: t['climbing:rock'] || t.rock || '', face: t['climbing:orientation'] || '', rule: [t['climbing:restriction:time_description'], t['climbing:restriction'] === 'yes' ? 'Escalada restringida' : '', ['no', 'private'].includes(t.access) ? 'Acceso no permitido' : ''].filter(Boolean).join('. '),
        count: n(t['climbing:routes']) || n(t['climbing:sport']) || n(t['climbing:boulder']) || 0, note: t.description || '', src: 'osm', climbs: [], kids: (e.members || []).some(m => sk.has(m.type + m.ref)) }];
    }));
    const list = [...crag.values()];
    for (const e of els) {
      if (!isRoute(e) || inWay.has(key(e))) continue;
      const t = T(e), p = at(e); if (!p) continue;
      let c = crag.get(owner.get(key(e)));
      if (!c) { let d = 200; for (const x of list) { const k = Geo.dist(p, [x.lat, x.lon]); if (k < d) { d = k; c = x; } } }
      if (!c) { c = { id: 'osm-' + key(e), name: '', parent: '', lat: p[0], lon: p[1], boulder: t['climbing:boulder'] === 'yes', rock: '', face: '', rule: '', count: 0, note: '', src: 'osm', climbs: [] }; list.push(c); }
      c.climbs.push({ name: t.name || 'Sin nombre', grade: gradeOf(t), len: n(t['climbing:length']), bolts: n(t['climbing:bolts']), pitches: n(t['climbing:pitches']), kind: t['climbing:boulder'] === 'yes' ? 'Bloque' : t['climbing:trad'] === 'yes' ? 'Clásica' : t['climbing:sport'] === 'yes' ? 'Deportiva' : '', note: t.description || '', state: '', ...(topoPath(t['wikimedia_commons:path']) && /^File:/.test(t.wikimedia_commons || '') ? { foto: t.wikimedia_commons.slice(5), path: topoPath(t['wikimedia_commons:path']) } : {}) });
    }
    return list.filter(c => c.climbs.length || (!c.kids && (c.name || c.count))).map(({ kids, ...c }) => ({ ...c, name: c.name || (c.boulder ? 'Zona de bloque sin nombre' : 'Sector sin nombre') }));
  }
  const osmQuery = b => `[out:json][timeout:45];(nwr["climbing"](${b});nwr["sport"="climbing"](${b}););(._;node(r);way(r););out center 6000;`;

  const betaQuery = b => `{cragsWithin(filter:{bbox:[${b[1]},${b[0]},${b[3]},${b[2]}],zoom:12}){uuid area_name totalClimbs pathTokens metadata{lat lng isBoulder}}}`;
  const fromBeta = l => (l || []).filter(a => a && a.metadata?.lat != null && a.metadata.lng != null).map(a => ({ id: 'ob-' + a.uuid, uuid: a.uuid, name: a.area_name, parent: (a.pathTokens || []).slice(-2, -1)[0] || '', lat: a.metadata.lat, lon: a.metadata.lng, boulder: !!a.metadata.isBoulder, rock: '', face: '', rule: '', count: a.totalClimbs || 0, note: '', src: 'ob', climbs: [] }));
  const betaDetail = u => `{area(uuid:"${u}"){content{description} climbs{name length boltsCount grades{french font uiaa yds vscale} type{sport trad bouldering} metadata{leftRightIndex} content{description}}}}`;
  function betaClimbs(l) {
    return (l || []).filter(Boolean).sort((a, b) => (a.metadata?.leftRightIndex ?? 1e6) - (b.metadata?.leftRightIndex ?? 1e6)).map(c => {
      const g = c.grades || {}, t = c.type || {};
      return { name: c.name, grade: (t.bouldering ? g.font || g.vscale : g.french || g.uiaa || g.yds) || g.french || g.font || '', len: n(c.length), bolts: n(c.boltsCount), pitches: null, kind: t.bouldering ? 'Bloque' : t.trad ? 'Clásica' : t.sport ? 'Deportiva' : '', note: c.content?.description || '', state: '' };
    });
  }
  const flat = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
  // El mismo sector puede estar en las dos fuentes: se queda el que trae mas vias
  function merge(a, b) {
    const size = c => Math.max(c.climbs.length, c.count), out = a.slice();
    for (const c of b) { const i = out.findIndex(x => flat(x.name) === flat(c.name) && Geo.dist([x.lat, x.lon], [c.lat, c.lon]) < 800); if (i < 0) out.push(c); else if (size(c) > size(out[i])) out[i] = c; }
    return out;
  }
  // Lista pegada: "nombre; grado; metros; chapas", una por linea
  function parseList(s, boulder) {
    return s.split('\n').map(l => l.trim()).filter(Boolean).map(l => { const f = l.split(/\s*[;\t]\s*/); return { name: f[0].slice(0, 120), grade: (f[1] || '').slice(0, 12), len: n(f[2]), bolts: n(f[3]), pitches: null, kind: boulder ? 'Bloque' : '', note: '', state: '' }; });
  }
  return { rank, band, fromOsm, osmQuery, fromBeta, betaQuery, betaDetail, betaClimbs, merge, parseList };
})();
if (typeof module !== 'undefined') module.exports = Climb;
