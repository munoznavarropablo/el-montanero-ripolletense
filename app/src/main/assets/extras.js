'use strict';
// Planificador, tiempo, altitud, puntos utiles, buscador de lugares y emergencia
let plan = null, poi = null;
const get = url => post(url, '', '');
const hour = t => new Date(t).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });

// ---- Pendiente ----
const SLOPE = [[5, '#7f8240', 'Suave'], [12, '#e9a52b', 'Media'], [20, '#d9641e', 'Fuerte'], [1e9, '#a51d14', 'Muy fuerte']];
const slopeColor = g => SLOPE.find(s => Math.abs(g) < s[0])[1];
function slopes(pts, cum, el, n = 70) { // tramos iguales con su pendiente en %
  const tot = cum[cum.length - 1], o = []; let a = 0;
  const step = Math.max(tot / n, 60);
  for (let i = 1; i < pts.length; i++) if (cum[i] - cum[a] >= step || i === pts.length - 1) {
    if (el[i] != null && el[a] != null && cum[i] > cum[a]) o.push({ a, b: i, g: (el[i] - el[a]) / (cum[i] - cum[a]) * 100 });
    a = i;
  }
  return o;
}

// ---- Lo que queda de ruta ----
function remaining(f, at) {
  let i = f.cum.findIndex(c => c >= at); if (i < 0) i = f.cum.length - 1;
  const s = Geo.stats(f.r.pts.slice(i)); s.dist = f.cum[f.cum.length - 1] - at;
  return { up: s.up, secs: Geo.estimate(s), ele: s.max != null };
}

// ---- Altitud para rutas que no la traen ----
async function addElevation(r) {
  const cum = Geo.cumulative(r.pts), tot = cum[cum.length - 1], n = Math.min(200, Math.max(2, Math.ceil(tot / 60)), r.pts.length > 1 ? 200 : 2), at = [];
  let k = 0;
  for (let i = 0; i < n; i++) { const d = tot * i / (n - 1); while (k < cum.length - 1 && cum[k] < d) k++; at.push(k); }
  const ids = [...new Set(at)], el = [];
  for (let i = 0; i < ids.length; i += 100) {
    const p = ids.slice(i, i + 100).map(j => r.pts[j]);
    const a = (await get(`https://api.open-meteo.com/v1/elevation?latitude=${p.map(q => q[0].toFixed(5)).join()}&longitude=${p.map(q => q[1].toFixed(5)).join()}`)).elevation;
    if (!a || a.length !== p.length) throw Error('altitud');
    el.push(...a);
  }
  let j = 0;
  r.pts = r.pts.map((p, i) => {
    while (j < ids.length - 2 && ids[j + 1] < i) j++;
    const a = ids[j], b = ids[j + 1] ?? a, t = cum[b] > cum[a] ? Math.max(0, Math.min(1, (cum[i] - cum[a]) / (cum[b] - cum[a]))) : 0;
    return [p[0], p[1], +(el[j] + ((el[j + 1] ?? el[j]) - el[j]) * t).toFixed(1), p[3], p[4]];
  });
  r.stats = Geo.stats(r.pts);
}

