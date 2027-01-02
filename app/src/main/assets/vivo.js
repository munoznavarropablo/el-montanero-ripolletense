'use strict';
// Mapa vivo: cimas, refugios, agua, lagos, cascadas, escalada y rutas oficiales salen solos al mover el mapa y se tocan, como en un mapa de calle.
// El mundo se parte en celdas (teselas de zoom 11, unos 14 km). Cada una se pide una vez, se guarda en el movil y sirve tambien sin cobertura.
const CZ = 11, CELL_LIFE = 45 * 864e5, CELL_MAX = 90;
const LIVE = { // orden: el que manda cuando dos se pisan
  X: ['Ferratas', '#b3241a', '<path d="M8 3v18M16 3v18M8 7h8M8 12h8M8 17h8"/>'], C: ['Cimas', '#6b6a37', '<path d="m3 19 7-12 4 6 2-3 5 9z"/>'], R: ['Refugios', '#8a4b14', '<path d="M4 12.5 12 5l8 7.5M6.5 11v8h11v-8M10.5 19v-5h3v5"/>'], E: ['Escalada', '#211d1a', '<path d="M6 20V9l5-5 7 4v12M11 20v-6"/>'],
  L: ['Lagos y cascadas', '#1c638f', '<path d="M3 9q3-3 6 0t6 0 6 0M3 15q3-3 6 0t6 0 6 0"/>'], O: ['Collados', '#8d7443', '<path d="M3 7q9 14 18 0"/>'], M: ['Miradores', '#37528c', '<path d="M3 12q9-11 18 0-9 11-18 0z"/><circle cx="12" cy="12" r="2.5"/>'],
  V: ['Cuevas', '#4a3a2e', '<path d="M4 19V13a8 8 0 0 1 16 0v6M9 19v-4a3 3 0 0 1 6 0v4"/>'], F: ['Fuentes', '#1c638f', '<path d="M12 4q6 7 6 10.5a6 6 0 0 1-12 0Q6 11 12 4z"/>'], H: ['Castillos y ermitas', '#7a2f4f', '<path d="M5 20V8h3v2h2.5V8h3v2H16V8h3v12zM10.5 20v-4h3v4"/>'],
};
const liveOn = k => !(settings.hide || []).includes(k);
const cells = new Map(); // clave -> { t, p: [lugares] | null, r: [rutas] | null, bad }
let cellBusy = false, cellTimer = 0, cellPause = 0, openPlace = null, cellLog = load('celdas.json', {}); if (!cellLog || typeof cellLog !== 'object' || Array.isArray(cellLog)) cellLog = {};
const cellBox = (x, y) => { const n = 2 ** CZ, la = v => Math.atan(Math.sinh(Math.PI * (1 - 2 * v / n))) * 180 / Math.PI; return [la(y + 1), x / n * 360 - 180, la(y), (x + 1) / n * 360 - 180].map(v => +v.toFixed(5)); };
const cellAt = (la, lo) => { const n = 2 ** CZ, r = Math.max(-85, Math.min(85, la)) * Math.PI / 180; return [Math.floor((lo + 180) / 360 * n), Math.floor((1 - Math.asinh(Math.tan(r)) / Math.PI) / 2 * n)]; };
const cellKeys = (b, max = 12) => { const [x0, y0] = cellAt(b[2], b[1]), [x1, y1] = cellAt(b[0], b[3]), o = []; if ((x1 - x0 + 1) * (y1 - y0 + 1) > max) return []; for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) o.push(`${x}_${y}`); return o; };
function kindOf(t) {
  if (t.natural === 'peak') return 'C'; if (/^(alpine|wilderness)_hut$/.test(t.tourism) || t.amenity === 'shelter') return 'R'; if (t.sport === 'climbing' || t.climbing) return 'E';
  if (t.waterway === 'waterfall' || t.natural === 'water') return 'L'; if (t.natural === 'saddle' || t.mountain_pass === 'yes') return 'O'; if (t.natural === 'cave_entrance') return 'V'; if (t.amenity === 'drinking_water' || t.natural === 'spring') return 'F'; if (t.tourism === 'viewpoint') return 'M'; if (t.historic) return 'H'; return '';
}
const WHAT = t => t.natural === 'peak' ? 'Cima' : t.tourism === 'alpine_hut' ? 'Refugio guardado' : t.tourism === 'wilderness_hut' ? 'Refugio libre' : t.amenity === 'shelter' ? 'Cobijo' : t.waterway === 'waterfall' ? 'Cascada' : t.natural === 'water' ? 'Lago o embalse' : t.natural === 'cave_entrance' ? 'Cueva' : t.amenity === 'drinking_water' ? 'Fuente' : t.natural === 'spring' ? 'Manantial' : t.tourism === 'viewpoint' ? 'Mirador' : t.sport === 'climbing' || t.climbing ? 'Zona de escalada' : t.historic ? ({ castle: 'Castillo', ruins: 'Ruinas', monastery: 'Monasterio', church: 'Iglesia', chapel: 'Ermita', archaeological_site: 'Yacimiento', tower: 'Torre', fort: 'Fuerte' }[t.historic] || 'Lugar histórico') : 'Collado';
function placeItems(els) {
  return els.map(e => {
    const t = e.tags || {}, lat = e.lat ?? e.center?.lat, lon = e.lon ?? e.center?.lon, k = kindOf(t); if (!k || lat == null || /^(private|no)$/.test(t.access || '')) return null;
    const p = { id: `${(e.type || 'node')[0]}${e.id}`, k, what: WHAT(t), name: String(t['name:es'] || t.name || '').slice(0, 90), lat: +lat.toFixed(5), lon: +lon.toFixed(5) }, ele = parseFloat(String(t.ele || '').replace(',', '.')); if (isFinite(ele) && ele > -500 && ele < 9000) p.ele = Math.round(ele);
    const w = /^([a-z]{2,3}):(.{1,120})$/.exec(t.wikipedia || ''); if (w) p.wiki = [w[1], w[2]]; if (t.drinking_water === 'no') p.nodrink = 1; if (t.opening_hours) p.hours = String(t.opening_hours).slice(0, 120); const tel = t.phone || t['contact:phone'], web = Sources.okUrl(t.website || t['contact:website']); if (tel) p.tel = String(tel).split(';')[0].slice(0, 30); if (web) p.web = web; if (t.description) p.note = String(t.description).slice(0, 400);
    return p;
  }).filter(Boolean);
}
const placeQuery = b => `[out:json][timeout:25];(node["natural"~"^(peak|saddle|cave_entrance)$"]["name"](${b});nwr["tourism"~"^(alpine_hut|wilderness_hut|viewpoint)$"](${b});nwr["amenity"="shelter"]["shelter_type"!~"public_transport|picnic"](${b});nwr["amenity"="drinking_water"](${b});node["natural"="spring"](${b});nwr["waterway"="waterfall"](${b});nwr["natural"="water"]["name"](${b});nwr["historic"~"^(castle|ruins|monastery|church|chapel|archaeological_site|tower|fort)$"]["name"](${b});nwr["sport"="climbing"]["name"](${b}););out center tags 1500;`;
function addHuts(p, huts) { // Refuges.info completa o anade; el paso delicado no es un sitio al que ir
  for (const h of huts) { if (h.k[1] === '!') continue; const same = p.find(q => !q.h && q.k === h.k[1] && Geo.dist([q.lat, q.lon], [h.lat, h.lon]) < (q.k === 'F' ? 30 : 100)), H = { id: h.id, beds: h.beds, state: h.state, open: h.open, yes: h.yes, no: h.no, link: h.link, ele: h.ele }; if (same) { same.h = H; same.name = same.name || h.name; if (same.ele == null && h.ele) same.ele = h.ele; } else p.push({ id: 'h' + h.id, k: h.k[1], what: h.k[0], name: h.name, lat: h.lat, lon: h.lon, ele: h.ele || undefined, h: H }); }
  return p;
}
function readCell(k) { // del disco, si esta
  if (cells.has(k)) return cells.get(k); if (!cellLog[k]) return null;
  const c = load(`celda_${k}.json`, null); if (!c || (!Array.isArray(c.p) && !Array.isArray(c.r))) { delete cellLog[k]; return null; }
  c.p = Array.isArray(c.p) ? c.p.filter(okPt) : null; c.r = Array.isArray(c.r) ? c.r.filter(r => r && r.key && Array.isArray(r.geo)) : null; cells.set(k, c); return c;
}
const stale = c => !c || !c.p || !c.r || Date.now() - c.t > CELL_LIFE;
async function loadCell(k) {
  const [x, y] = k.split('_').map(Number), b = cellBox(x, y), old = readCell(k), Ls = Sources.ignLayers(b).filter(l => !/EuroVelo/.test(l[0]));
  const [o, h, ...ig] = await Promise.allSettled([overpass(placeQuery(b.join())), get(Sources.huts(b)).then(Sources.hutItems), ...Ls.map(l => get(Sources.ignList(l, b, .00012, 5)).then(j => Sources.ignItems(l, j)))]);
  const c = { t: Date.now(), p: o.value ? addHuts(placeItems(o.value), h.value || []) : old && old.p, r: ig.every(i => i.status === 'fulfilled') ? ig.flatMap(i => i.value).filter(r => r.geo && r.geo.length) : old && old.r };
  if (!c.p && !c.r) throw Error('celda'); cells.set(k, c); if (!c.p || !c.r) { c.t = old ? old.t : 0; c.retry = Date.now() + 6e4; } // lo que falte se vuelve a pedir dentro de un rato
  const names = Object.keys(cellLog); if (!cellLog[k] && names.length >= CELL_MAX) names.sort((a, z) => cellLog[a] - cellLog[z]).slice(0, 15).forEach(n => { N.delete(`celda_${n}.json`); delete cellLog[n]; });
  if (N.write(`celda_${k}.json`, JSON.stringify(c))) { cellLog[k] = Date.now(); N.write('celdas.json', JSON.stringify(cellLog)); }
}
// Una celda cada vez y solo cuando el mapa se queda quieto: los servidores son de voluntarios
async function feed() {
  if (cellBusy || document.hidden || tab === 'lib' || map.getZoom() < 12 || Date.now() < cellPause) return;
  const c = map.getCenter(), mid = cellAt(c.lat, c.lng), k = cellKeys(box(), 9).filter(k => { const c = readCell(k); return stale(c) && !(c && c.retry > Date.now()); }).sort((a, b) => far(a) - far(b))[0]; if (!k) return;
  function far(q) { const [x, y] = q.split('_').map(Number); return Math.hypot(x - mid[0], y - mid[1]); }
  cellBusy = true; document.body.classList.add('feeding'); try { await loadCell(k); } catch { cellPause = Date.now() + 45000; } finally { cellBusy = false; document.body.classList.remove('feeding'); }
  paintLive(); clearTimeout(cellTimer); cellTimer = setTimeout(feed, 900);
}

