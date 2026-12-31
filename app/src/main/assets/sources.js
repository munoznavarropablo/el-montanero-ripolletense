'use strict';
// Fuentes abiertas de rutas, sectores y refugios, ademas de OpenStreetMap y OpenBeta. Aqui solo se leen y traducen datos: nada de pantalla.
//  - IGN / CNIG (CC BY 4.0): senderos homologados de la FEDME, Caminos Naturales, Vias Verdes, Camino de Santiago, EuroVelo, centros BTT...
//  - Camptocamp (CC BY-SA 3.0): itinerarios de montana y sectores de escalada.
//  - Refuges.info (CC BY-SA 2.0): refugios, cabanas y fuentes de montana.
const Sources = (() => {
  const NCO = 'https://nco.ign.es/server/rest/services/', C2C = 'https://api.camptocamp.org/', RI = 'https://www.refuges.info/api/';
  const str = v => String(v ?? '').replace(/\s+/g, ' ').trim(), pos = v => { const x = parseFloat(v); return isFinite(x) && x > 0 ? x : null; };
  const okUrl = u => /^https?:\/\/[^\s"'<>]+$/.test(str(u)) ? str(u) : '';

  // ---- IGN. Cada capa lleva la zona que cubre [sur, oeste, norte, este]: solo se preguntan las que tocan ----
  const ES = [27.6, -18.3, 43.9, 4.7], IMBA = [28.4, -18, 43.7, .5];
  // (nco/CaminoSantiago no contesta a busquedas por zona; la europea lleva las mismas etapas y si)
  const LAYERS = [['nco/GR', 1, 'Senderismo', 'Sendero homologado', ES], ['nco/PR', 1, 'Senderismo', 'Sendero homologado', ES], ['nco/SL', 1, 'Senderismo', 'Sendero homologado', ES],
    ['nco/CaminosNaturales', 1, 'Senderismo', 'Camino Natural', ES], ['nco/VíasVerdes', 1, 'Paseo', 'Vía Verde', [36.4, -8.8, 43.7, 3.5]], ['ccsseu/CaminoSantiagoEuropa', 0, 'Senderismo', 'Camino de Santiago', [27.6, -15.8, 65, 35]],
    ['nco/EuroVelo', 0, 'Bici de carretera', 'EuroVelo', [35.9, -9.4, 43.4, 3.3]], ['nco/IMBA', 1, 'BTT', 'BTT muy fácil', [40.7, -3.7, 41.6, -1.8]], ['nco/IMBA', 3, 'BTT', 'BTT fácil', IMBA], ['nco/IMBA', 5, 'BTT', 'BTT moderada', IMBA], ['nco/IMBA', 7, 'BTT', 'BTT difícil', IMBA], ['nco/IMBA', 9, 'BTT', 'BTT muy difícil', IMBA],
    ['nco/CaminoDelCid', 1, 'Senderismo', 'Camino del Cid', [38, -3.8, 42.5, -.1]], ['nco/CaminoDelCid_BTT', 1, 'BTT', 'Camino del Cid', [38, -3.8, 42.5, -.1]], ['nco/CaminosGuadalupe', 1, 'Senderismo', 'Camino a Guadalupe', [37.3, -6.5, 40.5, -3.5]], ['nco/ViaDeLaPlata', 2, 'Gravel', 'Vía de la Plata', [37.2, -6.6, 43.6, -5.5]], ['nco/CaminoDeLaPasion_BTT', 1, 'BTT', 'Camino de la Pasión', [37.1, -5.9, 37.7, -3.8]]];
  const ignLayers = b => LAYERS.filter(l => b[0] <= l[4][2] && b[2] >= l[4][0] && b[1] <= l[4][3] && b[3] >= l[4][1]);
  const ignBase = l => `${NCO}${encodeURI(l[0])}/MapServer/${l[1]}/query?`;
  const ignList = (l, b, tol = .0006, dec = 4) => `${ignBase(l)}where=1%3D1&geometry=${[b[1], b[0], b[3], b[2]].join()}&geometryType=esriGeometryEnvelope&inSR=4326&spatialRel=esriSpatialRelIntersects&outFields=*&returnGeometry=true&outSR=4326&maxAllowableOffset=${tol}&geometryPrecision=${dec}&f=json`; // trazado aproximado, solo para dibujarlo
  // «PR-C 059. Sendero de Vallfogona» -> ref «PR-C 59», nombre «Sendero de Vallfogona»
  function ignName(s) {
    const m = /^((?:GR|PR|SL)[-\s]?[A-Z]{0,3}\s*[\d.]*\d(?:\s?[A-Z]\b)?)\s*[.:]\s*(.+)$/i.exec(s); if (!m) return { ref: '', name: s };
    return { ref: m[1].replace(/\s+/g, ' ').replace(/(^|[^\d.])0+(?=\d)/g, '$1'), name: m[2].replace(/^Etapa 0*(\d+)/i, 'Etapa $1') };
  }
  function ignItems(l, j) {
    if (!Array.isArray(j.features)) throw Error('ign');
    return j.features.map(f => {
      const a = f.attributes || {}, K = Object.keys(a), g = re => { const k = K.find(k => re.test(k) && str(a[k])); return k ? a[k] : ''; };
      const id = g(/^(?:.*\.(?:CNT|CST)\.)?objectid$/), raw = str(g(/^(?:.*\.(?:CNT|CST)\.)?nombre$/) || g(/^n_etapa$/)); if (!+id || !raw) return null;
      const { ref, name } = ignName(raw), way = str(g(/\.(?:cnt|cst)_camino\.nombre$/) || g(/^(?:nombre_camino|grupo_nombre)$/)), ev = l[0] === 'nco/EuroVelo';
      return { key: `ign-${flat(l[0])}${l[1]}-${id}`, src: 'ign', l, id: +id, act: l[2], kind: l[3], ref: ref || (ev ? 'EV ' + str(g(/^id_ev$/)) : ''), name: way && !name.includes(way) ? `${way}. ${name}` : name, geo: f.geometry && Array.isArray(f.geometry.paths) ? f.geometry.paths.map(p => p.filter(fine).map(q => [q[1], q[0]])).filter(p => p.length > 1) : null,
        km: ev ? (pos(a.long_etapa) || 0) / 1000 || null : pos(g(/^(?:.*\.(?:CNT|CST)\.)?longitud$/)), link: okUrl(g(/^(?:.*\.(?:CNT|CST)\.)?url_info$/)) || okUrl(g(/url_info/)) };
    }).filter(Boolean);
  }
  const ignGeom = it => `${ignBase(it.l)}objectIds=${it.id}&outFields=*&returnGeometry=true&outSR=4326&geometryPrecision=6&f=geojson`;
  const lines = g => !g ? [] : g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : [];
  const fine = q => Array.isArray(q) && isFinite(q[0]) && isFinite(q[1]) && Math.abs(q[1]) <= 90;
  function ignPts(j) { const w = (j.features || []).flatMap(f => lines(f.geometry)).map(l => l.filter(fine).map(q => [q[1], q[0]])); return Geo.joinWays(w); }

  // ---- Camptocamp: coordenadas en Mercator ----
  const R = 6378137, toM = (lat, lon) => [Math.round(lon * Math.PI / 180 * R), Math.round(Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)) * R)];
  const toLL = q => [+(Math.atan(Math.exp(q[1] / R)) * 360 / Math.PI - 90).toFixed(6), +(q[0] / R * 180 / Math.PI).toFixed(6)];
  const c2cBox = b => [...toM(b[0], b[1]), ...toM(b[2], b[3])].join();
  const ACT = { hiking: 'Senderismo', snowshoeing: 'Raquetas', skitouring: 'Esquí de montaña', mountain_climbing: 'Alpinismo', snow_ice_mixed: 'Alpinismo', ice_climbing: 'Alpinismo', via_ferrata: 'Vía ferrata', mountain_biking: 'BTT' };
  const KIND = { hiking: 'Excursión', snowshoeing: 'Raquetas', skitouring: 'Esquí de montaña', mountain_climbing: 'Arista o cresta', snow_ice_mixed: 'Nieve, hielo y mixto', ice_climbing: 'Cascada de hielo', via_ferrata: 'Vía ferrata', mountain_biking: 'BTT' };
  const c2cRoutes = (b, off = 0) => `${C2C}routes?bbox=${c2cBox(b)}&act=${Object.keys(ACT).join()}&limit=100&offset=${off}&pl=es`;
  const c2cClimbs = (b, off = 0) => `${C2C}routes?bbox=${c2cBox(b)}&act=rock_climbing&limit=100&offset=${off}&pl=es`;
  const c2cWalls = (b, off = 0) => `${C2C}waypoints?bbox=${c2cBox(b)}&wtyp=climbing_outdoor&limit=100&offset=${off}&pl=es`;
  const c2cDoc = (t, id) => `${C2C}${t}/${+id}`, c2cPage = (t, id) => `https://www.camptocamp.org/${t}/${+id}`;
  const loc = l => { l = (l || []).filter(x => x && x.title); return ['es', 'ca', 'en', 'fr'].map(k => l.find(x => x.lang === k)).find(Boolean) || l[0] || {}; };
  const geo = g => { try { const j = typeof g === 'string' ? JSON.parse(g) : g; return j && typeof j === 'object' ? j : null; } catch { return null; } };
  const point = d => { const g = geo(d.geometry && d.geometry.geom); return g && g.type === 'Point' && isFinite(g.coordinates[0]) && isFinite(g.coordinates[1]) ? toLL(g.coordinates) : null; };
  function c2cItems(j) {
    if (!Array.isArray(j.documents)) throw Error('c2c');
    return j.documents.map(d => {
      const l = loc(d.locales), a = (d.activities || []).find(x => ACT[x]), p = point(d); if (!a || !p || !l.title) return null;
      return { key: 'c2c-' + d.document_id, src: 'c2c', id: d.document_id, act: ACT[a], kind: KIND[a], ref: str(d.via_ferrata_rating || d.ice_rating || (a === 'skitouring' ? d.ski_rating : '') || (a === 'hiking' || a === 'snowshoeing' ? d.hiking_rating || d.snowshoe_rating : '') || d.global_rating || d.mtb_down_rating || ''),
        name: str([l.title_prefix, l.title].filter(Boolean).join(': ')), up: pos(d.height_diff_up), km: null, line: !!(d.geometry && d.geometry.has_geom_detail), lat: p[0], lon: p[1], link: c2cPage('routes', d.document_id) };
    }).filter(Boolean);
  }
  // Los textos llevan marcas propias de la web
  const text = s => String(s ?? '').replace(/\r/g, '').replace(/\[\[[a-z]+\/[^\]|]*\|([^\]]*)\]\]/g, '$1').replace(/\[\[[^\]]*\]\]/g, '').replace(/\[img[^\]]*\][\s\S]*?\[\/img\]/g, '').replace(/\[toc[^\]]*\]/g, '').replace(/!?\[([^\]]*)\]\((?:[^)]*)\)/g, '$1').replace(/\[\/?[a-z]+(?:=[^\]]*)?\]/gi, '')
    .replace(/<[^>]*>/g, '').replace(/^#+\s*(.*?)\s*#*\s*(?:\{[^}]*\})?$/gm, '$1').replace(/\*\*|__/g, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  const CC = (t, id) => `© autores de Camptocamp, CC BY-SA 3.0: ${c2cPage(t, id)}`;
  function c2cRoute(d) {
    const l = loc(d.locales), g = geo(d.geometry && d.geometry.geom_detail), L = lines(g).map(x => x.filter(q => Array.isArray(q) && isFinite(q[0]) && isFinite(q[1]))).filter(x => x.length > 1);
    let pts = L.flatMap((x, i) => x.map(q => [...toLL(q), isFinite(q[2]) && q[2] != null ? +(+q[2]).toFixed(1) : null, null, i]));
    // La altitud que no saben viene como -1 o vacia. Si faltan pocas se copia la de al lado; si faltan muchas, mejor ninguna
    const bad = p => p[2] == null || p[2] <= 0, miss = pts.filter(bad).length;
    if (miss > pts.length * .1 || pts.every(p => p[2] === pts[0][2])) pts = pts.map(p => [p[0], p[1], null, null, p[4]]);
    else if (miss) { let e = pts.find(p => !bad(p))[2]; for (const p of pts) if (bad(p)) p[2] = e; else e = p[2]; }
    const grade = [d.hiking_rating && `Senderismo ${d.hiking_rating}`, d.snowshoe_rating && `Raquetas ${d.snowshoe_rating}`, d.ski_rating && `Esquí ${d.ski_rating}`, d.ski_exposition && `Exposición ${d.ski_exposition}`, d.via_ferrata_rating && `Ferrata ${d.via_ferrata_rating}`, d.global_rating && `Global ${d.global_rating}`, d.ice_rating && `Hielo ${d.ice_rating}`, d.rock_free_rating && `Roca ${d.rock_free_rating}`, d.engagement_rating && `Compromiso ${d.engagement_rating}`].filter(Boolean).join(', ');
    const lang = { fr: 'francés', en: 'inglés', it: 'italiano', de: 'alemán', eu: 'euskera' }[l.lang];
    const facts = [grade && 'Dificultad: ' + grade, pos(d.height_diff_up) && `Desnivel: +${d.height_diff_up} m`, pos(d.elevation_max) && `Punto más alto: ${d.elevation_max} m`].filter(Boolean).join('. ');
    const has = text(l.summary) || text(l.description) || text(l.remarks);
    return { pts, desc: [facts && facts + '.', has && lang && `El texto original está en ${lang}.`, text(l.summary), text(l.description), text(l.remarks), text(l.gear) && 'Material: ' + text(l.gear)].filter(Boolean).join('\n\n').slice(0, 6000), credit: CC('routes', d.document_id) };
  }

  // ---- Escalada en Camptocamp ----
  const ROCKS = { basalte: 'basalt', calcaire: 'limestone', conglomerat: 'conglomerate', pouding: 'conglomerate', gneiss: 'gneiss', gres: 'sandstone', granit: 'granite', quartzite: 'quartzite', schiste: 'schist' };
  const BOLT = { P1: 'bien equipada', 'P1+': 'bien equipada', P2: 'equipada con espacio entre seguros', 'P2+': 'equipada con espacio entre seguros', P3: 'poco equipada', 'P3+': 'poco equipada', P4: 'sin equipar', 'P4+': 'sin equipar' };
  const flat = s => str(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const via = d => ({ name: loc(d.locales).title || 'Sin nombre', grade: str(d.rock_free_rating || d.global_rating || ''), len: null, bolts: null, pitches: null, kind: '', state: '', // el desnivel de la pared no es la longitud de un largo: no sirve para calcular la cuerda
    note: [d.climbing_outdoor_type === 'multi' && 'Vía de varios largos', pos(d.height_diff_difficulties) && `${d.height_diff_difficulties} m de dificultades`, d.global_rating && `Global ${d.global_rating}`, d.rock_required_rating && `Obligado ${d.rock_required_rating}`, d.equipment_rating && `Seguros ${d.equipment_rating}${BOLT[d.equipment_rating] ? ` (${BOLT[d.equipment_rating]})` : ''}`].filter(Boolean).join('. ') + `.\n${CC('routes', d.document_id)}` });
  const wall = (id, name, p, c2c) => ({ id, c2c, name, parent: '', lat: p[0], lon: p[1], boulder: false, rock: '', face: '', rule: '', count: 0, note: '', src: 'c2c', climbs: [] });
  function c2cCrags(walls, routes) {
    const out = (walls || []).map(d => { const p = point(d), n = str(loc(d.locales).title); return p && n ? wall('c2c-w' + d.document_id, n, p, d.document_id) : null; }).filter(Boolean);
    for (const d of routes || []) {
      const p = point(d), l = loc(d.locales), at = str(l.title_prefix) || str(l.title); if (!p || !at) continue;
      let c = out.find(x => flat(x.name) === flat(at) && Geo.dist([x.lat, x.lon], p) < 1500) || out.find(x => Geo.dist([x.lat, x.lon], p) < 60);
      if (!c) out.push(c = wall('c2c-r' + d.document_id, at, p, null));
      c.climbs.push(via(d));
    }
    return out;
  }
  // Camptocamp completa lo que ya hay: nunca quita vias de las otras fuentes
  function addCrags(list, extra) {
    const out = list.slice();
    for (const c of extra) {
      const x = out.find(x => flat(x.name) === flat(c.name) && Geo.dist([x.lat, x.lon], [c.lat, c.lon]) < 1500) || (c.c2c ? out.find(x => /sin nombre$/.test(x.name) && Geo.dist([x.lat, x.lon], [c.lat, c.lon]) < 150) : null);
      if (!x) { out.push(c); continue; }
      if (/sin nombre$/.test(x.name)) x.name = c.name;
      x.c2c = x.c2c || c.c2c; const n = c.climbs.filter(v => !x.climbs.some(w => flat(w.name) === flat(v.name)));
      if (x.uuid && !x.climbs.length && x.count) x.later = n; else x.climbs.push(...n); // OpenBeta aun tiene que dar sus vias
    }
    return out;
  }
  function wallInfo(c, d) {
    const l = loc(d.locales), rock = (d.rock_types || []).map(r => ROCKS[r]).find(Boolean), face = (d.orientations || []).filter(f => /^[NS]?[EW]?$/.test(f) && f).join(';'), T = d.climbing_outdoor_types || [];
    if (!c.rock && rock) c.rock = rock; if (!c.face && face) c.face = face;
    if (c.src === 'c2c' && T.length && T.every(t => t === 'bloc')) c.boulder = true;
    if (!c.count && !c.climbs.length) c.count = pos(d.routes_quantity) || 0;
    const facts = [d.climbing_rating_min && d.climbing_rating_max && `Grados de ${d.climbing_rating_min} a ${d.climbing_rating_max}`, pos(d.height_max) && `Paredes de hasta ${d.height_max} m`].filter(Boolean).join('. ');
    const n = [facts && facts + '.', text(l.summary), text(l.description), text(l.access) && 'Acceso: ' + text(l.access), text(l.access_period) && 'Restricciones: ' + text(l.access_period), CC('waypoints', d.document_id)].filter(Boolean).join('\n\n');
    if (!(c.note || '').includes('camptocamp.org/waypoints/')) c.note = [c.note, n.slice(0, 4500)].filter(Boolean).join('\n\n');
    return ((d.associations || {}).all_routes || {}).documents || [];
  }
  const addVias = (c, docs) => { for (const d of docs) if ((d.activities || []).includes('rock_climbing')) { const v = via(d); if (!c.climbs.some(w => flat(w.name) === flat(v.name))) c.climbs.push(v); } };

  // ---- Refuges.info ----
  const HUT = { 7: ['Cabaña libre', 'R'], 9: ['Albergue', 'R'], 10: ['Refugio guardado', 'R'], 23: ['Fuente', 'F'], 29: ['Abrigo natural', 'R'], 3: ['Paso delicado', '!'] };
  const huts = b => `${RI}bbox?bbox=${[b[1], b[0], b[3], b[2]].join()}&nb_points=all&format=geojson`;
  function hutItems(j) {
    if (!Array.isArray(j.features)) throw Error('refuges');
    return j.features.map(f => {
      const p = f.properties || {}, q = f.geometry && f.geometry.coordinates, k = HUT[p.type && p.type.id]; if (!k || !fine(q)) return null;
      const i = p.info_comp || {}, yes = x => { const v = i[x] && str(i[x].valeur); return v === 'Oui' ? true : v === 'Non' ? false : null; };
      const has = [['eau', 'agua a menos de 100 m'], ['poele', 'estufa'], ['cheminee', 'chimenea'], ['couvertures', 'mantas']], st = str(p.etat && p.etat.valeur);
      return { id: Number.isInteger(+p.id) ? +p.id : 0, lat: +q[1], lon: +q[0], k, name: str(p.nom), ele: pos(p.coord && p.coord.alt), beds: pos(p.places && p.places.valeur), state: st, open: yes('manque_un_mur') === true,
        yes: has.filter(h => yes(h[0]) === true).map(h => h[1]), no: has.filter(h => yes(h[0]) === false).map(h => h[1]), link: /^https:\/\/www\.refuges\.info\//.test(p.lien || '') ? okUrl(p.lien) : 'https://www.refuges.info/' };
    }).filter(Boolean);
  }

  // Espera a todas, pero no se queda colgada de la mas lenta: lo que llegue tarde va a `late`
  const gather = (T, ms, late) => new Promise(done => {
    const st = T.map(() => null); let left = T.length, over = false, open = true;
    const end = () => { if (open) { open = false; clearTimeout(t); done(st.slice()); } }, t = setTimeout(() => { over = true; if (st.some(x => x && x.ok)) end(); }, ms);
    T.forEach((p, i) => p.then(v => ({ ok: true, v }), () => ({ ok: false, v: [] })).then(r => { st[i] = r; left--; if (!open) { if (late) late(i, r); } else if (!left || (over && r.ok)) end(); }));
  });
  return { ignLayers, ignList, ignName, ignItems, ignGeom, ignPts, c2cRoutes, c2cClimbs, c2cWalls, c2cItems, c2cDoc, c2cPage, c2cRoute, c2cCrags, addCrags, wallInfo, addVias, huts, hutItems, gather, text, toLL, toM, okUrl, flat };
})();
if (typeof module !== 'undefined') module.exports = Sources;