// ---- Tiempo ----
const SKY = c => c === 0 ? 'Despejado' : c <= 2 ? 'Poco nuboso' : c === 3 ? 'Cubierto' : c <= 48 ? 'Niebla' : c <= 57 ? 'Llovizna' : c <= 67 ? 'Lluvia' : c <= 77 ? 'Nieve' : c <= 82 ? 'Chubascos' : c <= 86 ? 'Chubascos de nieve' : 'Tormenta';
const SUN = '<circle cx="12" cy="12" r="4.5"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M5 5l1.7 1.7M17.3 17.3 19 19M19 5l-1.7 1.7M6.7 17.3 5 19"/>', CLOUD = '<path d="M7 17a4 4 0 1 1 .6-7.9A5.5 5.5 0 0 1 18 10.5 3.3 3.3 0 0 1 17.5 17z"/>';
const skyIcon = c => `<svg class="ski ${c <= 1 ? 'sun' : c >= 95 ? 'ray' : c >= 51 ? 'pre' : 'nub'}" viewBox="0 0 24 24">${c <= 1 ? SUN : CLOUD + (c >= 95 ? '<path d="m12 17-2 3h3l-2 3"/>' : c >= 71 && c <= 77 || c >= 85 && c <= 86 ? '<path d="M8 20.5h.01M12 21.5h.01M16 20.5h.01"/>' : c >= 51 ? '<path d="m9 19-1 3M13 19l-1 3M17 19l-1 3"/>' : '')}</svg>`;
async function weather(r) {
  let top = r.pts[0]; for (const p of r.pts) if ((p[2] ?? -1e9) > (top[2] ?? -1e9)) top = p;
  dlg(`<h2>${r.point ? 'El tiempo' : 'El tiempo en la ruta'}</h2><p>Consultando la previsión…</p><div class="row"><button class="b" data-x>Cancelar</button></div>`);
  let w; const mySeq = dseq;
  try { w = await get(`https://api.open-meteo.com/v1/forecast?latitude=${top[0].toFixed(4)}&longitude=${top[1].toFixed(4)}${top[2] != null ? `&elevation=${Math.round(top[2])}` : ''}&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_gusts_10m_max,sunrise,sunset&forecast_days=6&timezone=auto`); if (!w.daily) throw 0; }
  catch { if (D.open && dseq === mySeq) D.close(); return toast('No se ha podido consultar el tiempo. Comprueba la conexión.'); }
  if (!D.open || dseq !== mySeq) return; // ya esta en otra cosa: no pisarsela
  Snd.ambient(ambientNow(w.daily.weather_code[0]), .5); const d = w.daily, st = r.stats || Geo.stats(r.pts), secs = Geo.estimate(st) * 1.25;
  dlg(`<h2>${r.point ? 'El tiempo' : 'El tiempo en la ruta'}</h2><p class="small mut">${r.point ? esc(r.point) + (top[2] != null ? `, a ${num(top[2])} m` : '') : top[2] != null ? `En el punto más alto, a ${num(top[2])} m` : 'En el inicio de la ruta'}</p>${d.time.map((t, i) => {
    const c = d.weather_code[i], g = d.wind_gusts_10m_max[i], warn = [c >= 95 && 'tormenta', g >= 60 && 'viento fuerte', d.temperature_2m_min[i] <= -5 && 'mucho frío', d.temperature_2m_max[i] >= 33 && 'mucho calor'].filter(Boolean), set = new Date(d.sunset[i]).getTime(), go = set - secs * 1000;
    return `<div class="day${warn.length ? ' bad' : ''}">${skyIcon(c)}<div><b>${i === 0 ? 'Hoy' : i === 1 ? 'Mañana' : new Date(t + 'T12:00').toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric' })}</b><span>${SKY(c)}, ${num(d.temperature_2m_min[i])} a ${num(d.temperature_2m_max[i])} °C<br>Lluvia ${num(d.precipitation_probability_max[i] ?? 0)} %, rachas ${num(g)} km/h${warn.length ? `<br><strong>Atención: ${warn.join(', ')}</strong>` : ''}<br>Se pone el sol a las ${hour(set)}. ${r.point ? '' : go > new Date(d.sunrise[i]).getTime() ? `Sal antes de las ${hour(go)}.` : 'No da tiempo a hacerla con luz.'}</span></div></div>`;
  }).join('')}<p class="small mut">${r.point ? '' : 'La hora de salida incluye un 25 % de margen para paradas. '}Previsión de Open-Meteo.com (CC BY 4.0). En alta montaña, consulta también el boletín de AEMET o Meteocat.</p><div class="row"><button class="b go" data-x>Cerrar</button></div>`);
}

// ---- Planificador: se tocan puntos y la ruta va por caminos ----
const PROFILE = { hike: ['hiking-mountain', 'A pie'], mtb: ['mtb', 'BTT'], bike: ['trekking', 'Bici'], line: [null, 'Línea recta'] };
function startPlan() {
  closeSheet(); setChase(false); plan = { mode: 'hike', pts: [], legs: [], busy: 0 }; go('map');
  if (map.getZoom() < 12) toast('Acerca el mapa y toca el punto de salida');
}
const planPts = () => plan.legs.filter(Boolean).flatMap((l, i) => i ? l.slice(1) : l).map(p => [p[0], p[1], p[2], null, 0]);
async function leg(a, b, mode) {
  const prof = PROFILE[mode][0], line = [[...a, null], [...b, null]];
  if (!prof) return line;
  const j = await get(`https://brouter.de/brouter?lonlats=${a[1]},${a[0]}%7C${b[1]},${b[0]}&profile=${prof}&alternativeidx=0&format=geojson`);
  const c = j.features[0].geometry.coordinates; if (c.length < 2) throw 0;
  return c.map(p => [+p[1].toFixed(6), +p[0].toFixed(6), p[2] ?? null]);
}
async function planTap(e) {
  if (!plan || tab !== 'map') return;
  if (plan.busy) return toast('Espera, estoy calculando el tramo anterior');
  const me = plan, q = [+e.latlng.lat.toFixed(6), +e.latlng.lng.toFixed(6)], a = me.pts[me.pts.length - 1];
  me.pts.push(q);
  if (a) {
    me.busy = 1; renderPlan();
    let l; try { l = await leg(a, q, me.mode); } catch { l = [[...a, null], [...q, null]]; if (plan === me) toast('No encuentro camino hasta ahí: lo uno en línea recta'); }
    me.legs.push(l); me.busy = 0;
  }
  if (plan === me) renderPlan();
}
function renderPlan() {
  if (!plan) return;
  const p = planPts(), s = Geo.stats(p);
  shown.clearLayers(); if (follow) drawRoute(follow.r, false);
  if (p.length > 1) { const g = track('#ffb81f'); setTrack(g, p); shown.addLayer(g); }
  plan.pts.forEach((q, i) => shown.addLayer(L.marker(q, { interactive: false, icon: icon('pin' + (i ? '' : ' a'), 18) })));
  if (tab !== 'map') return;
  sheet.hidden = false;
  sheet.innerHTML = `<div class="head"><div><h2>Crear ruta</h2><span class="small mut">${plan.busy ? 'Buscando el camino…' : !plan.pts.length ? 'Toca en el mapa el punto de salida' : plan.pts.length < 2 ? 'Toca ahora el siguiente punto' : 'Sigue tocando para alargarla'}</span></div><button class="x" id="close" aria-label="Cerrar">${X}</button></div>
    ${p.length > 1 ? `<div class="nums" style="margin-bottom:4px">${cell(km(s.dist), 'km', 'Distancia')}${s.max != null ? cell('+' + num(s.up), 'm', 'Subida') : ''}${cell(hm(Geo.estimate(s)), '', 'Tiempo estimado')}</div>` : ''}
    <div class="chips">${Object.entries(PROFILE).map(([k, v]) => `<button data-p="${k}"${plan.mode === k ? ' class="on"' : ''}>${v[1]}</button>`).join('')}</div>
    <div class="row"><button class="b" id="undo"${plan.pts.length && !plan.busy ? '' : ' disabled'}>Deshacer</button><button class="b" id="loop"${p.length > 1 && !plan.busy ? '' : ' disabled'}>Volver al inicio</button><button class="b go" id="psave"${p.length > 1 && !plan.busy ? '' : ' disabled'}>Guardar</button></div>
    ${p.length > 1 ? '<p class="small mut">Trazado con BRouter y datos de OpenStreetMap. Revisa que el camino sea adecuado antes de ir.</p>' : ''}`;
  $('#close').onclick = () => plan.pts.length > 1 ? ask('¿Descartar la ruta?', 'Perderás el trazado que has creado.', 'Descartar', closeSheet) : closeSheet();
  $('#undo').onclick = () => { plan.pts.pop(); if (plan.legs.length > Math.max(0, plan.pts.length - 1)) plan.legs.pop(); renderPlan(); };
  $('#loop').onclick = () => planTap({ latlng: { lat: plan.pts[0][0], lng: plan.pts[0][1] } });
  sheet.querySelectorAll('[data-p]').forEach(b => b.onclick = () => { plan.mode = b.dataset.p; renderPlan(); });
  $('#psave').onclick = () => { const act = { hike: 'Senderismo', mtb: 'BTT', bike: 'Gravel', line: 'Senderismo' }[plan.mode]; form({ name: 'Ruta planificada', act, diff: 'Moderada', desc: '' }, 'Guardar ruta', v => { const r = { id: newId(), ...v, date: Date.now(), pts: planPts(), wps: [] }; if (r.pts.some(q => q[2] == null)) r.pts = r.pts.map(q => [q[0], q[1], null, null, 0]); if (putRoute(r)) { plan = null; view(r.id); toast('Ruta guardada'); } }); };
}

