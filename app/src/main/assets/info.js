'use strict';
// Mas informacion en el mapa y en las rutas: relieve, pendientes, flechas y kilometros, punto pulsado, fotos y opiniones de fuentes abiertas

// ---- Pendientes: se calculan aqui mismo con el modelo de alturas abierto (Terrain Tiles) ----
const STEEP = [[45, [120, 40, 140]], [40, [179, 36, 26]], [35, [224, 100, 30]], [30, [240, 196, 40]]];
const demUrl = (z, x, y) => `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`;
function steepPixels(d, z, y) { // d: tesela de alturas en RGBA. Devuelve la capa de color, transparente por debajo de 30 grados
  const o = new Uint8ClampedArray(256 * 256 * 4), h = new Float32Array(65536), n = 2 ** z; for (let i = 0; i < 65536; i++) h[i] = d[i * 4] * 256 + d[i * 4 + 1] + d[i * 4 + 2] / 256 - 32768;
  const cell = 156543.034 * Math.cos(Math.atan(Math.sinh(Math.PI * (1 - 2 * (y + .5) / n)))) / n, w = Math.max(1, Math.round(12 / cell)); // ventana de unos 25 m, que es lo que da el modelo
  for (let r = 0; r < 256; r++) for (let c = 0; c < 256; c++) {
    const a = Math.max(0, c - w), b = Math.min(255, c + w), u = Math.max(0, r - w), v = Math.min(255, r + w), g = Math.atan(Math.hypot((h[r * 256 + b] - h[r * 256 + a]) / ((b - a) * cell), (h[v * 256 + c] - h[u * 256 + c]) / ((v - u) * cell))) * 57.29578, k = STEEP.find(s => g >= s[0]); if (!k) continue;
    const i = (r * 256 + c) * 4; o[i] = k[1][0]; o[i + 1] = k[1][1]; o[i + 2] = k[1][2]; o[i + 3] = 125;
  }
  return o;
}
let reliefLayer = null, steepLayer = null;
function overlays() {
  drawFoot(); if (reliefLayer) reliefLayer.remove(); if (steepLayer) steepLayer.remove(); reliefLayer = steepLayer = null; $('#slg').hidden = !settings.steep;
  if (settings.relief) reliefLayer = L.tileLayer('https://servicios.idee.es/wmts/mdt?service=WMTS&request=GetTile&version=1.0.0&layer=Relieve&style=default&format=image/jpeg&tilematrixset=GoogleMapsCompatible&tilematrix={z}&tilerow={y}&tilecol={x}', { minZoom: 6, maxZoom: 19, maxNativeZoom: 16, className: 'relief', zIndex: 20, attribution: settings.layer === 'osm' || settings.layer === 'sendas' ? 'Relieve © IGN' : '' }).addTo(map);
  if (settings.steep) {
    const G = L.GridLayer.extend({ createTile(p, done) {
      const c = document.createElement('canvas'), i = new Image(); c.width = c.height = 256; i.crossOrigin = 'anonymous';
      i.onload = () => { try { const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(i, 0, 0); g.putImageData(new ImageData(steepPixels(g.getImageData(0, 0, 256, 256).data, p.z, p.y), 256, 256), 0, 0); done(null, c); } catch (e) { done(e, c); } };
      i.onerror = () => done(Error('alturas'), c); i.src = demUrl(p.z, p.x, p.y); return c;
    } });
    steepLayer = new G({ minZoom: 11, maxZoom: 19, maxNativeZoom: 14, minNativeZoom: 11, zIndex: 30, updateWhenZooming: false, attribution: 'Alturas: Terrain Tiles (EU-DEM, SRTM)' }).addTo(map);
  }
}
const steepInfo = () => dlg(`<h2>Pendientes</h2><p>Las laderas de 30° o más, donde se producen la mayoría de los aludes cuando hay nieve.</p>${STEEP.slice().reverse().map(([a, c], i) => `<div class="ck"><i style="background:rgb(${c});border-radius:7px"></i><div><b>${i === 3 ? 'Más de 45°' : `De ${a}° a ${a + 5}°`}</b></div></div>`).join('')}<p class="rule">Es orientativo. El modelo tiene unos 25 m de detalle: no ve cortados pequeños y suaviza las laderas. No dice si hay peligro hoy. Consulta el boletín de aludes antes de salir.</p><div class="row"><button class="b" id="soff">Quitar del mapa</button><button class="b go" data-x>Cerrar</button></div>`);