// ---- Dibujo ----
const livePins = L.layerGroup().addTo(map), liveLines = L.layerGroup().addTo(map), liveMk = new Map(); let lineKey = '';
const rankOf = p => ({ X: 9000, C: 5000 + (p.ele || 0), R: p.what === 'Cobijo' ? 3500 : 7400, E: 5600, L: 5300, O: 4300 + (p.ele || 0) / 3, M: 4200, V: 4000, F: 3600, H: 4600 })[p.k] + (p.name ? 600 : -1500) + (p.wiki ? 500 : 0) + (p.bk ? Math.min(900, p.n * 40) - (p.n ? 0 : 900) : 0) + (climbed(p) ? 900 : 0);
const zoomLive = f => { const m = liveMk.get(placeF(f).id); if (m) { livePins.removeLayer(m); liveMk.delete(placeF(f).id); } paintLive(); }; // al cambiar algo suyo, se vuelve a pintar
const lonely = () => !plan && !(found && !openRoute) && !vanOn && !foundCrags; // en una lista de busqueda sobran los demas
function paintLive() {
  const z = map.getZoom(), B = map.getBounds(), b = box(), ks = z >= 11 ? cellKeys(b, 24) : [], cs = ks.map(readCell).filter(Boolean), want = new Map();
  const fs = z >= 9 && !poi && lonely() && liveOn('X') ? allF().filter(f => B.contains(f.a)).map(placeF) : [];
  const es = z >= 9 && !poi && lonely() && liveOn('E') ? wallsIn(B) : [];
  if ((cs.length || fs.length || es.length) && !poi && lonely()) {
    const l = cs.flatMap(c => c.p || []).filter(p => !(p.k === 'E' && (FerData.isName(p.name) || es.some(x => Math.abs(x.lat - p.lat) < .001 && Math.abs(x.lon - p.lon) < .0014)))).concat(fs, es).filter(p => liveOn(p.k) && (p.name || z >= 14) && (z >= 13 || 'XCREL'.includes(p.k)) && (z >= 14 || p.k !== 'F') && B.contains([p.lat, p.lon])).map(p => [rankOf(p), p]).sort((a, z) => z[0] - a[0]), used = [], near = z >= 13;
    for (const [, p] of l) { // el mas importante se queda el sitio
      const q = map.latLngToContainerPoint([p.lat, p.lon]), w = near && p.name ? 46 : 18, h = near && p.name ? 25 : 18; if (used.some(u => Math.abs(u.x - q.x) < (u.w + w) * .8 && Math.abs(u.y - q.y) < u.h + h - 8)) continue;
      used.push({ x: q.x, y: q.y, w, h }); want.set(p.id, p); if (want.size >= 70) break;
    }
  }
  for (const [id, m] of liveMk) if (!want.has(id)) { livePins.removeLayer(m); liveMk.delete(id); }
  for (const [id, p] of want) if (!liveMk.has(id)) {
    const m = L.marker([p.lat, p.lon], { title: p.name || p.what, zIndexOffset: -500, icon: L.divIcon({ className: 'lv', html: `<div class="lvi${climbed(p) || (p.k === 'X' && doneF(p.f)) ? ' top' : ''}${p.k === 'X' && shutF(p.f) ? ' shut' : ''}" style="background:${LIVE[p.k][1]}"><svg viewBox="0 0 24 24">${LIVE[p.k][2]}</svg></div>${p.name ? `<span class="lb">${esc(p.name)}${p.k === 'C' && p.ele ? `<small>${num(p.ele)} m</small>` : p.k === 'X' && kOf(p.f) ? `<small>${kName(kOf(p.f))}</small>` : ''}</span>` : ''}`, iconSize: [28, 28] }) }).on('click', () => plan ? planTap({ latlng: { lat: p.lat, lng: p.lon } }) : showPlace(p));
    livePins.addLayer(m); liveMk.set(id, m);
  }
  // rutas: solo si no hay otra dibujada, para que se vea cual es cual
  const rs = z >= 11 && z <= 19 && liveOn('T') && lonely() && !openRoute && !follow && !rec.state.meta ? nearRoutes(b, cs) : [], key = rs.map(r => r.key).join() + (rs.length ? z >= 13 : ''); if (key === lineKey) return; lineKey = key; liveLines.clearLayers();
  for (const r of rs) liveLines.addLayer(L.polyline(r.geo, { color: '#fcf3dc', weight: 6, opacity: .75, interactive: false })).addLayer(L.polyline(r.geo, { color: FCOL[r.act] || '#b3241a', weight: 3, opacity: .9, dashArray: r.act === 'Senderismo' ? '' : '7 5', interactive: false }));
}
const hitBox = (r, b) => { if (!r.bb) { let s = 90, w = 180, n = -90, e = -180; for (const l of r.geo) for (const q of l) { if (q[0] < s) s = q[0]; if (q[0] > n) n = q[0]; if (q[1] < w) w = q[1]; if (q[1] > e) e = q[1]; } Object.defineProperty(r, 'bb', { value: [s, w, n, e], enumerable: false }); } return r.bb[0] <= b[2] && r.bb[2] >= b[0] && r.bb[1] <= b[3] && r.bb[3] >= b[1]; };
function nearRoutes(b, cs) { const seen = new Map(); for (const c of cs) for (const r of c.r || []) if (!seen.has(r.key) && hitBox(r, b)) seen.set(r.key, r); return [...seen.values()].slice(0, 160); }
// Distancia en metros de un punto a un trazado aproximado
function offLine(geo, q) { let m = Infinity; const k = Math.cos(q[0] * Math.PI / 180); for (const l of geo) for (let i = 1; i < l.length; i++) { const ax = (l[i - 1][1] - q[1]) * k, ay = l[i - 1][0] - q[0], bx = (l[i][1] - q[1]) * k, by = l[i][0] - q[0], dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1))), d = Math.hypot(ax + dx * t, ay + dy * t); if (d < m) m = d; } return m * 111195; }
function liveTap(e) { // un toque en el mapa: la ruta que pase por debajo del dedo
  if (plan || tab !== 'map' || D.open || Date.now() - spotAt < 900) return; const q = [e.latlng.lat, e.latlng.lng], mpp = 156543.034 * Math.cos(q[0] * Math.PI / 180) / 2 ** map.getZoom();
  if (!openRoute && !found && !follow && !openCrag && !vanOn && !rec.state.meta && liveOn('T') && map.getZoom() >= 11) {
    const l = nearRoutes([q[0] - .01, q[1] - .01, q[0] + .01, q[1] + .01], cellKeys(box(), 24).map(readCell).filter(Boolean)).map(r => ({ r, d: offLine(r.geo, q) })).filter(x => x.d < 24 * mpp).sort((a, b) => a.d - b.d).map(x => x.r);
    if (l.length === 1) return openLive(l[0]);
    if (l.length) { closeSheet(); found = l.map(r => ({ ...r })); foundCat = foundQ = ''; foundSort = 'ref'; foundLate = null; foundMiss = []; foundTitle = 'Por aquí pasan'; return go('map'); }
  }
  if (openPlace) closeSheet();
}
function openLive(r) { closeSheet(); found = [{ ...r }]; foundCat = foundQ = ''; foundLate = null; foundMiss = []; foundTitle = 'Ruta'; found.solo = true; openFound(found[0]); }