// ---- Buscar un pueblo, una cima, un refugio ----
async function findPlace(q) {
  if (q.length < 2) return toast('Escribe un lugar');
  let l; const mySeq = dseq; try { l = await get(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=8&accept-language=es&q=${encodeURIComponent(q)}`); } catch { return toast('No se ha podido buscar. Comprueba la conexión.'); }
  if (!D.open || dseq !== mySeq) return;
  if (!l.length) return toast('No encuentro ese lugar');
  const goto = p => { const n = (p.name || q).slice(0, 40); settings.seen = [{ name: n, lat: +p.lat, lon: +p.lon, type: p.type }].concat((settings.seen || []).filter(x => x.name !== n)).slice(0, 5); keep(); D.close(); setChase(false); if (tab !== 'map') go('map'); map.setView([+p.lat, +p.lon], p.type === 'city' ? 12 : 14, { animate: false }); };
  if (l.length === 1) return goto(l[0]);
  dlg(`<h2>¿Cuál buscas?</h2>${l.map((p, i) => `<button class="wp" data-n="${i}"><span><b>${esc(p.name || p.display_name.split(',')[0])}</b><br><span class="small mut">${esc(p.display_name.split(',').slice(1).join(','))}</span></span></button>`).join('')}<p class="small mut">Datos © colaboradores de OpenStreetMap</p><div class="row"><button class="b" data-x>Cancelar</button></div>`);
  D.querySelectorAll('[data-n]').forEach(b => b.onclick = () => goto(l[b.dataset.n]));
}

// ---- Fuentes, refugios, miradores y cimas ----
const POI = [['amenity', 'drinking_water', 'Fuente', 'F'], ['natural', 'spring', 'Manantial', 'F'], ['tourism', 'alpine_hut', 'Refugio guardado', 'R'], ['tourism', 'wilderness_hut', 'Refugio libre', 'R'], ['amenity', 'shelter', 'Cobijo', 'R'], ['tourism', 'viewpoint', 'Mirador', 'M'], ['natural', 'peak', 'Cima', 'C'], ['amenity', 'parking', 'Aparcamiento', 'P']];
const ico = d => `<svg viewBox="0 0 24 24">${d}</svg>`;
const PIC = { F: ['Agua', ico('<path d="M12 4q6 7 6 10.5a6 6 0 0 1-12 0Q6 11 12 4z"/>')], R: ['Refugios', ico('<path d="M4 12.5 12 5l8 7.5M6.5 11v8h11v-8M10.5 19v-5h3v5"/>')], M: ['Miradores', ico('<path d="M3 12q9-11 18 0-9 11-18 0z"/><circle cx="12" cy="12" r="2.5"/>')], C: ['Cimas', ico('<path d="m3 19 7-12 4 6 2-3 5 9z"/>')], P: ['Aparcar', ico('<path d="M9 20V5h4.5a4.5 4.5 0 0 1 0 9H9"/>')], '!': ['Paso delicado', ico('<path d="M12 5v9M12 18.5v.1"/>')] };
function poiBar() { // que es cada icono, y para quitar los que no interesan
  const b = $('#poiBar'); if (!poi || !Object.keys(poi.kinds).length) { b.hidden = true; b.innerHTML = ''; return; }
  b.innerHTML = `<div>${Object.keys(PIC).filter(k => poi.kinds[k]).map(k => `<button data-p="${k}" class="${poi.hasLayer(poi.kinds[k]) ? '' : 'off'}" aria-pressed="${poi.hasLayer(poi.kinds[k])}"><span class="poi p${k === '!' ? 'X' : k}">${PIC[k][1]}</span>${PIC[k][0]}</button>`).join('')}</div><button class="x" aria-label="Quitar los puntos">${X}</button>`; b.hidden = false;
  b.querySelectorAll('[data-p]').forEach(x => x.onclick = () => { const g = poi.kinds[x.dataset.p], on = poi.hasLayer(g); on ? poi.removeLayer(g) : poi.addLayer(g); x.classList.toggle('off', on); x.setAttribute('aria-pressed', !on); });
  b.querySelector('.x').onclick = () => { poi.remove(); poi = null; poiBar(); paintLive(); };
}
const HUTSTATE = { 'Fermé': 'Cerrado', 'Fermée': 'Cerrada', 'Détruit': 'Destruido', 'Détruite': 'Destruida', 'Clé à récupérer': 'Hay que recoger la llave', 'Clef à récupérer': 'Hay que recoger la llave' };
function joinPoi(o, h) {
  const l = [];
  for (const x of o) { const t = x.tags || {}, k = POI.find(p => t[p[0]] === p[1]), lat = x.lat ?? x.center?.lat, lon = x.lon ?? x.center?.lon; if (k && lat != null) l.push({ lat, lon, t, what: k[2], k: k[3], name: t.name || '' }); }
  for (const x of h) { // el mismo refugio en las dos fuentes sale una vez, con los datos de ambas
    const same = l.find(p => !p.h && p.k === x.k[1] && Geo.dist([p.lat, p.lon], [x.lat, x.lon]) < (p.k === 'F' ? 30 : 100));
    if (same) { same.h = x; same.name = same.name || x.name; } else l.push({ lat: x.lat, lon: x.lon, t: {}, h: x, what: x.k[0], k: x.k[1], name: x.name });
  }
  return l;
}
async function findPoi() {
  if (!zoomIn(12)) return;
  toast('Buscando fuentes, refugios y miradores…'); const b = box();
  const r = await Sources.gather([overpass(`[out:json][timeout:30];(${POI.map(p => `nwr["${p[0]}"="${p[1]}"]${p[1] === 'parking' ? '["access"!~"private|customers"]' : ''}(${b.join()});`).join('')});out center tags 800;`), get(Sources.huts(b)).then(Sources.hutItems)], 30000);
  if (r.every(x => x && !x.ok)) return toast('No se ha podido buscar. Comprueba la conexión y prueba otra vez.');
  const l = joinPoi(...r.map(x => x ? x.v : []));
  if (poi) poi.remove(); poi = L.layerGroup().addTo(map); poi.kinds = {};
  for (const p of l) {
    const g = poi.kinds[p.k] || (poi.kinds[p.k] = L.layerGroup().addTo(poi)), pic = PIC[p.k];
    g.addLayer(L.marker([p.lat, p.lon], { title: p.name || p.what, icon: L.divIcon({ className: '', html: `<div class="poi p${p.k === '!' ? 'X' : p.k}">${pic[1]}</div>${p.name ? `<span class="lb">${esc(p.name)}</span>` : ''}`, iconSize: [30, 30] }) }).on('click', () => plan ? planTap({ latlng: { lat: p.lat, lng: p.lon } }) : showPoi(p)));
  }
  poiBar(); paintLive();
  const n = l.length, bad = ['OpenStreetMap', 'Refuges.info'].filter((_, i) => !r[i] || !r[i].ok);
  toast((n ? `${num(n)} puntos en el mapa. Toca uno para ver qué es.` : 'No hay puntos registrados en esta zona') + (bad.length ? ` ${bad[0]} no responde: puede faltar información.` : ''));
}
// Agua, refugios y demas a lo largo de una ruta, con el kilometro en que tocan
async function alongRoute(r) {
  const cum = Geo.cumulative(r.pts); let tol = 15, s = Geo.simplify(r.pts, tol); while (s.length > 90 && tol < 400) s = Geo.simplify(r.pts, tol *= 1.6);
  if (s.length > 200) return toast('Esta ruta es demasiado larga para buscar en todo el recorrido');
  toast('Buscando en el recorrido…'); const line = s.map(p => `${p[0].toFixed(5)},${p[1].toFixed(5)}`).join(), la = r.pts.map(p => p[0]), lo = r.pts.map(p => p[1]), lim = f => [f(la), f(lo)], lowest = v => v.reduce((a, b) => Math.min(a, b)), top = v => v.reduce((a, b) => Math.max(a, b)), [a, b] = lim(lowest), [c, d] = lim(top), mySeq = dseq;
  const q = await Sources.gather([overpass(`[out:json][timeout:40];(${POI.filter(p => p[1] !== 'parking').map(p => `nwr["${p[0]}"="${p[1]}"](around:${Math.round(250 + tol)},${line});`).join('')});out center tags 300;`), get(Sources.huts([a - .004, b - .004, c + .004, d + .004])).then(Sources.hutItems)], 40000);
  if (q.every(x => x && !x.ok)) return toast('No se ha podido buscar. Comprueba la conexión y prueba otra vez.');
  if (openRoute !== r || tab !== 'map' || D.open || dseq !== mySeq) return;
  const l = joinPoi(...q.map(x => x ? x.v : [])).map(p => ({ ...p, ...Geo.locate(r.pts, cum, [p.lat, p.lon]) })).filter(p => p.d < (p.k === 'R' ? 300 : 150)).sort((x, y) => x.at - y.at).slice(0, 80);
  const bad = ['OpenStreetMap', 'Refuges.info'].filter((_, i) => !q[i] || !q[i].ok), keep = l.filter(p => 'FR!'.includes(p.k)), fresh2 = () => keep.filter(p => !(r.wps || []).some(w => Geo.dist([w.lat, w.lon], [p.lat, p.lon]) < 15));
  dlg(`<div class="head"><div><h2>En el recorrido</h2><span class="small mut">${l.length ? 'Por orden, desde el inicio' : 'No hay nada registrado a menos de 150 m'}</span></div><button class="x" data-x aria-label="Cerrar">${X}</button></div>${bad.length ? `<p class="rule">${bad[0]} no responde: puede faltar información.</p>` : ''}
    ${l.map((p, i) => `<button class="item" data-i="${i}"><span class="poi p${p.k === '!' ? 'X' : p.k}">${PIC[p.k][1]}</span><div><strong>${esc(p.name || p.what)}</strong><span class="small mut">${esc([p.name && p.what, p.d > 25 && `a ${num(p.d)} m del camino`].filter(Boolean).join(', '))}</span></div><em>km ${num(p.at / 1000, 1)}</em></button>`).join('')}
    ${l.length ? '<p class="small mut">Una fuente puede estar seca. Datos © colaboradores de OpenStreetMap y Refuges.info (CC BY-SA 2.0).</p>' : '<p>Lleva el agua de casa: que no conste no quiere decir que no la haya, pero no cuentes con ella.</p>'}
    ${fresh2().length ? '<div class="row"><button class="b go" id="pk">Guardar en la ruta</button></div><p class="small mut">El agua, los refugios y los pasos delicados quedarán marcados en el mapa, también sin cobertura.</p>' : ''}`);
  D.querySelectorAll('[data-i]').forEach(x => x.onclick = () => { const p = l[x.dataset.i]; showPoi(p); });
  if ($('#pk')) $('#pk').onclick = () => { r.wps = (r.wps || []).concat(fresh2().map(p => ({ lat: p.lat, lon: p.lon, ele: p.h && p.h.ele || null, name: (p.name ? `${p.what}: ${p.name}` : p.what).slice(0, 80) }))); if (!r.temp && !putRoute(r)) return; D.close(); renderRoute(); drawRoute(r, false); toast(r.temp ? 'Añadidos. Guarda la ruta para conservarlos' : 'Guardados en la ruta'); };
}

// Cartel de la ruta para compartir: sin mapa de fondo, solo el dibujo del recorrido, el perfil y los datos
async function routeCard(r) {
  toast('Preparando la imagen…'); const W = 1080, H = 1350, c = document.createElement('canvas'), g = c.getContext('2d'), s = r.stats, ink = '#211d1a'; c.width = W; c.height = H;
  const pic = f => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = f; });
  let logo, paper; try { [logo, paper] = await Promise.all([pic('logo.webp'), pic('papel.png'), document.fonts.load('80px Rancho'), document.fonts.load('600 70px BC'), document.fonts.load('500 30px Barlow')]); } catch { return toast('No se ha podido crear la imagen'); }
  if (openRoute !== r) return;
  g.fillStyle = '#f4e4c1'; g.fillRect(0, 0, W, H); g.fillStyle = g.createPattern(paper, 'repeat'); g.fillRect(0, 0, W, H);
  g.fillStyle = ink; g.fillRect(0, 0, W, 250); const lh = 226; g.drawImage(logo, W - 60 - lh * logo.width / logo.height, 12, lh * logo.width / logo.height, lh);
  g.textBaseline = 'alphabetic'; g.fillStyle = '#fcf0d2'; const maxW = W - 150 - lh * logo.width / logo.height;
  const wrap = z => { g.font = `${z}px Rancho`; const o = ['']; for (const w of r.name.split(/\s+/)) { const t = (o[o.length - 1] + ' ' + w).trim(); if (g.measureText(t).width > maxW && o[o.length - 1]) o.push(w); else o[o.length - 1] = t; } return o; };
  let z = 78, t = wrap(z); while (z > 40 && (t.length > 2 || t.some(x => g.measureText(x).width > maxW))) t = wrap(z -= 4);
  t = t.slice(0, 3); t.forEach((x, i) => g.fillText(x, 60, 125 + z * .3 - (t.length - 1) * z * .5 + i * z)); g.fillStyle = '#d9643e'; g.fillRect(0, 250, W, 8);
  // recorrido
  const p = Geo.simplify(r.pts, 8), k = Math.cos(p[0][0] * Math.PI / 180), xs = p.map(q => q[1] * k), ys = p.map(q => -q[0]), mm = v => [v.reduce((a, b) => Math.min(a, b)), v.reduce((a, b) => Math.max(a, b))], [x0, x1] = mm(xs), [y0, y1] = mm(ys), el = s.max != null, bw = 860, bh = el ? 480 : 700, q = Math.min(bw / (x1 - x0 || 1e-6), bh / (y1 - y0 || 1e-6)), ox = W / 2 - (x0 + x1) / 2 * q, oy = 310 + bh / 2 - (y0 + y1) / 2 * q;
  const path = () => { g.beginPath(); p.forEach((a, i) => g[i && a[4] === p[i - 1][4] ? 'lineTo' : 'moveTo'](xs[i] * q + ox, ys[i] * q + oy)); g.stroke(); }; g.lineJoin = g.lineCap = 'round';
  g.strokeStyle = ink; g.lineWidth = 22; path(); g.strokeStyle = '#e9a52b'; g.lineWidth = 12; path();
  const dot = (i, f) => { g.beginPath(); g.arc(xs[i] * q + ox, ys[i] * q + oy, 17, 0, 7); g.fillStyle = f; g.fill(); g.strokeStyle = ink; g.lineWidth = 6; g.stroke(); }; dot(p.length - 1, '#b3241a'); dot(0, '#7f8240');
  // perfil
  if (el) { const cum = Geo.cumulative(r.pts), e = Geo.smooth(r.pts), tot = cum[cum.length - 1] || 1, lo = s.min, hi = Math.max(s.max, lo + 60), px = i => 60 + cum[i] / tot * (W - 120), py = v => 1010 - (v - lo) / (hi - lo) * 140; g.beginPath(); g.moveTo(60, 1040); let last = 60; const st = Math.max(1, Math.floor(cum.length / 700)); for (let i = 0; i < cum.length; i += st) if (e[i] != null) { last = px(i); g.lineTo(last, py(e[i])); } g.lineTo(last, 1040); g.closePath(); g.fillStyle = '#b3241a'; g.fill(); g.strokeStyle = ink; g.lineWidth = 7; g.stroke(); }
  // datos
  const cells = [[km(s.dist), 'km', 'Distancia'], el && ['+' + num(s.up), 'm', 'Subida'], el && [num(s.max), 'm', 'Altitud máxima'], [hm(s.time || Geo.estimate(s)), '', s.time ? 'Tiempo' : 'Tiempo estimado']].filter(Boolean), cw = (W - 120) / cells.length;
  cells.forEach(([v, u, n], i) => { const x = 60 + i * cw; let f = 74; const wd = () => { g.font = `600 ${f}px BC`; const a = g.measureText(v).width; g.font = `500 ${f * .5}px BC`; return a + (u ? g.measureText(u).width + 8 : 0); }; while (f > 34 && wd() > cw - 18) f -= 3; g.fillStyle = ink; g.font = `600 ${f}px BC`; g.fillText(v, x, 1150); const a = g.measureText(v).width; g.font = `500 ${f * .5}px BC`; g.fillText(u, x + a + 8, 1150); g.font = '500 29px Barlow'; g.fillStyle = '#665442'; g.fillText(n, x, 1192); });
  g.fillStyle = ink; g.fillRect(0, 1240, W, 110); g.fillStyle = '#f0ae35'; g.font = '44px Rancho'; g.fillText('El Montañero Ripolletense', 60, 1310); g.fillStyle = '#d9c59c'; g.font = '500 30px Barlow'; g.textAlign = 'right'; g.fillText(isDone(r) ? `${r.act}, ${day(r.date)}` : r.act, W - 60, 1307);
  const u = c.toDataURL('image/jpeg', .9); if (openRoute !== r || D.open) return;
  dlg(`<h2>Imagen para compartir</h2><img src="${u}" alt="Cartel de ${esc(r.name)}"><p class="small mut">Lleva el dibujo del recorrido, no el mapa ni la posición exacta.</p><div class="row"><button class="b" data-x>Cerrar</button><button class="b go" id="csh">Compartir</button></div>`);
  $('#csh').onclick = () => { if (!N.sharePicture(r.name, u.slice(u.indexOf(',') + 1))) toast('No se ha podido compartir la imagen'); };
}

function showPoi(p) {
  const { t, h } = p, ele = parseFloat(t.ele) || h && h.ele, tel = t.phone || t['contact:phone'], cap = s => s[0].toUpperCase() + s.slice(1);
  dlg(`<h2>${esc(p.name || p.what)}</h2><p class="mut">${esc([p.what, ele && `${num(ele)} m`].filter(Boolean).join(', '))}</p>${h && h.state ? `<p class="rule bad"><b>${esc(HUTSTATE[h.state] || h.state)}</b></p>` : ''}${t.drinking_water === 'no' ? '<p><b>Agua no potable</b></p>' : p.k === 'F' ? '<p>Puede estar seca o sin control sanitario. No cuentes solo con ella.</p>' : ''}
    ${h && h.beds && !/^D.trui/.test(h.state) ? `<p><b>${num(h.beds)} ${h.beds === 1 ? 'plaza' : 'plazas'} para dormir</b></p>` : ''}${h && h.open ? '<p>Le falta una pared: no resguarda del todo.</p>' : ''}${h && h.yes.length ? `<p>${esc(cap(h.yes.join(', ')))}.</p>` : ''}${h && h.no.length ? `<p class="mut">No tiene: ${esc(h.no.join(', '))}.</p>` : ''}
    ${t.opening_hours ? `<p>Horario: ${esc(t.opening_hours)}</p>` : ''}${tel ? `<p>Teléfono: ${esc(tel)}</p>` : ''}${h ? '<p class="small mut">Datos de Refuges.info (CC BY-SA 2.0).</p>' : ''}
    ${h && h.id ? '<div id="hc"></div>' : ''}<div class="row"><button class="b" id="pg">Cómo llegar</button>${h ? '<button class="b" id="ph">Ver ficha</button>' : ''}<button class="b go" data-x>Cerrar</button></div>`);
  $('#pg').onclick = () => { D.close(); N.openUri(`geo:${p.lat},${p.lon}?q=${p.lat},${p.lon}`); };
  if (h && h.id) hutComments(h);
  if (h) $('#ph').onclick = () => { N.openUri(h.link); };
}

// ---- Emergencia ----
function sosPos() { // la mas reciente de las dos: la pantalla o la grabacion
  const l = rec.pts[rec.pts.length - 1], a = pos && [pos.lat, pos.lon, pos.t, pos.acc], b = l && [l[0], l[1], l[3] - skew, null];
  return a && b ? (b[2] > a[2] + 30000 ? b : a) : a || b || null;
}
function sos() {
  dlg(`<h2>Emergencia</h2><div id="sosbox"></div><div class="row"><button class="b go" id="s112">Llamar al 112</button></div><div class="row" id="srow"><button class="b" id="ssend">Enviar mi posición</button></div><div class="row"><button class="b" data-x>Cerrar</button></div><p class="small mut">Sin datos, envíala por SMS. La posición se manda una vez, no se actualiza sola.</p>`);
  $('#s112').onclick = () => { N.openUri('tel:112'); };
  $('#ssend').onclick = () => { const p = sosPos(); if (!p) return; const old = Date.now() - p[2] > 60000; N.shareText(`Estoy en ${p[0].toFixed(5)}, ${p[1].toFixed(5)}${old ? ` (posición de las ${hour(p[2])})` : ''}. https://www.openstreetmap.org/?mlat=${p[0].toFixed(5)}&mlon=${p[1].toFixed(5)}#map=16/${p[0].toFixed(5)}/${p[1].toFixed(5)}`); };
  sosBox();
}
function sosBox() { if (!$("#sosbox")) return; // se pone al dia sola mientras esta abierta
  const p = sosPos(), old = p && Date.now() - p[2] > 60000, c = p && `${p[0].toFixed(5)}, ${p[1].toFixed(5)}`, perm = N.hasLocation(), on = perm && N.gpsOn();
  $('#srow').hidden = !p;
  $('#sosbox').innerHTML = `${p ? `<p>Tu posición${old ? `, <b>de las ${hour(p[2])}</b>` : ''}:</p><p class="coord">${c}</p>${p[3] ? `<p class="small mut">Precisión de ${num(p[3])} m. Dicta estos números al 112.</p>` : ''}` : '<p>Todavía no tengo tu posición. Sal a cielo abierto y vuelve a abrir esta pantalla.</p>'}
    ${on ? '' : `<div class="row"><button class="b go" id="sgps">${perm ? 'Encender el GPS' : 'Permitir la ubicación'}</button></div>`}`;
  if (!on) $('#sgps').onclick = () => { if (perm) return N.openSettings('gps'); afterPerm = sos; N.askLocation(); };
}
function explore() {
  dlg(`<div class="head"><h2 style="flex:1">Buscar</h2><button class="x" data-x aria-label="Cerrar">${X}</button></div><form id="fp" class="row"><input type="search" id="pq" placeholder="Pueblo, cima, refugio…" aria-label="Lugar"><button class="b go" style="flex:0 0 76px">Ir</button></form>${(settings.seen || []).length ? `<div class="chips">${settings.seen.map((s, i) => `<button data-z="${i}">${esc(s.name)}</button>`).join('')}</div>` : ''}
    ${favChips()}<button class="pick hot" id="fGo"><b>¿Dónde voy?</b><span>Compara el tiempo de tus sitios y de los de alrededor</span></button><button class="pick" id="fPano"><b>¿Qué cima es esa?</b><span>Los nombres de las montañas que tienes delante</span></button>${outs.length ? `<button class="pick" id="fOut"><b>Mis salidas</b><span>${num(outs.length)} ${outs.length === 1 ? 'apuntada' : 'apuntadas'}</span></button>` : ''}<h2 style="font-size:21px;margin-top:20px">En la zona del mapa</h2><button class="pick" id="fTrail"><b>Senderos y rutas</b><span>Senderos oficiales, montaña, BTT, ferratas y nieve</span></button>
    <button class="pick" id="fEsc"><b>Escalada y boulder</b><span>${num(ESCUELAS.length)} sectores en la app, con vías y croquis</span></button>
    <button class="pick" id="fClimb"><b>Más escalada aquí</b><span>Pregunta también a internet por esta zona</span></button>
    <button class="pick" id="fFer"><b>Vías ferratas</b><span>${num(allF().length)} en la app, con su grado y el tiempo</span></button>
    <button class="pick" id="fVan"><b>Furgo y camper</b><span>Áreas, campings, parkings, agua y vaciado</span></button>
    <button class="pick" id="fPoi"><b>Fuentes, refugios y miradores</b><span>También cimas y aparcamientos</span></button>
    <button class="pick" id="fPlan"><b>Crear una ruta</b><span>Toca el mapa y se traza por los caminos</span></button>
`);
  D.querySelectorAll('[data-z]').forEach(b => b.onclick = () => { const s = settings.seen[b.dataset.z]; D.close(); setChase(false); if (tab !== 'map') go('map'); map.setView([s.lat, s.lon], s.type === 'city' ? 12 : 14, { animate: false }); });
  wireFavs(D); $('#fPano').onclick = () => { D.close(); panorama(); }; $('#fFer').onclick = listFerratas; $('#fEsc').onclick = listSchools; $('#fGo').onclick = whereTo; if ($('#fOut')) $('#fOut').onclick = listOuts;
  $('#fp').onsubmit = e => { e.preventDefault(); findPlace($('#pq').value.trim()); };
  for (const [i, f] of [['fTrail', findTrails], ['fClimb', findCrags], ['fVan', findVans], ['fPoi', findPoi], ['fPlan', startPlan]]) $('#' + i).onclick = () => { D.close(); if (i === 'fPoi') f(); else leavePlan(f); };
}
function initExtras() { map.on('click', planTap); $('#bExplore').onclick = $('#bSearch').onclick = explore; $('#bSos').onclick = sos; }