// ---- Flechas y kilometros sobre la ruta ----
let deco = null;
function decorate(r) {
  const cum = Geo.cumulative(r.pts), g = L.layerGroup(); deco = { r, cum, g }; shown.addLayer(g);
  if (settings.slopeLine && r.stats && r.stats.max != null) { const el = Geo.smooth(r.pts); for (const q of slopes(r.pts, cum, el)) { const l = lines(r.pts.slice(q.a, q.b + 1)); shown.addLayer(L.polyline(l, { color: slopeColor(q.g), weight: 5, interactive: false })); } }
  paintDeco();
}
function paintDeco() {
  if (!deco || !shown.hasLayer(deco.g)) return; const { r, cum, g } = deco, P = r.pts, tot = cum[cum.length - 1]; g.clearLayers(); if (!(tot > 0)) return;
  const mpp = 156543.034 * Math.cos(map.getCenter().lat * Math.PI / 180) / 2 ** map.getZoom(), B = map.getBounds().pad(.15);
  const at = d => { let a = 0, b = cum.length - 1; while (a < b - 1) { const m = (a + b) >> 1; if (cum[m] <= d) a = m; else b = m; } const k = (d - cum[a]) / (cum[b] - cum[a] || 1); return [P[a][0] + (P[b][0] - P[a][0]) * k, P[a][1] + (P[b][1] - P[a][1]) * k]; };
  const step = [1, 2, 5, 10, 20, 50, 100].find(k => k * 1000 / mpp > 75) || 200, gap = Math.max(110 * mpp, 20), cos = Math.cos(P[0][0] * Math.PI / 180); let n = 0;
  for (let d = gap / 2; d < tot && n < 150; d += gap) { const p = at(d), km1 = d / 1000 % step; if (!B.contains(p) || Math.min(km1, step - km1) * 1000 < 20 * mpp) continue; const a = at(Math.max(0, d - 8 * mpp)), b = at(Math.min(tot, d + 8 * mpp)), dx = (b[1] - a[1]) * cos, dy = b[0] - a[0]; if (!dx && !dy) continue; n++;
    g.addLayer(L.marker(p, { interactive: false, keyboard: false, icon: L.divIcon({ className: 'arw', html: `<svg viewBox="0 0 12 12" style="transform:rotate(${(Math.atan2(dx, dy) * 57.29578).toFixed(0)}deg)"><path d="M2.5 8 6 3.5 9.5 8"/></svg>`, iconSize: [15, 15] }) })); }
  n = 0;
  for (let k = step; k * 1000 < tot && n < 80; k += step) { const p = at(k * 1000); if (!B.contains(p)) continue; n++; g.addLayer(L.marker(p, { interactive: false, keyboard: false, icon: L.divIcon({ className: 'kmk', html: `<b>${k}</b>`, iconSize: [22, 18] }) })); }
}
// Circular, ida y vuelta o solo ida; esfuerzo a ojo y la rampa mas dura
function traits(r) {
  const P = r.pts, s = r.stats, cum = Geo.cumulative(P), tot = cum[cum.length - 1], o = [];
  if (P.length > 9 && tot > 300) {
    if (Geo.dist(P[0], P[P.length - 1]) > Math.max(200, tot * .04)) o.push('Solo ida');
    else { const m = cum.findIndex(c => c >= tot / 2), A = P.slice(0, m + 1), ca = cum.slice(0, m + 1); let hit = 0; for (let k = 1; k <= 20; k++) if (Geo.locate(A, ca, P[Math.min(P.length - 1, m + Math.floor((P.length - 1 - m) * k / 21))]).d < 40) hit++; o.push(hit >= 14 ? 'Ida y vuelta' : 'Circular'); }
  }
  const foot = !/BTT|Bici|Gravel|Kayak/.test(r.act); if (foot && s.max != null) { const e = s.dist / 1000 + s.up / 100; o.push('Esfuerzo ' + (e < 9 ? 'bajo' : e < 18 ? 'medio' : e < 28 ? 'alto' : 'muy alto')); }
  if (s.max != null) { const g = Math.max(0, ...slopes(P, cum, Geo.smooth(P)).map(q => Math.abs(q.g))); if (g >= 5 && g < 150) o.push(`Rampa máxima ${num(g)} %`); }
  return o.join('. ');
}