// ---- Ficha de un sitio ----
function showPlace(p) {
  if (p.k === 'E' && !openRoute) return openWall(p);
  if (openRoute || openCrag || follow || tab !== 'map' || rec.state.meta) return placeCard(p, true);
  closeSheet(); openPlace = p; go('map'); setChase(false); shown.addLayer(L.marker([p.lat, p.lon], { interactive: false, zIndexOffset: -600, icon: L.divIcon({ className: '', html: '<div class="pls"></div>', iconSize: [54, 54] }) })); const q = map.latLngToContainerPoint([p.lat, p.lon]), s = map.getSize(); if (q.y > s.y - 40 || q.y < 60 || q.x < 30 || q.x > s.x - 70) map.panTo([p.lat, p.lon]);
}
const renderPlace = () => placeCard(openPlace, false);
function placeCard(p, dialog) {
  if (p.k === 'X') return ferrataCard(p, dialog);
  const me = pos && Geo.dist([pos.lat, pos.lon], [p.lat, p.lon]), h = p.h, done = climbed(p), rs = nearRoutes([p.lat - .02, p.lon - .03, p.lat + .02, p.lon + .03], cellKeys([p.lat - .02, p.lon - .03, p.lat + .02, p.lon + .03]).map(readCell).filter(Boolean)).map(r => ({ r, d: offLine(r.geo, [p.lat, p.lon]) })).filter(x => x.d < 500).sort((a, b) => a.d - b.d).slice(0, 5);
  const html = `<div class="head"><div class="plh"><i class="lvi" style="background:${LIVE[p.k][1]}"><svg viewBox="0 0 24 24">${LIVE[p.k][2]}</svg></i><div><h2>${esc(p.name || p.what)}</h2><span class="small mut">${esc([p.what, p.ele != null && `${num(p.ele)} m`, me > 30 && `a ${me < 1000 ? `${num(me)} m` : `${num(me / 1000, 1)} km`} de ti`].filter(Boolean).join(', '))}</span></div></div><button class="x" id="close" ${dialog ? 'data-x ' : ''}aria-label="Cerrar">${X}</button></div>
    ${h && h.state ? `<p class="rule bad"><b>${esc(HUTSTATE[h.state] || h.state)}</b></p>` : ''}<div id="pst" class="pst"></div><div id="pwk"></div>
    ${p.k === 'C' ? `<div class="row"><button class="b ${done ? '' : 'go'}" id="pcl">${done ? `Subida el ${day(done.d)}` : '¡La he subido!'}</button></div>` : ''}
    ${p.nodrink ? '<p><b>Agua no potable</b></p>' : p.k === 'F' ? '<p>Puede estar seca o sin control sanitario. No cuentes solo con ella.</p>' : ''}${p.note ? `<p style="overflow-wrap:anywhere">${esc(p.note)}</p>` : ''}
    ${h && h.beds && !/^D.trui/.test(h.state) ? `<p><b>${num(h.beds)} ${h.beds === 1 ? 'plaza' : 'plazas'} para dormir</b></p>` : ''}${h && h.open ? '<p>Le falta una pared: no resguarda del todo.</p>' : ''}${h && (h.yes || []).length ? `<p>Tiene ${esc(h.yes.join(', '))}.</p>` : ''}${h && (h.no || []).length ? `<p class="mut">No tiene: ${esc(h.no.join(', '))}.</p>` : ''}${p.hours ? `<p>Horario: ${esc(p.hours)}</p>` : ''}
    <div class="tiles">${tile('plgo', 'Cómo llegar', 'Con tu app de mapas')}${tile('plrt', 'Ruta hasta aquí', pos ? 'Desde donde estás' : 'Elige tú la salida')}${tile('plwe', 'El tiempo', 'Próximos días')}${tile('plph', 'Fotos', 'De los alrededores')}${tile('pl3d', 'Ver en 3D', 'Con sol y sombras')}${p.tel ? tile('pltel', 'Llamar', esc(p.tel)) : ''}${p.web || h && h.link ? tile('plweb', 'Web', 'Abrir su página') : ''}${tile('plsh', 'Compartir', 'Enviar este sitio')}</div>
    ${rs.length ? `<h2 class="sub">Rutas que pasan por aquí</h2>${rs.map(({ r }, i) => `<button class="item" data-r="${i}"><span class="ref">${esc(r.ref || '·')}</span><div><strong>${esc(r.name)}</strong><span class="small mut">${esc([r.kind, r.km && `${num(r.km, 1)} km`].filter(Boolean).join(', '))}</span></div></button>`).join('')}` : ''}
    ${dialog ? '' : '<div class="row"><button class="b" id="plall">Buscar más rutas por aquí</button></div>'}${h && h.id ? '<div id="hc"></div>' : ''}<p class="small mut">Datos © colaboradores de OpenStreetMap${h ? ' y Refuges.info (CC BY-SA 2.0)' : ''}.</p>`;
  if (dialog) dlg(html); else { sheet.hidden = false; sheet.scrollTop = 0; sheet.innerHTML = html; }
  const root = dialog ? D : sheet, on = bindIn(root), out = f => () => { if (dialog) D.close(); f(); }, mySeq = dseq, still = () => dialog ? D.open && dseq === mySeq : openPlace === p && tab === 'map' && !sheet.hidden;
  if (!dialog) on('close', closeSheet);
  on('plgo', () => { N.openUri(`geo:${p.lat},${p.lon}?q=${p.lat},${p.lon}(${encodeURIComponent(p.name || p.what)})`); }); on('plrt', out(() => leavePlan(() => routeTo([p.lat, p.lon])))); on('plwe', () => weather({ point: p.name || p.what, pts: [[p.lat, p.lon, p.ele ?? null, null, 0]] })); on('plph', () => photos(p.name || 'Fotos de los alrededores', [[p.lat, p.lon]], 1500));
  on('pl3d', out(() => view3dMap([p.lat, p.lon], 3000)));
  on('pltel', () => { N.openUri('tel:' + p.tel.replace(/[^\d+]/g, '')); }); on('plweb', () => { N.openUri(p.web || h.link); }); on('plall', () => { map.setView([p.lat, p.lon], Math.max(12, Math.min(13, map.getZoom())), { animate: false }); findTrails(); });
  on('plsh', () => N.shareText(`${[p.name || p.what, p.ele != null && `${num(p.ele)} m`].filter(Boolean).join(', ')}\n${p.lat}, ${p.lon}\nhttps://www.openstreetmap.org/?mlat=${p.lat}&mlon=${p.lon}#map=16/${p.lat}/${p.lon}`));
  on('pcl', () => { if (climbed(p)) return ask('¿Quitarla de tus cimas?', `«${p.name}» dejará de contar en tu colección.`, 'Quitar', () => { cimas = cimas.filter(c => !samePk(c, p)); save('cimas.json', cimas); repaintPeak(p); }); addPeaks([p], Date.now()); repaintPeak(p); party('¡Cima conquistada!', `${p.name}${p.ele ? `, ${num(p.ele)} m` : ''}`, medalRows(newMedals())); });
  function repaintPeak(q) { const m = liveMk.get(q.id); if (m) { livePins.removeLayer(m); liveMk.delete(q.id); } paintLive(); if (!dialog && openPlace === q) renderPlace(); }
  root.querySelectorAll('[data-r]').forEach(b => b.onclick = out(() => leavePlan(() => openLive(rs[b.dataset.r].r))));
  if (h && h.id) hutComments(h, root);
  // foto y resumen, cuando lleguen
  if (p.name) wikiOf(p).then(w => { const e = root.querySelector('#pwk'); if (!w || !e || !still()) return; e.innerHTML = `<p class="wk">${esc(w.text)} <button id="wkl">Wikipedia</button></p>`; e.querySelector('#wkl').onclick = () => { N.openUri(w.link); }; });
  photosAt([p.lat, p.lon], p.k === 'C' ? 500 : 250).then(l => { const e = root.querySelector('#pst'); if (!l.length || !e || !still()) return; e.innerHTML = l.slice(0, 8).map((f, i) => `<button data-f="${i}"><img src="${esc(f.img)}" alt="${esc(f.text)}"></button>`).join(''); e.querySelectorAll('img').forEach(i => { i.onerror = () => i.parentElement.remove(); }); e.querySelectorAll('[data-f]').forEach(b => b.onclick = () => photos(p.name || 'Fotos', [[p.lat, p.lon]], 1500)); });
}
const wikis = new Map();
async function wikiOf(p) {
  if (!p.wiki || !/^(es|ca|fr|en|eu|gl|it|de|pt|oc|an|ast)$/.test(p.wiki[0])) return null; const k = p.wiki.join(':'); if (wikis.has(k)) return wikis.get(k);
  try { const j = await get(`https://${p.wiki[0]}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(p.wiki[1].replace(/ /g, '_'))}`), w = j.extract ? { text: String(j.extract).slice(0, 420), link: `https://${p.wiki[0]}.wikipedia.org/wiki/${encodeURIComponent(p.wiki[1].replace(/ /g, '_'))}` } : null; wikis.set(k, w); return w; } catch { return null; }
}
function routeTo(q) { const from = pos && [pos.lat, pos.lon]; startPlan(); (async () => { if (from) await planTap({ latlng: { lat: from[0], lng: from[1] } }); await planTap({ latlng: { lat: q[0], lng: q[1] } }); if (plan && plan.pts.length) map.fitBounds(L.latLngBounds(plan.pts).pad(.3), { maxZoom: 15, animate: false }); })(); if (!from) toast('Toca el mapa para seguir la ruta desde aquí'); }
async function openWall(p) { // la ficha completa de escalada, con sus vias
  if (p.bk) return openBook(p.bk); { const r = nearBook(p); if (r && r[13].length) return openBook(r[0]); }
  toast('Cargando el sector…'); const d = .012, b = [p.lat - d, p.lon - d, p.lat + d, p.lon + d].map(v => +v.toFixed(5)), was = openPlace;
  const own = crags.find(c => Geo.dist([c.lat, c.lon], [p.lat, p.lon]) < 60); if (own) return showCrag(own);
  const l = await cragsIn(b, 12000).catch(() => null); if (!idleMap() || openRoute || openCrag || openPlace !== was || D.open) return;
  const c = l && l.map(c => ({ c, s: Geo.dist([c.lat, c.lon], [p.lat, p.lon]) - (Sources.flat(c.name) === Sources.flat(p.name) ? 1500 : 0) })).sort((a, z) => a.s - z.s)[0];
  if (c && c.s < 400) { closeSheet(); return showCrag(mine(c.c.id) || c.c); } if (!l) toast('No se han podido cargar las vías. Comprueba la conexión.'); closeSheet(); openPlace = { ...p }; go('map');
}

// ---- Mis cimas ----
let cimas = load('cimas.json', []); cimas = (Array.isArray(cimas) ? cimas : []).filter(c => okPt(c) && c.name);
const samePk = (c, p) => c.id === p.id || (/^wd-/.test(c.id) || /^wd-/.test(p.id)) && Geo.dist([c.lat, c.lon], [p.lat, p.lon]) < 150; // las de los retos llevan otro numero
function climbed(p) { return p.k === 'C' && cimas.find(c => samePk(c, p)); }
function addPeaks(l, d, route) { const n = l.filter(p => p.name && !cimas.some(c => samePk(c, p))).map(p => ({ id: p.id, name: p.name, ele: p.ele ?? null, lat: p.lat, lon: p.lon, d, route })); if (n.length) { cimas = cimas.concat(n); save('cimas.json', cimas); } return n; }
function peaksOf(r) { // cimas por las que pasa un recorrido, con lo que haya guardado en el movil
  const la = r.pts.map(p => p[0]), lo = r.pts.map(p => p[1]), mm = (v, f) => v.reduce((a, b) => f(a, b)), b = [mm(la, Math.min) - .001, mm(lo, Math.min) - .001, mm(la, Math.max) + .001, mm(lo, Math.max) + .001], g = lines(r.pts), seen = new Set();
  return cellKeys(b, 40).map(readCell).filter(Boolean).flatMap(c => c.p || []).filter(p => p.k === 'C' && p.name && !seen.has(p.id) && seen.add(p.id) && p.lat > b[0] && p.lat < b[2] && p.lon > b[1] && p.lon < b[3] && offLine(g, [p.lat, p.lon]) < 60).sort((a, z) => (z.ele || 0) - (a.ele || 0));
}
function myPeaks() {
  const l = cimas.slice().sort((a, b) => (b.ele || 0) - (a.ele || 0)), max = l[0];
  dlg(`<div class="head"><div><h2>Mis cimas</h2><span class="small mut">${l.length ? `${num(l.length)} ${l.length === 1 ? 'cima' : 'cimas'}${max.ele ? `. La más alta, ${esc(max.name)}` : ''}` : 'Todavía ninguna'}</span></div><button class="x" data-x aria-label="Cerrar">${X}</button></div>${l.map((c, i) => `<button class="item" data-i="${i}"><i class="lvi top" style="background:${LIVE.C[1]}"><svg viewBox="0 0 24 24">${LIVE.C[2]}</svg></i><div><strong>${esc(c.name)}</strong><span class="small mut">${day(c.d)}</span></div>${c.ele ? `<em>${num(c.ele)} m</em>` : ''}</button>`).join('') || '<p>Toca una cima en el mapa y pulsa «¡La he subido!». Las que pises mientras grabas se apuntan solas.</p>'}`);
  D.querySelectorAll('[data-i]').forEach(b => b.onclick = () => { const c = l[b.dataset.i]; D.close(); closeSheet(); setChase(false); go('map'); map.setView([c.lat, c.lon], 14, { animate: false }); openPlace = { ...c, k: 'C', what: 'Cima', ele: c.ele ?? undefined }; go('map'); });
}
let spotAt = 0;
function initLive() {
  const soon = () => { paintLive(); clearTimeout(cellTimer); cellTimer = setTimeout(feed, 700); };
  map.on('moveend', soon); map.on('click', liveTap); soon();
}