// ---- Mantener pulsado el mapa ----
const DIRS = ['norte', 'noreste', 'este', 'sureste', 'sur', 'suroeste', 'oeste', 'noroeste'];
const heading = (a, b) => DIRS[Math.round((Math.atan2((b[1] - a[1]) * Math.cos(a[0] * Math.PI / 180), b[0] - a[0]) * 57.29578 + 360) / 45) % 8];
async function spot(lat, lon) {
  if (plan || D.open || topoOpen) return; spotAt = Date.now(); const q = [+lat.toFixed(5), +lon.toFixed(5)], me = pos && Geo.dist([pos.lat, pos.lon], q);
  dlg(`<div class="head"><div><h2 id="sn">Este punto</h2><span class="small mut" id="sp">Buscando qué hay aquí…</span></div><button class="x" data-x aria-label="Cerrar">${X}</button></div><p class="coord" style="font-size:25px">${q[0].toFixed(5)}, ${q[1].toFixed(5)}</p>${me > 30 ? `<p>A ${me < 1000 ? `${num(me)} m` : `${num(me / 1000, 1)} km`} de ti en línea recta, hacia el ${heading([pos.lat, pos.lon], q)}.</p>` : ''}
    <div class="tiles">${tile('ptgo', 'Cómo llegar', 'Con tu app de mapas')}${tile('ptrt', 'Ruta hasta aquí', pos ? 'Desde donde estás' : 'Elige tú la salida')}${tile('ptpa', 'Rutas por aquí', 'Las que pasan por este punto')}${tile('ptph', 'Fotos', 'De los alrededores')}${tile('ptsh', 'Compartir', 'Enviar este punto')}</div>`);
  const on = bindIn(D), seq = dseq; on('ptgo', () => { D.close(); N.openUri(`geo:${q[0]},${q[1]}?q=${q[0]},${q[1]}`); }); on('ptph', () => photos('Fotos de los alrededores', [q], 2500));
  on('ptsh', () => N.shareText(`${q[0].toFixed(5)}, ${q[1].toFixed(5)}\nhttps://www.openstreetmap.org/?mlat=${q[0].toFixed(5)}&mlon=${q[1].toFixed(5)}#map=16/${q[0].toFixed(5)}/${q[1].toFixed(5)}`));
  on('ptpa', () => { D.close(); passing(q); }); on('ptrt', () => { D.close(); leavePlan(() => routeTo(q)); });
  const [e, n] = await Promise.allSettled([get(`https://api.open-meteo.com/v1/elevation?latitude=${q[0]}&longitude=${q[1]}`), get(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${q[0]}&lon=${q[1]}&zoom=16&accept-language=es`)]);
  if (!D.open || dseq !== seq || !$('#sp')) return;
  const h = e.value && e.value.elevation && e.value.elevation[0], a = n.value && !n.value.error && n.value; if (a && a.name) $('#sn').textContent = a.name;
  $('#sp').textContent = [isFinite(h) && h != null && `${num(h)} m de altitud`, a && String(a.display_name || '').split(', ').filter(x => x !== a.name && !/^\d+$/.test(x)).slice(0, 3).join(', ')].filter(Boolean).join('. ') || 'Sin conexión no puedo decirte la altitud ni el lugar.';
}
function initInfo() {
  map.on('moveend', paintDeco); const names = () => { $('#map').classList.toggle('near', map.getZoom() >= 14); $('#map').classList.toggle('names', map.getZoom() >= 13); }; map.on('zoomend', names); names(); overlays();
  $('#slg').onclick = () => { steepInfo(); $('#soff').onclick = () => { settings.steep = false; keep(); overlays(); D.close(); }; };
  const M = $('#map'); let t, x, y; const stop = () => clearTimeout(t); // un dedo quieto algo mas de medio segundo
  M.addEventListener('pointerdown', e => { stop(); if (!e.isPrimary || e.target.closest('.leaflet-marker-icon,.leaflet-control')) return; x = e.clientX; y = e.clientY; t = setTimeout(() => { const b = M.getBoundingClientRect(), p = map.containerPointToLatLng([x - b.left, y - b.top]); spot(p.lat, p.lng); }, 600); });
  M.addEventListener('pointermove', e => { if (Math.hypot(e.clientX - x, e.clientY - y) > 9) stop(); }); for (const k of ['pointerup', 'pointercancel', 'wheel']) M.addEventListener(k, stop); document.addEventListener('pointerdown', e => { if (!e.isPrimary) stop(); }, true); M.addEventListener('contextmenu', e => e.preventDefault());
}

// ---- Fotos con licencia libre de Wikimedia Commons ----
const noTags = s => { const d = new DOMParser().parseFromString(String(s ?? ''), 'text/html'); return (d.body.textContent || '').replace(/\s+/g, ' ').trim(); };
function photoItems(j) {
  return ((j.query || {}).pages || []).map(p => { const i = (p.imageinfo || [])[0], c = (p.coordinates || [])[0]; if (!i || !c || i.mime !== 'image/jpeg' || !/^https:\/\/(upload|thumb)\.wikimedia\.org\//.test(i.thumburl || '')) return null; const m = i.extmetadata || {}, v = k => noTags(m[k] && m[k].value);
    return { id: p.pageid, lat: c.lat, lon: c.lon, img: i.thumburl, link: /^https:\/\/commons\.wikimedia\.org\//.test(i.descriptionurl || '') ? i.descriptionurl : '', by: v('Artist').slice(0, 80) || 'autor sin nombre', lic: v('LicenseShortName').slice(0, 40), text: (v('ImageDescription') || String(p.title).replace(/^File:|\.\w+$/g, '')).slice(0, 180), year: (/\b(18|19|20)\d\d\b/.exec(v('DateTimeOriginal')) || [''])[0] }; }).filter(Boolean);
}
const photoSet = (q, rad) => get(`https://commons.wikimedia.org/w/api.php?action=query&format=json&formatversion=2&generator=geosearch&ggscoord=${q[0].toFixed(5)}%7C${q[1].toFixed(5)}&ggsradius=${rad}&ggslimit=40&ggsnamespace=6&prop=imageinfo%7Ccoordinates&colimit=50&iiprop=url%7Cmime%7Cextmetadata&iiurlwidth=500&iiextmetadatafilter=Artist%7CLicenseShortName%7CImageDescription%7CDateTimeOriginal&iiextmetadatalanguage=es`).then(photoItems);
const photoMemo = new Map();
async function photosAt(q, rad) { const k = [...q, rad].join(); if (!photoMemo.has(k)) try { photoMemo.set(k, (await photoSet(q, rad)).map(p => ({ ...p, d: Geo.dist(q, [p.lat, p.lon]) })).filter(p => p.d <= rad).sort((a, b) => a.d - b.d)); } catch { return []; } return photoMemo.get(k); }
async function photos(title, pts, rad, line) {
  toast('Buscando fotos…'); const seq = dseq;
  const r = await Promise.allSettled(pts.map(q => photoSet(q, rad)));
  if (dseq !== seq) return; if (r.every(x => x.status === 'rejected')) return toast('No se ha podido buscar. Comprueba la conexión y prueba otra vez.');
  const seen = new Set(), cum = line && Geo.cumulative(line); let l = r.flatMap(x => x.value || []).filter(p => !seen.has(p.id) && seen.add(p.id)).map(p => { const a = line ? Geo.locate(line, cum, [p.lat, p.lon]) : { d: Geo.dist(pts[0], [p.lat, p.lon]) }; return { ...p, ...a }; });
  l = l.filter(p => p.d <= (line ? 500 : rad)).sort((a, b) => line ? a.at - b.at : a.d - b.d).slice(0, 60);
  const back = () => { dlg(`<div class="head"><div><h2>${esc(title)}</h2><span class="small mut">${l.length ? `${num(l.length)} ${l.length === 1 ? 'foto' : 'fotos'} de Wikimedia Commons` : 'Nadie ha publicado fotos libres de aquí'}</span></div><button class="x" data-x aria-label="Cerrar">${X}</button></div><div class="pgrid">${l.map((p, i) => `<button data-i="${i}"><img src="${esc(p.img)}" loading="lazy" alt="${esc(p.text)}"><span>${line ? `km ${num(p.at / 1000, 1)}` : p.d < 1000 ? `${num(p.d)} m` : `${num(p.d / 1000, 1)} km`}</span></button>`).join('')}</div>`);
    D.querySelectorAll('[data-i]').forEach(b => b.onclick = () => one(l[b.dataset.i])); D.querySelectorAll('img').forEach(i => { i.onerror = () => { i.parentElement.hidden = true; }; }); };
  const one = p => { dlg(`<h2>${esc(p.text)}</h2><img src="${esc(p.img)}" alt=""><p class="small mut">Foto de ${esc(p.by)}${p.year ? `, ${p.year}` : ''}. ${esc(p.lic)}, en Wikimedia Commons.</p><div class="row"><button class="b" id="pmap">Ver en el mapa</button>${p.link ? '<button class="b" id="plink">Original</button>' : ''}</div><div class="row"><button class="b go" id="pback">Volver</button></div>`);
    $('#pback').onclick = back; if (p.link) $('#plink').onclick = () => { N.openUri(p.link); }; $('#pmap').onclick = () => { D.close(); setChase(false); map.setView([p.lat, p.lon], 16, { animate: false }); const m = L.marker([p.lat, p.lon], { icon: L.divIcon({ className: '', html: `<div class="phm"><img src="${esc(p.img)}" alt=""></div>`, iconSize: [54, 54] }) }).on('click', () => one(p)); shown.addLayer(m); }; };
  back();
}
function routePhotos(r) { const cum = Geo.cumulative(r.pts), tot = cum[cum.length - 1], n = Math.min(6, Math.max(1, Math.ceil(tot / 3500))), pts = Array.from({ length: n }, (_, k) => r.pts[Math.max(0, cum.findIndex(c => c >= tot * (k + .5) / n))]); photos('Fotos del recorrido', pts, Math.round(Math.min(5000, Math.max(1200, tot / n * .75))), r.pts); }

// ---- Opiniones: la tuya, y lo que cuentan otros montaneros en Camptocamp ----
const HOWWAS = { excellent: 'Excelente', good: 'Bueno', average: 'Regular', poor: 'Malo', awful: 'Muy malo' };
const stars = n => '★'.repeat(n) + '☆'.repeat(5 - n);
const reviewText = r => r.stars || r.review ? [r.stars && `Valoración: ${r.stars} de 5.`, r.review].filter(Boolean).join(' ') : '';
const translate = t => N.openUri('https://translate.google.com/?sl=auto&tl=es&op=translate&text=' + encodeURIComponent(t.slice(0, 1500)));
const dayOf = s => { const d = new Date(String(s).slice(0, 10) + 'T12:00'); return isNaN(d) ? '' : day(+d); };
const comment = (c, i) => `<div class="cmt"><div><b>${esc(c.by || 'Sin nombre')}</b><span class="small mut">${esc(dayOf(c.d))}</span></div>${c.how ? `<span class="how h-${c.how}">Estado: ${HOWWAS[c.how].toLowerCase()}</span>` : ''}${c.title ? `<strong>${esc(c.title)}</strong>` : ''}${c.img ? `<img src="${esc(c.img)}" loading="lazy" alt="">` : ''}${c.t ? `<p>${esc(c.t)}</p>` : ''}<div class="lnk">${c.t ? `<button data-tr="${i}">Traducir</button>` : ''}${c.link ? `<button data-ln="${i}">Ver original</button>` : ''}</div></div>`;
const wireComments = (l, root = D) => { root.querySelectorAll('.cmt img').forEach(i => { i.onerror = () => i.remove(); }); root.querySelectorAll('[data-tr]').forEach(b => b.onclick = () => translate(l[b.dataset.tr].t)); root.querySelectorAll('[data-ln]').forEach(b => b.onclick = () => { N.openUri(l[b.dataset.ln].link); }); };
function outingItem(d) {
  const L0 = (d.locales || []).filter(x => x && x.title), l = ['es', 'ca', 'en', 'fr'].map(k => L0.find(x => x.lang === k)).find(Boolean) || L0[0]; if (!l) return null;
  return { id: d.document_id, d: d.date_end || d.date_start, how: HOWWAS[d.condition_rating] ? d.condition_rating : '', title: Sources.text(l.title), by: d.author && d.author.name || '', t: Sources.text([l.conditions, l.weather].filter(Boolean).join('\n\n')), link: `https://www.camptocamp.org/outings/${+d.document_id}` };
}
async function opinions(r) {
  const ACTS2 = { 'Senderismo': 'hiking', 'Paseo': 'hiking', 'Trail running': 'hiking', 'Raquetas': 'snowshoeing,skitouring', 'Esquí de montaña': 'skitouring', 'Alpinismo': 'mountain_climbing,snow_ice_mixed', 'Vía ferrata': 'via_ferrata', 'BTT': 'mountain_biking' }, id = (/camptocamp\.org\/routes\/(\d+)/.exec(r.link || r.desc || '') || [])[1];
  const mineHtml = r.temp && r.fer ? '<p class="mut">Apunta la tuya con «¡La he hecho!» en su ficha.</p>' : r.temp ? '<p class="mut">Guarda la ruta para poder valorarla.</p>' : `<div class="stars" role="group" aria-label="Tu valoración">${[1, 2, 3, 4, 5].map(k => `<button data-s="${k}" aria-label="${k} de 5" class="${(r.stars || 0) >= k ? 'on' : ''}">★</button>`).join('')}</div><textarea id="rv" maxlength="1500" placeholder="Cómo fue, qué te gustó, qué avisarías" aria-label="Tu comentario">${esc(r.review || '')}</textarea><p class="small mut">Se guarda en tu móvil. Si compartes la ruta, tu opinión va con ella.</p>`;
  dlg(`<div class="head"><div><h2>Opiniones</h2><span class="small mut">${esc(r.name)}</span></div><button class="x" data-x aria-label="Cerrar">${X}</button></div><h2 class="sub">La tuya</h2>${mineHtml}<h2 class="sub">${id ? 'De quien la ha hecho' : 'Salidas recientes por la zona'}</h2><div id="ops"><p class="mut">Buscando…</p></div><div id="comu"></div>`); comuBox($('#comu'), routeRef(r), r.name);
  if (!r.temp) {
    const put = () => { r.review = $('#rv') ? $('#rv').value.trim() : r.review; return putRoute(r); };
    D.querySelectorAll('[data-s]').forEach(b => b.onclick = () => { const k = +b.dataset.s; r.stars = r.stars === k ? 0 : k; put(); D.querySelectorAll('[data-s]').forEach(x => x.classList.toggle('on', r.stars >= +x.dataset.s)); }); $('#rv').onchange = put; const seq0 = dseq; D.addEventListener('close', () => { if (dseq === seq0) put(); if (openRoute === r && tab === 'map') { const y = sheet.scrollTop; renderRoute(); sheet.scrollTop = y; } }, { once: true });
  }
  const seq = dseq, C = 'https://api.camptocamp.org/', la = r.pts.map(p => p[0]), lo = r.pts.map(p => p[1]), mn = v => v.reduce((a, b) => Math.min(a, b)), mx = v => v.reduce((a, b) => Math.max(a, b)), a = ACTS2[r.act];
  const list = async u => { const j = await get(u); if (!Array.isArray(j.documents)) throw Error('c2c'); return j.documents.map(outingItem).filter(Boolean); };
  let l = [], fail = 0;
  if (id) try { l = await list(`${C}outings?r=${id}&limit=10&pl=es`); } catch { fail++; }
  const own = l.length; if (a && l.length < 6) try { const z = await list(`${C}outings?bbox=${[...Sources.toM(mn(la) - .008, mn(lo) - .008), ...Sources.toM(mx(la) + .008, mx(lo) + .008)].join()}&act=${a}&limit=12&pl=es`); l.push(...z.filter(x => !l.some(y => y.id === x.id)).slice(0, 10 - l.length)); } catch { fail++; }
  const full = await Promise.allSettled(l.slice(0, 8).map(x => get(`${C}outings/${+x.id}`).then(outingItem))); full.forEach((f, i) => { if (f.value) l[i] = { ...f.value, by: l[i].by || f.value.by }; });
  if (!D.open || dseq !== seq || !$('#ops')) return;
  $('#ops').innerHTML = l.length ? `${l.map((c, i) => (id && own && i === own ? '<p class="small mut" style="margin-top:16px"><b>Otras salidas por la zona</b></p>' : '') + comment(c, i)).join('')}<p class="small mut">Relatos de Camptocamp, cada uno de su autor (CC BY-NC-ND 3.0). Mira la fecha: el estado cambia.</p>` : `<p class="mut">${fail ? 'Camptocamp no responde ahora mismo.' : 'Nadie ha contado una salida por aquí.'}</p>`;
  wireComments(l);
}
// Comentarios de un refugio o cabana, de Refuges.info
async function hutComments(h, root = D) {
  const box = root.querySelector('#hc'), seq = dseq; if (!box) return; box.innerHTML = '<p class="mut">Buscando comentarios…</p>'; let l;
  try { l = Object.values(await get(`https://www.refuges.info/api/commentaires?id_point=${+h.id}&format_texte=texte`)).filter(c => c && +c.id_point === +h.id).map(c => ({ d: c.date_commentaire, by: c.auteur_commentaire, t: String(c.texte_commentaire || '').replace(/\r/g, '').trim(), img: /^\/photos_points\/[\w-]+\.jpe?g$/.test(c['photo-reduite'] || '') ? 'https://www.refuges.info' + c['photo-reduite'] : '', link: '' })).filter(c => c.t || c.img).sort((a, b) => String(b.d).localeCompare(String(a.d))).slice(0, 12); } catch { l = null; }
  if (!box.isConnected || (root === D && (!D.open || dseq !== seq))) return;
  box.innerHTML = l ? l.length ? `<h2 class="sub">Comentarios</h2>${l.map(comment).join('')}<p class="small mut">De Refuges.info, CC BY-SA 2.0.</p>` : '<p class="mut">Nadie ha comentado todavía.</p>' : '<p class="mut">No se han podido cargar los comentarios.</p>'; wireComments(l || [], root);
}
