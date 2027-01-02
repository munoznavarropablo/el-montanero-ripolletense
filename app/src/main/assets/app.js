'use strict';
const N = window.Native, $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const num = (v, d = 0) => (+v.toFixed(d) || 0).toLocaleString('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: 'always' });
const km = m => num(m / 1000, m < 100000 ? 2 : 0);
const hm = s => { s = Math.round(s); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return h ? `${h} h ${String(m).padStart(2, '0')}` : `${m} min`; };
const clock = s => { s = Math.max(0, Math.floor(s)); return [Math.floor(s / 3600), Math.floor(s % 3600 / 60), s % 60].map((v, i) => i ? String(v).padStart(2, '0') : v).join(':'); };
const day = t => new Date(t).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
const ACTS = ['Senderismo', 'Trail running', 'BTT', 'Bici de carretera', 'Gravel', 'Alpinismo', 'Esquí de montaña', 'Raquetas', 'Vía ferrata', 'Kayak', 'Paseo', 'Otra'];
const DIFF = ['Fácil', 'Moderada', 'Difícil', 'Muy difícil'];
const X = '<svg viewBox="0 0 24 24"><path d="M5 5l14 14M19 5 5 19"/></svg>';
const opts = (l, v) => l.map(o => `<option${o === v ? ' selected' : ''}>${o}</option>`).join('');
const cell = (v, u, l) => `<div><b>${v}${u ? `<small>${u}</small>` : ''}</b><span>${l}</span></div>`;

let tt; function toast(m) { if (window.arrancada) toastSound(m); const t = $('#toast'); t.textContent = m; t.classList.toggle('busy', /…$/.test(m)); try { if (t.matches(':popover-open')) t.hidePopover(); t.showPopover(); } catch { } t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 3600); }

// ---------- Datos guardados ----------
const load = (f, d) => { const s = N.read(f); if (!s) return d; try { return JSON.parse(s) ?? d; } catch { if (/^[a-z]+\.json$/.test(f)) N.write(f.replace('.json', '_roto.json'), s); return d; } }; // un archivo danado se aparta, no se pisa
const save = (f, o) => { const ok = N.write(f, JSON.stringify(o)); if (!ok) toast('No se ha podido guardar. ¿Queda espacio en el móvil?'); return ok; };
const settings = Object.assign({ layer: 'base', act: 'Senderismo', view: [40.2, -3.7, 6], hint: false }, load('settings.json', {}));
const keep = () => save('settings.json', settings);
const summary = r => ({ id: r.id, name: r.name, act: r.act, diff: r.diff, date: r.date, own: r.own, done: r.done, stars: r.stars || undefined, stats: r.stats, shape: shape(r.pts) });
let index = load('index.json', null);
{ // el indice se cuadra con las rutas que hay de verdad: si el movil se apago a medio guardar, ninguna queda escondida
  const files = JSON.parse(N.list()).filter(f => /^r_.*\.json$/.test(f)), old = Array.isArray(index) ? index.filter(r => r && r.stats && r.shape && files.includes(`r_${r.id}.json`)) : [], have = new Set(old.map(r => `r_${r.id}.json`));
  const lost = files.filter(f => !have.has(f)).map(f => { try { const r = load(f, null); if (!r || !r.id || `r_${r.id}.json` !== f || !Array.isArray(r.pts) || r.pts.length < 2) return null; r.stats = r.stats || Geo.stats(r.pts); return summary(r); } catch { return null; } }).filter(Boolean);
  const same = Array.isArray(index) && index.length === old.length && !lost.length; index = old.concat(lost); if (!same) save('index.json', index);
}
function putRoute(r) {
  r.stats = Geo.stats(r.pts);
  if (!save(`r_${r.id}.json`, r)) return false;
  index = index.filter(x => x.id !== r.id).concat(summary(r));
  return save('index.json', index);
}
function dropRoute(r) {
  (r.wps || []).concat(r.orig && r.orig.wps || []).forEach(w => w.photo && N.delete(w.photo));
  N.delete(`r_${r.id}.json`);
  index = index.filter(x => x.id !== r.id); save('index.json', index);
}
let seq = 0; const newId = () => Date.now().toString(36) + (seq++).toString(36);
function shape(p) {
  const k = Math.cos(p[0][0] * Math.PI / 180), q = Geo.simplify(p, 15).map(a => [a[1] * k, -a[0]]);
  const xs = q.map(a => a[0]), ys = q.map(a => a[1]), min = l => l.reduce((a, b) => Math.min(a, b)), max = l => l.reduce((a, b) => Math.max(a, b));
  const x0 = min(xs), y0 = min(ys), w = max(xs) - x0, h = max(ys) - y0, s = 46 / Math.max(w, h, 1e-9), step = Math.ceil(q.length / 90);
  return q.filter((_, i) => i % step === 0 || i === q.length - 1).map((a, i) => (i ? 'L' : 'M') + (32 + (a[0] - x0 - w / 2) * s).toFixed(1) + ' ' + (32 + (a[1] - y0 - h / 2) * s).toFixed(1)).join('');
}

// ---------- Mapa ----------
const ign = (srv, layer, f = 'jpeg') => `https://www.ign.es/wmts/${srv}?service=WMTS&request=GetTile&version=1.0.0&layer=${layer}&style=default&format=image/${f}&tilematrixset=GoogleMapsCompatible&tilematrix={z}&tilerow={y}&tilecol={x}`;
const NAMES = ign('ign-base', 'IGNBaseOrto', 'png'), IGN = '© Instituto Geográfico Nacional', OSM = '© colaboradores de OpenStreetMap';
const LAYERS = { // u: una o varias capas superpuestas. off: permite descarga para usar sin cobertura
  base: { n: 'Mapa', d: 'Calles, caminos y relieve. España.', u: [ign('ign-base', 'IGNBaseTodo')], max: 17, a: IGN, off: true },
  hib: { n: 'Satélite', d: 'Foto aérea con nombres y caminos. España.', u: [ign('pnoa-ma', 'OI.OrthoimageCoverage'), NAMES], max: 17, a: 'PNOA ' + IGN, off: true },
  sendas: { n: 'Senderos', d: 'Sendas y curvas de nivel. Todo el mundo.', u: ['https://a.tile.opentopomap.org/{z}/{x}/{y}.png'], max: 17, a: OSM + ', SRTM. Mapa © OpenTopoMap (CC-BY-SA)' },
  topo: { n: 'Topográfico', d: 'El mapa clásico de montaña del IGN. España.', u: [ign('mapa-raster', 'MTN')], max: 17, a: IGN, off: true },
  osm: { n: 'Callejero', d: 'OpenStreetMap. Todo el mundo.', u: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'], max: 19, a: OSM },
};
const tileUrl = (u, z, x, y) => u.replace('{z}', z).replace('{x}', x).replace('{y}', y);
const map = L.map('map', { zoomControl: false, attributionControl: false, maxZoom: 19 }).setView(settings.view.slice(0, 2), settings.view[2]);
L.control.attribution({ prefix: false, position: 'bottomleft' }).addTo(map);
L.control.scale({ imperial: false, position: 'bottomleft' }).addTo(map);
let tiles;
function setLayer(k) {
  const l = LAYERS[k]; if (tiles) tiles.remove();
  tiles = L.layerGroup(l.u.map((u, i) => L.tileLayer(u, { maxZoom: 19, maxNativeZoom: l.max, attribution: i ? '' : l.a, zIndex: i + 1 }))).addTo(map);
  settings.layer = k; keep();
}
const OVER = [['relief', 'Relieve sombreado', 'Montañas y valles en volumen. España.'], ['steep', 'Pendientes de más de 30°', 'Para nieve: dónde puede haber aludes.'], ['huella', 'Mi huella', 'Todas tus rutas, más fuerte donde más pasas.']];
setLayer(LAYERS[settings.layer] ? settings.layer : 'base');
map.on('moveend', () => { const c = map.getCenter(); settings.view = [+c.lat.toFixed(5), +c.lng.toFixed(5), map.getZoom()]; clearTimeout(map._s); map._s = setTimeout(keep, 1500); });
new ResizeObserver(() => { if ($('#map').clientWidth) map.invalidateSize({ animate: false }); }).observe($('#map')); // oculto mide 0: no tocar el centro

const icon = (c, s) => L.divIcon({ className: c, iconSize: [s, s] });
const lines = p => { const o = []; p.forEach((q, i) => { if (!i || q[4] !== p[i - 1][4]) o.push([]); o[o.length - 1].push([q[0], q[1]]); }); return o; };
const track = (color = '#e0301f') => L.layerGroup([L.polyline([], { color: '#f4e4c1', weight: 12, opacity: .9 }), L.polyline([], { color: '#211d1a', weight: 8.5 }), L.polyline([], { color, weight: 4.5 })]);
const setTrack = (g, p) => { const l = lines(p); g.eachLayer(x => x.setLatLngs(l)); };
const foundPins = L.layerGroup().addTo(map); // rutas encontradas, dibujadas para elegir tocando
const recTrack = track().addTo(map), shown = L.layerGroup().addTo(map), recPins = L.layerGroup().addTo(map);
const cursor = L.marker([0, 0], { icon: icon('pin', 18), interactive: false, zIndexOffset: 900 });
function drawRoute(r, fit = true) {
  shown.clearLayers();
  const g = track('#ffb81f'); setTrack(g, r.pts); shown.addLayer(g);
  const a = r.pts[0], z = r.pts[r.pts.length - 1];
  shown.addLayer(L.marker([z[0], z[1]], { icon: icon('pin z', 18), interactive: false })).addLayer(L.marker([a[0], a[1]], { icon: icon('pin a', 18), interactive: false }));
  pins(shown, r.wps); decorate(r); wayDeco(r);
  if (fit) { setTimeout(() => shown.hasLayer(g) && drawIn(g)); size(''); map.invalidateSize({ animate: false }); map.fitBounds(L.latLngBounds(r.pts.map(p => [p[0], p[1]])), { padding: [34, 34], maxZoom: 16, animate: false }); }
}
const pins = (g, wps) => (wps || []).forEach(w => g.addLayer(L.marker([w.lat, w.lon], { icon: icon('pin', 20) }).on('click', () => showWp(w))));

let me, halo, pos, chase = false;
let head = null;
function pointer() { // andando manda el GPS; parado, la brujula
  const e = me && me.getElement()?.firstChild; if (!e) return; const h = pos.brg != null && pos.spd > .8 && fresh(5000) ? pos.brg : head;
  e.classList.toggle('dir', h != null); if (h != null) e.style.transform = `rotate(${h}deg)`;
}
const fresh = (ms = 120000) => pos && Date.now() - pos.t < ms; let skew = 0; // al abrir, Android puede dar una posicion de hace horas
function setChase(v) { chase = v; $('#bLocate').classList.toggle('on', v); if (v && pos) map.setView([pos.lat, pos.lon], Math.max(map.getZoom(), 15)); }
map.on('dragstart', () => setChase(false));
$('#bLocate').onclick = () => needGps(() => { setChase(true); if (!pos) toast('Buscando tu posición…'); });
$('#bLayers').onclick = () => {
  dlg(`<h2>Mapa</h2>${Object.entries(LAYERS).map(([k, l]) => `<button class="lay${k === settings.layer ? ' on' : ''}" data-l="${k}"><i>${l.u.map(u => `<img src="${esc(tileUrl(u, 14, 8283, 6103))}" alt="">`).join('')}</i><div><b>${l.n}</b><span>${l.d}</span></div></button>`).join('')}
  <h2 class="sub">Añadir encima</h2>${OVER.map(([k, n, d]) => `<label class="chk ov"><input type="checkbox" data-ov="${k}"${settings[k] ? ' checked' : ''}><span><b>${n}</b><br><span class="small mut">${d}</span></span></label>`).join('')}
  <label class="chk ov"><input type="checkbox" id="lpo"${settings.poster ? ' checked' : ''}><span><b>Estilo cartel</b><br><span class="small mut">Colores cálidos, como los carteles antiguos de montaña.</span></span></label><div class="row"><button class="b" id="l3m">Ver esta zona en 3D</button></div>
  <h2 class="sub">Ver en el mapa</h2><div class="lvs">${[['T', ['Rutas', '#b3241a', '<path d="M5 19q9-2 4-7t6-7"/><circle cx="17" cy="5" r="2"/>']]].concat(Object.entries(LIVE)).map(([k, v]) => `<button data-lv="${k}" aria-pressed="${liveOn(k)}" class="${liveOn(k) ? '' : 'off'}"><i class="lvi" style="background:${v[1]}"><svg viewBox="0 0 24 24">${v[2]}</svg></i>${v[0]}</button>`).join('')}</div>
  <p class="small mut">Mapas guardados en el móvil: ${num(N.cacheMb(), 0)} MB</p><div class="row"><button class="b" id="wipe">Borrar mapas</button><button class="b go" data-x>Hecho</button></div>`);
  $('#lpo').onchange = e => { settings.poster = e.target.checked; keep(); poster(); }; $('#l3m').onclick = () => { D.close(); view3dMap(); };
  D.querySelectorAll('[data-l]').forEach(b => b.onclick = () => { setLayer(b.dataset.l); D.close(); });
  D.querySelectorAll('[data-ov]').forEach(b => b.onchange = () => { settings[b.dataset.ov] = b.checked; keep(); overlays(); if (b.checked && b.dataset.ov === 'steep' && map.getZoom() < 11) toast('Las pendientes se ven al acercar el mapa'); });
  D.querySelectorAll('[data-lv]').forEach(b => b.onclick = () => { const k = b.dataset.lv, h = settings.hide || []; settings.hide = h.includes(k) ? h.filter(x => x !== k) : h.concat(k); keep(); b.classList.toggle('off', !liveOn(k)); b.setAttribute('aria-pressed', liveOn(k)); lineKey = '?'; paintLive(); });
  $('#wipe').onclick = () => ask('¿Borrar los mapas guardados?', 'Tus rutas no se tocan. Sin cobertura no verás el mapa hasta que lo vuelvas a descargar.', 'Borrar', () => { N.clearCache(); Object.keys(cellLog).forEach(k => N.delete(`celda_${k}.json`)); cellLog = {}; cells.clear(); N.delete('celdas.json'); paintLive(); toast('Mapas borrados'); });
};

// ---------- Dialogos ----------
const D = $('#dlg'); let dseq = 0;
function dlg(h) { dseq++; D.innerHTML = h; const t = D.querySelector('h2'); if (t) { t.tabIndex = -1; t.autofocus = true; } // el foco va al titulo: ni teclado de golpe ni recuadros
  D.querySelectorAll('[data-x]').forEach(b => b.onclick = () => D.close()); if (!D.open) D.showModal(); D.scrollTop = 0; }
const blk = t => `<h3 class="blk">${t}</h3>`;
const tile = (id, t, s) => `<button class="tile" id="${id}">${icoOf(id)}<b>${t}</b><span>${s}</span></button>`;
const brand = small => { const c = scene(); return `<div class="brand ${c.k}${small ? ' sm' : ''}">${c.html}<img src="logo.webp" alt="El Montañero Ripolletense"></div>`; }; // grande solo cuando la lista esta vacia
function ask(t, m, yes, fn) {
  dlg(`<h2>${esc(t)}</h2><p>${esc(m)}</p><div class="row"><button class="b" data-x>Cancelar</button><button class="b go" id="yes">${esc(yes)}</button></div>`);
  $('#yes').onclick = () => { D.close(); fn(); };
}

// ---------- Permiso y GPS ----------
let afterPerm;
function needGps(fn) {
  if (!N.hasLocation()) { afterPerm = fn; return N.askLocation(); }
  if (!N.gpsOn()) return ask('El GPS está apagado', 'Actívalo para poder ver tu posición y grabar.', 'Abrir ajustes', () => N.openSettings('gps'));
  fn();
}

// ---------- Pestanas ----------
let tab = 'map', openRoute = null, follow = null, found = null;
const sheet = $('#sheet');
// Panel: se arrastra o se toca el tirador para verlo pequeno, normal o grande
let panel = '';
function size(v) { panel = v; sheet.classList.toggle('mini', v === 'mini'); sheet.classList.toggle('tall', v === 'tall'); sheet.style.height = sheet.style.maxHeight = ''; if (v === 'mini') sheet.scrollTop = 0; }
new MutationObserver(() => document.body.classList.toggle('sh', !sheet.hidden)).observe(sheet, { attributes: true, attributeFilter: ['hidden'] });
{
  const g = $('#grip'); let y0 = null, h0 = 0, moved = false;
  g.onpointerdown = e => { if (y0 != null) return; g.setPointerCapture(e.pointerId); y0 = e.clientY; h0 = sheet.offsetHeight; moved = false; };
  g.onpointermove = e => { if (y0 == null) return; const d = y0 - e.clientY; if (!moved && Math.abs(d) < 8) return; moved = true; const H = $('#stage').clientHeight; sheet.style.maxHeight = 'none'; sheet.style.height = Math.max(76, Math.min(H * .9, h0 + d)) + 'px'; };
  g.onpointerup = g.onpointercancel = e => { if (y0 == null) return; const d = y0 - e.clientY, up = d > 0; y0 = null; if (!moved) return; // un gesto corto basta: sube o baja un paso
    const h = sheet.offsetHeight / $('#stage').clientHeight; size(Math.abs(d) < 30 ? panel : up ? (panel === 'mini' && h < .55 ? '' : 'tall') : panel === 'tall' && h > .4 ? '' : 'mini'); };
  g.onclick = () => { if (moved) { moved = false; return; } size(panel ? '' : 'tall'); };
}
function go(t) { showTab(t); if (t !== 'lib') map.invalidateSize({ animate: false }); } // medir ya, antes de que nadie centre el mapa
function showTab(t) {
  stopTour(); if (t !== tab) size(''); tab = t; foundPins.clearLayers(); lineKey = '?'; setTimeout(paintLive);
  $('#library').hidden = t !== 'lib'; $('#stage').hidden = t === 'lib';
  document.querySelectorAll('#nav button').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
  if (t === 'lib') return renderLib();
  if (t === 'rec') { openPlace = null; accessLayer.clearLayers(); vanOn = false; foundVans = null; drawVans(); openRoute = null; openCrag = null; if (!follow) shown.clearLayers(); cursor.remove(); return renderRec(true); }
  if (plan) renderPlan(); else if (vanOn) renderVanSheet(); else if (openCrag) renderCrag(); else if (openRoute) renderRoute(); else if (foundCrags) renderFoundCrags(); else if (openPlace) renderPlace(); else if (found) renderFound(); else { sheet.hidden = true; sheet.innerHTML = ''; }
}
document.querySelectorAll('#nav button').forEach(b => b.onclick = () => { if (b.dataset.tab === 'map' && tab === 'map') leavePlan(closeSheet); else go(b.dataset.tab); });
const leavePlan = fn => plan && plan.pts.length > 1 ? ask('¿Descartar la ruta que estás creando?', 'Perderás el trazado.', 'Descartar', () => { closeSheet(); fn(); }) : (plan && closeSheet(), fn());
const idleMap = () => tab === 'map' && !plan; // una busqueda lenta no debe pisar lo que estes haciendo ahora
function closeSheet() {
  if (vanOn) { vanOn = false; foundVans = null; drawVans(); }
  accessLayer.clearLayers(); endCut();
  plan = null; size('');
  openRoute = null; found = null; openCrag = null; foundCrags = null; openPlace = null; drawCrags(); cursor.remove(); shown.clearLayers();
  if (follow) drawRoute(follow.r, false);
  go('map');
}

// ---------- Grabacion ----------
const rec = { pts: [], state: {}, draft: load('draft.json', { wps: [] }) };
function poll() {
  const s = rec.state = JSON.parse(N.recState()); gPull(); takeMarks();
  if (s.meta) {
    if (s.n < rec.pts.length) rec.pts = [];
    if (s.n > rec.pts.length) {
      N.recPoints(rec.pts.length).split('\n').forEach(l => { const f = l.split(','); if (f.length === 6) rec.pts.push([+f[0], +f[1], f[2] === '' ? null : +f[2], +f[3], +f[5]]); });
      setTrack(recTrack, rec.pts); rec.stats = Geo.stats(rec.pts); kmFlash();
    }
  }
  $('#recLabel').textContent = !s.meta ? 'Grabar' : s.paused ? 'En pausa' : s.recording ? 'Grabando' : 'Sin terminar';
  $('[data-tab=rec]').classList.toggle('live', !!s.recording && !s.paused);
  if (tab === 'rec') renderRec();
  if (me) me.setOpacity(fresh() ? 1 : .45);
  if (follow) { // si el servicio ha dejado de vigilar, no hacer creer que avisara
    if (s.following) follow.live = true; else if (follow.live) { follow = null; N.delete('follow.json'); N.keepScreen(false); $('#follow').hidden = true; shown.clearLayers(); if (openRoute) drawRoute(openRoute, false); toast('Ya no estás siguiendo la ruta'); }
    if (follow && !fresh()) renderFollow();
  }
}
function resetRec() { N.clearRec(); rec.pts = []; kmSeen = 0; rec.stats = null; rec.draft = { wps: [] }; N.delete('draft.json'); setTrack(recTrack, []); recPins.clearLayers(); }
let recMode = '', startedAt = 0;
function renderRec(force) {
  const s = rec.state, mode = !s.meta ? 'idle' : s.recording ? (s.paused ? 'paused' : 'on') : Date.now() - startedAt < 5000 ? 'on' : 'broken'; // Android tarda un momento en arrancar
  sheet.hidden = false;
  if (force || mode !== recMode) {
    recMode = mode;
    if (mode === 'idle') {
      sheet.innerHTML = `<h2>Nueva ruta</h2><label class="small mut" for="act" style="display:block;margin:12px 0 5px">Actividad</label><select id="act">${opts(ACTS, settings.act)}</select><label class="chk"><input type="checkbox" id="voz"${settings.voice ? ' checked' : ''}> Avisos por voz: cada kilómetro y si te desvías</label><label class="chk" style="margin-top:0"><input type="checkbox" id="eco"${settings.eco ? ' checked' : ''}> Ahorro de batería: un punto cada 5 segundos</label>
        ${tripBar()}<div class="row"><button class="b go rk" id="start"><i></i>Empezar a grabar</button></div>${settings.trip ? '' : '<div class="row"><button class="b" id="tplan">Avisar de mi plan</button></div>'}<div class="row"><button class="b" id="tgrp">${grp() ? 'Tu grupo' : 'Ir en grupo'}</button><button class="b" id="tpul">${settings.hrDev ? 'Pulsómetro' : 'Añadir pulso'}</button></div>`;
      $('#act').onchange = e => { settings.act = e.target.value; keep(); }; $('#voz').onchange = e => { settings.voice = e.target.checked; keep(); N.setVoice(settings.voice); }; $('#eco').onchange = e => { settings.eco = e.target.checked; keep(); N.setEco(settings.eco); };
      if ($('#tbar')) $('#tbar').onclick = tripNow; else $('#tplan').onclick = () => trip(follow && follow.r);
      $('#tgrp').onclick = group; $('#tpul').onclick = pulseSetup; $('#start').onclick = () => needGps(startRec);
    } else {
      const btn = { on: '<button class="b" id="pause">Pausar</button>', paused: '<button class="b go" id="resume">Reanudar</button>', broken: '<button class="b go" id="cont">Seguir grabando</button>' }[mode];
      sheet.innerHTML = `${mode === 'broken' ? '<p class="small" style="margin:0">La grabación se interrumpió. Tienes guardado todo hasta ese momento.</p>' : ''}
        ${tripBar()}<div class="nums live" id="live"></div><div id="kmb" aria-hidden="true" hidden><div><i></i><img src="mascota.webp" alt=""></div><span></span></div><div id="pw"></div><div class="row"><button class="b" id="wp">Marcar punto</button>${btn}<button class="b" id="end">Terminar</button></div>${mode === 'broken' ? '' : '<div class="row"><button class="b" id="bk">Volver al inicio</button><button class="b" id="tgrp">Grupo</button><button class="b" id="tpul">Pulso</button></div>'}`;
      const on = (i, f) => { const b = $('#' + i); if (b) b.onclick = f; };
      on('pause', () => cmd('pause')); on('resume', () => cmd('resume')); on('cont', () => needGps(() => cmd('rec'))); on('end', finish); on('wp', () => editWp()); on('bk', goBack); on('tgrp', group); on('tpul', pulseSetup); on('tbar', tripNow);
    }
  }
  const box = $('#live'); if (!box) return; $('#pw').innerHTML = power();
  const st = rec.stats || Geo.stats([]), l = rec.pts[rec.pts.length - 1];
  const t = st.time + (mode === 'on' && l ? Math.max(0, (Date.now() + skew - l[3]) / 1000) : 0);
  if (!l) { box.innerHTML = `<div class="wait" style="grid-column:1/-1"><img src="mascota.webp" alt=""><p style="margin:0">Buscando señal GPS. Mejor a cielo abierto; puede tardar un minuto.</p></div>`; return; }
  const sp = pos && Date.now() - pos.t < 6000 ? pos.spd * 3.6 : 0; kmBar(mode === 'on' && sp > 1);
  const mv = settings.avg !== 'total'; box.onclick = () => { settings.avg = mv ? 'total' : 'mov'; keep(); renderRec(); toast(mv ? 'Cuento el tiempo total, con paradas' : 'Cuento solo el tiempo en marcha'); };
  box.innerHTML = cell(km(st.dist), 'km', 'Distancia') + cell(clock(mv ? st.moving : t), '', mv ? 'Tiempo en marcha' : 'Tiempo total') + cell(num(sp, 1), 'km/h', 'Velocidad')
    + cell('+' + num(st.up), 'm', 'Subida') + cell(l[2] == null ? '–' : num(l[2]), l[2] == null ? '' : 'm', 'Altitud') + cell(st.moving > 60 ? num(st.dist / (mv ? st.moving : t) * 3.6, 1) : '–', st.moving > 60 ? 'km/h' : '', mv ? 'Media en marcha' : 'Media con paradas');
}
const cmd = (a, p = '') => { if (a === 'rec') startedAt = Date.now(); if (!N.track(a, p)) { toast('Android no ha dejado usar la ubicación'); return false; } setTimeout(poll, 250); return true; };
function startRec() {
  resetRec();
  if (!cmd('rec', JSON.stringify({ act: settings.act, start: Date.now(), bat: rec.state.bat || 0 }))) return;
  if (settings.hrDev && N.pulse && pulse.st !== 'on') { pulse.n = settings.hrDev.n; pulse.st = 'conn'; N.pulse('go:' + settings.hrDev.a); } setChase(true); sfx('empieza'); const go1 = settings.act; setTimeout(() => flash(/BTT|Bici|Gravel/.test(go1) ? '¡A rodar!' : go1 === 'Kayak' ? '¡A remar!' : /Esquí/.test(go1) ? '¡A la nieve!' : '¡A caminar!', 'Grabando la ruta'), 60);
  const st = phone();
  if (st.saver) toast('Tienes puesto el ahorro de batería del móvil: puede cortar el GPS con la pantalla apagada');
  if (!st.battery || (!settings.hint && xiaomi(st))) {
    settings.hint = true; keep();
    dlg(`<h2>Para que no se corte</h2><p>Puedes apagar la pantalla: la grabación sigue. Algunos móviles (Xiaomi, Huawei, Oppo, Samsung) cierran apps para ahorrar batería.</p>${xiaomi(st) ? '<p>En tu Xiaomi hacen falta dos cosas: <b>batería sin restricciones</b> e <b>inicio automático</b>.</p>' : '<p>Permite que la app use la batería sin restricciones.</p>'}<div class="row">${st.battery ? '' : '<button class="b go" id="s">Batería</button>'}${xiaomi(st) ? '<button class="b go" id="s2">Inicio automático</button>' : ''}</div><div class="row"><button class="b" data-x>Listo</button></div>`);
    if ($('#s')) $('#s').onclick = () => N.openSettings('battery'); if ($('#s2')) $('#s2').onclick = () => N.openSettings('autostart');
  }
}
const stopRec = () => { if (N.pulse && pulse.st) { N.pulse('stop'); pulse.st = ''; pulse.bpm = 0; } if (rec.state.recording) cmd('stopRec'); resetRec(); poll(); };
function finish() { // mientras se rellena el formulario sigue grabando: si se vuelve atras no se pierde nada
  poll();
  if (rec.pts.length < 2) return ask('Aún no hay ruta', 'No se ha grabado ningún recorrido. ¿Quieres descartarlo?', 'Descartar', stopRec);
  const h = new Date(rec.pts[0][3]).getHours(), when = h < 13 ? 'por la mañana' : h < 20 ? 'por la tarde' : 'por la noche', act = rec.state.meta.act;
  form({ name: `${act} ${when}`, act, diff: ONFOOT.test(act) && rec.stats ? diffOf(rec.stats) : 'Moderada', desc: '' }, 'Guardar ruta', v => {
    const r = { id: newId(), ...v, own: 1, date: rec.pts[0][3], pts: rec.pts, wps: rec.draft.wps };
    pulseTake(r); if (!putRoute(r)) return;
    stopRec(); view(r.id); goalCheer(r); toast('Ruta guardada'); if (settings.trip) tripNow(); else carOffer(r, () => cheer(r));
  }, () => ask('¿Descartar la grabación?', `Perderás ${km(rec.stats.dist)} km grabados. No se puede deshacer.`, 'Descartar', () => {
    rec.draft.wps.forEach(w => w.photo && N.delete(w.photo)); stopRec(); toast('Grabación descartada');
  }));
}
function form(r, title, ok, discard) {
  dlg(`<h2>${title}</h2><label for="fn">Nombre</label><input type="text" id="fn" maxlength="120" value="${esc(r.name)}"><label for="fa">Actividad</label><select id="fa">${opts(ACTS, r.act)}</select>
    <label for="fd">Dificultad</label><select id="fd">${opts(DIFF, r.diff)}</select><p class="small mut" id="fdt" style="margin:5px 0 0"></p><label for="fx">Notas</label><textarea id="fx">${esc(r.desc)}</textarea>
    <div class="row"><button class="b" data-x>Volver</button><button class="b go" id="ok">Guardar</button></div>${discard ? '<div class="row"><button class="b warn" id="no">Descartar grabación</button></div>' : ''}`);
  $('#ok').onclick = () => { const v = { name: $('#fn').value.trim() || 'Ruta sin nombre', act: $('#fa').value, diff: $('#fd').value, desc: $('#fx').value.trim() }; D.close(); ok(v); };
  const S = r.stats || (discard && rec.stats), dt = () => { $('#fdt').textContent = `${DIFFTXT[$('#fd').value] || ''}${S && S.dist > 500 && ONFOOT.test($('#fa').value) ? ` Por distancia y desnivel saldría «${diffOf(S)}».` : ''}`; }; dt(); $('#fd').onchange = $('#fa').onchange = dt;
  if (discard) $('#no').onclick = discard;
}

// ---------- Puntos con foto ----------
function shrink(file, max = 1400) {
  return new Promise((ok, no) => {
    const u = URL.createObjectURL(file), i = new Image();
    i.onload = () => { const k = Math.min(1, max / Math.max(i.width, i.height)), c = document.createElement('canvas'); c.width = i.width * k; c.height = i.height * k; c.getContext('2d').drawImage(i, 0, 0, c.width, c.height); URL.revokeObjectURL(u); ok(c.toDataURL('image/jpeg', .82)); };
    i.onerror = no; i.src = u;
  });
}
function editWp() {
  const l = rec.pts[rec.pts.length - 1], at = pos && Date.now() - pos.t < 15000 ? [pos.lat, pos.lon] : l && [l[0], l[1]];
  if (!at) return toast('Espera a tener señal GPS para marcar un punto');
  const w = { lat: +at[0].toFixed(6), lon: +at[1].toFixed(6), ele: l ? l[2] : null }; let img = null;
  dlg(`<h2>Marcar este punto</h2><label for="wn">Nombre</label><input type="text" id="wn" maxlength="80" placeholder="Fuente, mirador, cruce…"><div id="wi"></div>
    <div class="row"><button class="b" id="cam">Hacer foto</button><button class="b" id="gal">De la galería</button></div>
    <input type="file" id="f1" accept="image/*" capture="environment" hidden><input type="file" id="f2" accept="image/*" hidden>
    <div class="row"><button class="b" data-x>Cancelar</button><button class="b go" id="ok">Guardar punto</button></div>`);
  $('#cam').onclick = () => $('#f1').click(); $('#gal').onclick = () => $('#f2').click();
  const got = async e => { const f = e.target.files[0]; if (!f) return; try { img = await shrink(f); $('#wi').innerHTML = `<img src="${img}" alt="">`; } catch { toast('No se ha podido leer la foto'); } };
  $('#f1').onchange = got; $('#f2').onchange = got;
  $('#ok').onclick = () => {
    w.name = $('#wn').value.trim() || (img ? 'Foto' : 'Punto');
    if (img) { w.photo = `p_${newId()}.jpg`; if (!N.write(w.photo, img)) return toast('No queda espacio para la foto'); }
    rec.draft.wps.push(w); save('draft.json', rec.draft); recPins.clearLayers(); pins(recPins, rec.draft.wps); D.close(); toast('Punto marcado');
  };
}
function showWp(w) {
  const src = w.photo && N.read(w.photo);
  dlg(`<h2>${esc(w.name)}</h2>${src ? `<img src="${esc(src)}" alt="${esc(w.name)}">` : ''}<p class="mut">${num(w.lat, 5)}, ${num(w.lon, 5)}${w.ele != null ? ` · ${num(w.ele)} m` : ''}</p><div class="row"><button class="b" id="c">Ver en el mapa</button><button class="b go" data-x>Cerrar</button></div>`);
  $('#c').onclick = () => { D.close(); setChase(false); map.setView([w.lat, w.lon], 17); };
}

// ---------- Mis rutas ----------
const filt = { q: '', act: '', sort: 'date', done: '', y: '', len: '' }, LENS = [['', 'Cualquier distancia'], ['0-8', 'Hasta 8 km'], ['8-15', 'De 8 a 15 km'], ['15-25', 'De 15 a 25 km'], ['25-9999', 'Más de 25 km']], inLen = (k, v) => { if (!v) return true; const [a, b] = v.split('-').map(Number); return k != null && k >= a && k < b; };
const isDone = r => r.done ?? !!(r.own || r.stats && r.stats.time); // grabada aqui o con horas de alguien que la camino; se puede cambiar a mano
let MANY = 4; // con pocas rutas el buscador y los filtros solo estorban
function year() { // resumen del ano, solo con lo grabado aqui (un GPX importado puede ser de otra persona). En enero, hasta la primera salida, sigue el anterior
  const own = index.filter(r => r.own), y0 = new Date().getFullYear(), of = v => own.filter(r => new Date(r.date).getFullYear() === v), y = of(y0).length ? y0 : y0 - 1, l = of(y); if (!l.length) return '';
  const t = k => l.reduce((a, r) => a + r.stats[k], 0), m = Array(12).fill(0); l.forEach(r => { m[new Date(r.date).getMonth()] += r.stats.dist / 1000; }); const top = Math.max(...m), best = m.indexOf(top), name = new Date(y, best, 1).toLocaleDateString('es-ES', { month: 'long' });
  return `<div class="year"><h2>${y}</h2><div class="nums">${cell(num(l.length), '', l.length === 1 ? 'Salida' : 'Salidas')}${cell(num(t('dist') / 1000), 'km', 'Distancia')}${cell('+' + num(t('up')), 'm', 'Subida')}</div><div class="mes" role="img" aria-label="Kilómetros de cada mes. El mejor, ${name}, con ${num(top)} km">${m.map((v, i) => `<div><i style="height:${v ? Math.max(4, v / top * 46).toFixed(0) : 2}px"${v && i === best ? ' class="top"' : ''}></i>${'EFMAMJJASOND'[i]}</div>`).join('')}</div><div class="row" style="margin:0 0 12px"><button class="b" id="lan">Ver tu año</button></div></div>`;
}
function renderLib() {
  if (libMode === 'climb') return renderCrags();
  if (libMode === 'van') return renderVanLib();
  if (libMode === 'fer') return renderFerLib();
  const acts = [...new Set(index.map(r => r.act))].sort(), tot = index.reduce((a, r) => a + r.stats.dist, 0);
  $('#library').innerHTML = `${brand(index.length)}${libTabs()}${nextOut()}<div class="bar"><div><h1>Mis rutas</h1>${index.length ? `<span class="mut">${index.length} ${index.length === 1 ? 'ruta' : 'rutas'}, ${num(tot / 1000)} km</span>` : ''}</div></div><div class="row" style="margin:0 0 16px"><button class="b go" id="mk">Crear ruta</button><button class="b" id="imp">Importar GPX</button></div>${year()}<div class="tiles">${tile('lpk', 'Mis cimas', cimas.length ? `${num(cimas.length)} ${cimas.length === 1 ? 'conquistada' : 'conquistadas'}` : 'Tu colección')}${tile('lmd', 'Medallas', `${medals().filter(m => m.ok).length} de ${medals().length}`)}${tile('lgo', '¿Dónde voy?', 'Según el tiempo')}${tile('lout', 'Mis salidas', outs.length ? `${num(outs.length)} ${outs.length === 1 ? 'apuntada' : 'apuntadas'}` : 'Quedar con tu gente')}${tile('lrt', 'Retos', 'Cimas y meta del mes')}${tile('lhu', 'Mi huella', 'Todo lo pisado')}${tile('lgr', 'Tu grupo', grp() ? esc(grp().name) : 'Veros en directo')}${tile('lcm', 'Comunidad', 'Comentarios y croquis')}</div>
    ${index.length > MANY ? `<input type="search" id="q" placeholder="Buscar por nombre" aria-label="Buscar por nombre" value="${esc(filt.q)}"><div class="filters"><select id="fa" aria-label="Actividad"><option value="">Todas</option>${opts(acts, filt.act)}</select>
    <select id="fs" aria-label="Orden">${[['date', 'Más recientes'], ['dist', 'Más largas'], ['up', 'Más desnivel'], ['name', 'Por nombre'], ...(pos ? [['near', 'Más cerca de mí']] : [])].map(([k, n]) => `<option value="${k}"${filt.sort === k ? ' selected' : ''}>${n}</option>`).join('')}</select></div><div class="filters"><select id="fyr" aria-label="Año"><option value="">Todos los años</option>${[...new Set(index.map(r => new Date(r.date).getFullYear()))].sort((a, b) => b - a).map(y => `<option${String(y) === filt.y ? ' selected' : ''}>${y}</option>`).join('')}</select><select id="fln" aria-label="Distancia">${LENS.map(([k, n]) => `<option value="${k}"${filt.len === k ? ' selected' : ''}>${n}</option>`).join('')}</select></div>` : ''}${index.some(isDone) && !index.every(isDone) ? `<div class="chips">${[['', 'Todas'], ['n', 'Por hacer'], ['y', 'Hechas']].map(([k, n]) => `<button data-d="${k}"${filt.done === k ? ' class="on"' : ''}>${n}${k ? ` <span>(${index.filter(r => isDone(r) === (k === 'y')).length})</span>` : ''}</button>`).join('')}</div>` : ''}<div id="items"></div>
    ${index.length ? '<div class="row"><button class="b" id="all">Copia de seguridad (GPX)</button></div>' : ''}`;
  wireTabs(); wireOuts($('#library')); $('#lrt').onclick = retos; $('#lhu').onclick = huella; $('#lgr').onclick = group; $('#lcm').onclick = comunidad; if ($('#lan')) $('#lan').onclick = () => yearStory(); $('#lgo').onclick = whereTo; $('#lout').onclick = listOuts; $('#mk').onclick = startPlan; $('#lpk').onclick = myPeaks; $('#lmd').onclick = showMedals; $('#imp').onclick = () => N.pickGpx();
  document.querySelectorAll('#library [data-d]').forEach(b => b.onclick = () => { filt.done = b.dataset.d; document.querySelectorAll('#library [data-d]').forEach(x => x.classList.toggle('on', x === b)); items(); });
  if (index.length <= MANY) { filt.q = filt.act = filt.y = filt.len = ''; filt.sort = 'date'; }
  else {
    $('#q').oninput = e => { filt.q = e.target.value; items(); };
    $('#fa').onchange = e => { filt.act = e.target.value; items(); };
    $('#fs').onchange = e => { filt.sort = e.target.value; items(); }; $('#fyr').onchange = e => { filt.y = e.target.value; items(); }; $('#fln').onchange = e => { filt.len = e.target.value; items(); };
  }
  if (index.length) {
    $('#all').onclick = () => { if (!N.shareGpx('El Montañero Ripolletense - todas mis rutas', Geo.toGpx(index.map(i => load(`r_${i.id}.json`, null)).filter(Boolean)))) toast('No se ha podido crear la copia'); };
  }
  items();
}
const plain = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const farOf = r => { const a = pos && startOf(r.id); return a ? Geo.dist(a, [pos.lat, pos.lon]) : 9e9; };
function items() {
  if (filt.act && !index.some(r => r.act === filt.act)) filt.act = '';
  if (!index.some(isDone) || index.every(isDone)) filt.done = '';
  const l = index.filter(r => (!filt.done || isDone(r) === (filt.done === 'y')) && (!filt.act || r.act === filt.act) && (!filt.y || String(new Date(r.date).getFullYear()) === filt.y) && inLen(r.stats.dist / 1000, filt.len) && plain(r.name).includes(plain(filt.q)))
    .sort({ date: (a, b) => b.date - a.date, dist: (a, b) => b.stats.dist - a.stats.dist, up: (a, b) => b.stats.up - a.stats.up, name: (a, b) => a.name.localeCompare(b.name, 'es', { numeric: true }), near: (a, b) => farOf(a) - farOf(b) }[filt.sort]);
  $('#items').innerHTML = l.map(r => `<button class="item" data-id="${r.id}"><svg class="thumb" viewBox="0 0 64 64"><path pathLength="1" d="${esc(r.shape)}"/></svg><div><strong>${esc(r.name)}</strong><span class="small mut">${isDone(r) ? `${esc(r.act)}, ${day(r.date)}` : `<b class="todo">Por hacer</b> ${esc(r.act)}`}</span><br><em>${km(r.stats.dist)} km</em>${r.stats.max != null ? `<em>+${num(r.stats.up)} m</em>` : ''}${r.stars ? `<em class="st" aria-label="${r.stars} de 5">★ ${r.stars}</em>` : ''}</div></button>`).join('')
    || `<div class="empty">${index.length ? 'Ninguna ruta coincide con la búsqueda.' : '<img src="mascota.webp" alt=""><div><h2>Todavía no hay rutas</h2><p>Graba la primera, importa un GPX que tengas o busca senderos desde el buscador del mapa.</p></div>'}</div>`;
  document.querySelectorAll('.item[data-id]').forEach(b => b.onclick = () => view(b.dataset.id));
}
function view(id) { endCut(); const r = load(`r_${id}.json`, null); if (!r) return toast('No se ha podido abrir la ruta'); vanOn = false; foundVans = null; drawVans(); accessLayer.clearLayers(); plan = null; found = null; openCrag = null; foundCrags = null; openRoute = r; setChase(false); go('map'); drawRoute(r); }

// ---------- Ficha de ruta ----------
function renderRoute() {
  if (!openRoute || tab !== 'map' || cutter) return; // otra busqueda pudo cerrar la ficha mientras escribias
  foundPins.clearLayers();
  const r = openRoute, s = r.stats || (r.stats = Geo.stats(r.pts)), el = s.max != null, est = !s.time;
  sheet.hidden = false; sheet.scrollTop = 0;
  sheet.innerHTML = `<div class="head"><div><h2>${esc(r.name)}</h2><span class="small mut">${esc([r.act, r.diff, r.temp ? '' : day(r.date)].filter(Boolean).join(', '))}</span></div>${r.temp ? '' : favBtn('r', r.id)}<button class="x" id="close" aria-label="Cerrar">${X}</button></div>
    <div class="nums">${cell(km(s.dist), 'km', 'Distancia')}${el ? cell('+' + num(s.up), 'm', 'Subida') + cell('−' + num(s.down), 'm', 'Bajada') : ''}${cell(hm(est ? Geo.estimate(s) : s.time), '', est ? 'Tiempo estimado' : 'Tiempo total')}${est ? '' : cell(hm(s.moving), '', 'En marcha')}${el ? cell(num(s.max), 'm', 'Altitud máxima') : ''}</div>
    <p class="small" style="margin:0">${esc(traits(r))}</p><div class="row">${r.temp ? '<button class="b" id="keep">Guardar</button>' : ''}<button class="b go" id="fol">Seguir ruta</button></div>
    ${el ? `<svg id="prof"></svg><div id="read">Desliza el dedo por el perfil</div><div class="leg">${SLOPE.map(s => `<span><i style="background:${s[1]}"></i>${s[2]}</span>`).join('')}</div><label class="chk sl"><input type="checkbox" id="slm"${settings.slopeLine ? ' checked' : ''}> Pintar estos colores en el mapa</label>${splits(r)}${climbBox(r)}` : '<div class="row"><button class="b" id="ele">Calcular desnivel</button></div>'}
    ${wayHtml(r)}<div id="alu"></div>${hrBox(r)}${blk('Antes de salir')}<div class="tiles">${tile('wea', 'El tiempo', 'Y a qué hora salir')}${tile('rway', 'Firme y cruces', r.way ? `${num(r.way.cues.length)} ${r.way.cues.length === 1 ? 'cruce dudoso' : 'cruces dudosos'}` : 'Senderos y giros')}${tile('gost', 'Cómo llegar', 'Al inicio de la ruta')}${tile('rbus', 'Transporte', 'Paradas en la salida')}${tile('rpoi', 'Agua y refugios', 'Por kilómetro')}${tile('off', 'Sin cobertura', 'Descargar el mapa')}${tile('tsal', 'Apuntar salida', 'Quedar con tu gente')}${tile('tpl', 'Avisar', 'Cuenta tu plan')}${zonesOf(r.pts).length ? tile('ralu', 'Aludes', 'Parte de hoy y mañana') : ''}</div>
    ${blk('Conócela mejor')}<div class="tiles">${tile('r3d', 'Verla en 3D', 'Con relieve de verdad')}${tile('play', 'Ver en marcha', 'El gallo la recorre')}${tile('pho', 'Fotos', 'Del recorrido')}${tile('ops0', 'Opiniones', r.stars ? stars(r.stars) : 'Comentarios y estado')}</div>
    ${blk(r.temp ? 'Compartir' : 'Compartir y cambiar')}<div class="tiles">${tile('share', 'Compartir', 'Archivo GPX')}${r.temp ? '' : tile('card', 'Imagen', 'Para Instagram') + tile('rcut', 'Retocar', 'Recortar o quitar') + tile('rjoin', 'Unir con otra', 'Varias etapas') + tile('rev', 'Al revés', 'Copia en sentido contrario')}</div>
    ${r.desc ? `<p style="white-space:pre-line;overflow-wrap:anywhere">${esc(r.desc)}</p>` : ''}${Sources.okUrl(r.link) ? '<div class="row"><button class="b" id="rlink">Abrir ficha original</button></div>' : ''}
    ${(r.wps || []).length ? `<h2 style="margin:18px 0 8px;font-size:18px">Puntos</h2>${r.wps.map((w, i) => `<button class="wp" data-w="${i}">${w.photo ? `<img src="${esc(N.read(w.photo))}" alt="">` : '<i></i>'}<span>${esc(w.name)}</span></button>`).join('')}` : ''}
    ${r.temp ? '' : condHtml(r.cond, 'Estado del camino')}
    ${r.temp ? '' : `<div class="row"><button class="b" id="dn">${isDone(r) ? 'Pasar a «Por hacer»' : 'Ya la he hecho'}</button></div><div class="row"><button class="b" id="edit">Editar</button><button class="b warn" id="del">Eliminar</button></div>`}`;
  $('#close').onclick = closeSheet;
  sheet.querySelectorAll('[data-w]').forEach(b => b.onclick = () => showWp(r.wps[b.dataset.w]));
  $('#fol').onclick = () => needGps(() => startFollow(r));
  if ($('#rlink')) $('#rlink').onclick = () => { N.openUri(r.link); };
  if ($('#slm')) $('#slm').onchange = e => { settings.slopeLine = e.target.checked; keep(); drawRoute(r, false); };
  $('#r3d').onclick = () => view3d(r); if ($('#ralu')) $('#ralu').onclick = () => aludes(r.name, r.pts); aluStrip(r); $('#play').onclick = () => playRoute(r); $('#ops0').onclick = () => opinions(r); $('#pho').onclick = () => routePhotos(r);
  if (!r.temp) wireFav(sheet, { src: 'r', ref: r.id, n: r.name, a: [r.pts[0][0], r.pts[0][1]] }); $('#rway').onclick = () => showWay(r); $('#rbus').onclick = () => transit(r); if (!r.temp) { $('#rcut').onclick = () => editTrack(r); $('#rjoin').onclick = () => mergeWith(r); } $('#rpoi').onclick = () => alongRoute(r); if (!r.temp) $('#card').onclick = () => routeCard(r);
  $('#gost').onclick = () => { const a = r.pts[0]; N.openUri(`geo:${a[0]},${a[1]}?q=${a[0]},${a[1]}`); };
  $('#wea').onclick = () => weather(r); $('#tsal').onclick = () => planRoute(r); $('#tpl').onclick = () => trip(r);
  if (!r.temp) $('#cadd').onclick = () => condAdd('route', c => { (r.cond = r.cond || []).push(c); D.close(); if (putRoute(r)) { renderRoute(); toast('Estado apuntado'); } });
  if (!el) $('#ele').onclick = async () => { $('#ele').disabled = true; toast('Calculando el desnivel…'); try { await addElevation(r); if (!r.temp) putRoute(r); if (openRoute === r && tab === 'map') renderRoute(); } catch { if ($('#ele')) $('#ele').disabled = false; toast('No se ha podido calcular. Comprueba la conexión.'); } };
  $('#share').onclick = () => shareRoute(r);
  $('#off').onclick = () => offline(r);
  if (r.temp) $('#keep').onclick = () => { delete r.temp; r.id = newId(); r.date = Date.now(); if (putRoute(r)) { renderRoute(); toast('Guardada en Mis rutas'); } };
  else {
    $('#dn').onclick = () => { r.done = !isDone(r); if (putRoute(r)) { const y = sheet.scrollTop; renderRoute(); sheet.scrollTop = y; toast(r.done ? 'Marcada como hecha' : 'Pasada a «Por hacer»'); } };
    $('#edit').onclick = () => form(r, 'Editar ruta', v => { Object.assign(r, v); if (putRoute(r)) renderRoute(); });
    $('#del').onclick = () => ask('¿Eliminar esta ruta?', `«${r.name}» y sus fotos se borrarán del móvil. No se puede deshacer.`, 'Eliminar', () => { if (follow && follow.r.id === r.id) stopFollow(); dropRoute(r); closeSheet(); go('lib'); toast('Ruta eliminada'); });
    $('#rev').onclick = () => { // sin horas: al reves no tendrian sentido
      const c = { ...bare(r), own: undefined, done: false, id: newId(), name: `${r.name} (al revés)`, date: Date.now(), wps: (r.wps || []).map(({ photo, ...w }) => w), pts: r.pts.slice().reverse().map(p => [p[0], p[1], p[2], null, p[4]]) };
      if (putRoute(c)) { view(c.id); toast('Creada una copia en sentido contrario'); }
    };
  }
  if (el) profile(r);
}
function profile(r) {
  const svg = $('#prof'), W = svg.clientWidth || 340, H = 130, b = 20, t = 12, lft = 40, cum = Geo.cumulative(r.pts), el = Geo.smooth(r.pts), tot = cum[cum.length - 1] || 1;
  let lo = r.stats.min, hi = r.stats.max; if (hi - lo < 60) { const m = (hi + lo) / 2; lo = m - 30; hi = m + 30; }
  const x = d => lft + d / tot * (W - lft - 6), y = e => t + (hi - e) / (hi - lo) * (H - t - b), step = Math.max(1, Math.floor(cum.length / 500));
  const pts = []; for (let i = 0; i < cum.length; i++) if (el[i] != null && (i % step === 0 || i === cum.length - 1)) pts.push(`${x(cum[i]).toFixed(1)} ${y(el[i]).toFixed(1)}`);
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const raw = tot / 4000, mag = 10 ** Math.floor(Math.log10(raw)), st = [1, 2, 5, 10].map(m => m * mag).find(v => v >= raw), tk = []; for (let k = 0; k * 1000 < tot * .96; k += st) tk.push(k);
  svg.innerHTML = [lo, (lo + hi) / 2, hi].map(e => `<path d="M${lft} ${y(e)}H${W - 6}" stroke="#d3bb8d" stroke-width="1"/><text x="${lft - 6}" y="${y(e) + 4}" text-anchor="end">${num(e)}</text>`).join('')
    + slopes(r.pts, cum, el).map(q => { let d = `M${x(cum[q.a]).toFixed(1)} ${H - b}`; const k = Math.max(1, Math.floor((q.b - q.a) / 12)); for (let i = q.a; i < q.b; i += k) if (el[i] != null) d += `L${x(cum[i]).toFixed(1)} ${y(el[i]).toFixed(1)}`; return `<path class="pf" d="${d}L${(x(cum[q.b]) + .4).toFixed(1)} ${y(el[q.b]).toFixed(1)}V${H - b}Z" fill="${slopeColor(q.g)}" stroke="none"/>`; }).join('') + `<path class="pl" pathLength="1" d="M${pts.join('L')}" stroke="#211d1a" stroke-width="3"/>`
    + tk.map(k => `<text x="${x(k * 1000)}" y="${H - 4}" text-anchor="${k ? 'middle' : 'start'}">${num(k, st < 1 ? 1 : 0)}${k ? '' : ' km'}</text>`).join('') + hereOnProfile(r, x, y, cum, el) + `<path id="cur" d="" stroke="#b3241a" stroke-width="1.5"/><image id="curg" href="mascota.webp" width="26" height="26" clip-path="circle(13px at 13px 13px)" hidden/>`;
  const mv = e => {
    const d = Math.max(0, Math.min(1, (e.clientX - svg.getBoundingClientRect().left - lft) / (W - lft - 6))) * tot;
    let i = cum.findIndex(c => c >= d); if (i < 0) i = cum.length - 1;
    const p = r.pts[i]; $('#cur').setAttribute('d', `M${x(cum[i])} ${t}V${H - b}`); if (el[i] != null) { const g = $('#curg'); g.removeAttribute('hidden'); g.style.transform = `translate(${Math.max(0, Math.min(W - 26, x(cum[i]) - 13)).toFixed(1)}px,${Math.max(0, y(el[i]) - 27).toFixed(1)}px)`; }
    $('#read').textContent = `Km ${km(cum[i])}${el[i] != null ? `, a ${num(el[i])} m` : ''}`; cursor.setLatLng([p[0], p[1]]).addTo(map);
  };
  svg.onpointerdown = e => { svg.setPointerCapture(e.pointerId); mv(e); }; svg.onpointermove = e => { if (e.buttons || e.pointerType === 'touch') mv(e); };
}
let dl = false;
function offline(r) {
  if (dl) return toast('Ya hay una descarga en marcha');
  const k = LAYERS[settings.layer].off ? settings.layer : 'base', l = LAYERS[k];
  let z = Math.min(17, l.max), t; do t = Geo.corridor(r.pts, 11, z); while (t.length * l.u.length > 1800 && --z > 13);
  const d3 = [...new Set(t.map(s => s.split('/').map(Number)).filter(s => s[0] <= 15).map(([q, x, y]) => MTH(q - 2, x >> 2, y >> 2)))]; // el relieve, para verla tambien en 3D
  if (t.length * l.u.length > 5000) return toast('La ruta es demasiado larga para descargarla entera');
  ask('Llevar el mapa sin cobertura', `Se descargará el mapa «${l.n}» de la zona: ${num(t.length * l.u.length)} imágenes, unos ${num(Math.max(1, t.length * l.u.length * .025 + d3.length * .15))} MB, con el relieve para verla en 3D. Solo cubre España. Mejor con wifi.`, 'Descargar', () => {
    dl = true;
    dlg(`<h2>Descargando mapa</h2><p id="dp">Empezando…</p><p class="small mut">Puedes seguir usando la app, pero no la cierres hasta que termine.</p><div class="row"><button class="b" id="stop">Cancelar</button><button class="b go" data-x>Ocultar</button></div>`);
    $('#stop').onclick = () => { N.cancelDownload(); D.close(); };
    panoSave([r.pts[Math.floor(r.pts.length / 2)][0], r.pts[Math.floor(r.pts.length / 2)][1]]); N.download(JSON.stringify(t.flatMap(s => l.u.map(u => tileUrl(u, ...s.split('/')))).concat(d3)));
  });
}

// ---------- Seguir una ruta ----------
function startFollow(r, silent) {
  follow = { r, cum: Geo.cumulative(r.pts), at: null };
  if (!silent) {
    if (!cmd('follow', followLoad(r))) { follow = null; return; }
    save('follow.json', bareOrig(r));
    openRoute = null; openCrag = null; cursor.remove(); go('map'); setChase(true); N.keepScreen(true);
  }
  drawRoute(r, false); renderFollow(); learnFollow(r);
}
function stopFollow() { cmd('stopFollow'); follow = null; N.delete('follow.json'); N.keepScreen(false); shown.clearLayers(); $('#follow').hidden = true; if (openRoute) drawRoute(openRoute, false); }
function renderFollow() {
  const f = $('#follow'); f.hidden = !follow; if (!follow) return;
  const tot = follow.cum[follow.cum.length - 1]; let a = 'Buscando GPS', b = follow.r.name, off = false, cue = '';
  if (fresh()) {
    const l = Geo.locate(follow.r.pts, follow.cum, [pos.lat, pos.lon], follow.at);
    off = l.d > 40 + (pos.acc || 0);
    if (off) { a = l.d > 1000 ? `A ${km(l.d)} km de la ruta` : `A ${num(l.d)} m de la ruta`; }
    else { follow.at = l.at; const q = tot - l.at, pg = l.at / tot; f.style.setProperty('--p', (pg * 100).toFixed(1) + '%'); if (pg > .3 && pg < .8) follow.mid = 1; else if (q < 30 && tot > 100 && follow.mid) { follow.mid = 0; flash('¡Has llegado!', follow.r.name); if (!document.hidden) confetti(); } a = q < 30 && tot > 100 ? 'Has llegado' : `Quedan ${km(q)} km`; const m = remaining(follow, l.at); b = q < 30 ? follow.r.name : `${m.ele ? `+${num(m.up)} m. ` : ''}Llegada sobre las ${hour(Date.now() + m.secs * 1000)}`;
      const n = nextCue(follow), u = climbNow(follow); cue = n && n.d <= 250 ? `${cueArrow(n.c[3])}${n.d < 20 ? 'Ahora, ' : `En ${num(Math.round(n.d / 10) * 10)} m, `}${n.c[3]}` : u && u.up >= 15 ? `Subida ${u.i + 1} de ${u.n}: +${num(u.up)} m en ${farTxt(u.d)}` : ''; }
  }
  f.classList.toggle('off', off);
  if (!f.firstChild) f.innerHTML = `<div><b></b><span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis"></span><em class="cue"></em></div><button class="x" aria-label="Dejar de seguir">${X}</button>`; // el boton no se rehace cada segundo: se perdian toques
  f.querySelector('b').textContent = a; f.querySelector('span').textContent = b; { const c = f.querySelector('.cue'); if (c.dataset.t !== cue) { c.dataset.t = cue; c.innerHTML = cue; } } f.querySelector('div').onclick = followInfo;
  f.querySelector('.x').onclick = () => ask('¿Dejar de seguir la ruta?', 'Si estás grabando, la grabación continúa.', 'Dejar de seguir', stopFollow);
}

// ---------- Senderos y rutas de todas las fuentes abiertas ----------
const KIND = { hiking: 'Senderismo', foot: 'Paseo', walking: 'Paseo', running: 'Trail running', mtb: 'BTT', bicycle: 'Bici de carretera', ski: 'Esquí de montaña', snowshoe: 'Raquetas', horse: 'Otra', via_ferrata: 'Vía ferrata' };
const SRC = { osm: 'OpenStreetMap', ign: 'IGN', c2c: 'Camptocamp' }, CREDIT = { osm: 'Trazado © colaboradores de OpenStreetMap', ign: 'Trazado © Instituto Geográfico Nacional y FEDME, CC BY 4.0' };
const GROUP = [['', 'Todo'], ['pie', 'A pie', ['Senderismo', 'Paseo', 'Trail running']], ['bici', 'Bici', ['BTT', 'Gravel', 'Bici de carretera']], ['alta', 'Alpinismo', ['Alpinismo']], ['fer', 'Ferratas', ['Vía ferrata']], ['nieve', 'Nieve', ['Esquí de montaña', 'Raquetas']], ['otra', 'Otras', ['Otra']]];
let httpId = 0; const waiting = {};
const rawGet = url => new Promise((ok, no) => { const id = ++httpId; waiting[id] = { raw: 1, ok: t => t || t === '' ? ok(t) : no(Error('red')), no }; N.post(id, url, '', ''); }); // respuesta tal cual, sin leerla como JSON
const post = (url, type, body) => new Promise((ok, no) => { const id = ++httpId; waiting[id] = { ok, no }; N.post(id, url, type, body); });
const overpass = async q => { const f = async h => { const r = await post(`https://${h}/api/interpreter`, 'application/x-www-form-urlencoded', 'data=' + encodeURIComponent(q)); if (!Array.isArray(r.elements) || (!r.elements.length && /error|timed? ?out/i.test(r.remark || ''))) throw Error('overpass'); return r.elements; }; try { return await f('overpass-api.de'); } catch { return f('overpass.kumi.systems'); } }; // suele ir cargado: hay uno de reserva
const openbeta = async q => { const r = await post('https://api.openbeta.io/', 'application/json', JSON.stringify({ query: q })); if (!r.data) throw Error('openbeta'); return r.data; };
const box = () => { const b = map.getBounds(); return [b.getSouth(), b.getWest(), b.getNorth(), b.getEast()].map(v => +v.toFixed(4)); };
const pages = async f => { const j = await get(f(0)), n = Math.min(300, j.total || 0), l = (j.documents || []).slice(); for (let k = 100; k < n; k += 100) l.push(...((await get(f(k))).documents || [])); return { documents: l }; };
const osmTrails = async b => osmItems(await overpass(`[out:json][timeout:30];(relation["type"="route"]["route"~"^(hiking|foot|walking|running|mtb|bicycle|ski|snowshoe|horse)$"](${b.join()});way["highway"="via_ferrata"]["name"](${b.join()}););out tags 500;`));
const osmItems = l => l.map(x => {
  const t = x.tags || {}, r = t.highway === 'via_ferrata' ? 'via_ferrata' : t.route, n = t.name || t.ref; if (!n || !KIND[r]) return null;
  return { key: `osm-${x.type || 'relation'}${x.id}`, src: 'osm', type: x.type || 'relation', id: x.id, act: KIND[r], kind: r === 'horse' ? 'A caballo' : KIND[r], ref: t.ref || t['via_ferrata_scale'] || '', name: n, km: parseFloat(String(t.distance || '').replace(',', '.')) || null, link: Sources.okUrl(t.website), desc: t.description || '' };
}).filter(Boolean);
const refKey = r => r.toUpperCase().replace(/[^A-Z0-9.]/g, '').replace(/([A-Z])0+(?=\d)/g, '$1');
// Primero lo oficial y numerado, luego lo que trae trazado y al final las fichas sin el
function sortFound(l) { const o = x => x.ref && /^(GR|PR|SL)/i.test(x.ref) ? 0 : x.src !== 'c2c' ? 1 : x.line ? 2 : 3; return l.sort((a, b) => o(a) - o(b) || `${o(a) ? '' : a.ref} ${a.name}`.localeCompare(`${o(b) ? '' : b.ref} ${b.name}`, 'es', { numeric: true })); }
// El mismo PR o SL suele estar en el IGN y en OpenStreetMap: se ensena uno y el otro queda de reserva
function joinFound(l) {
  const off = new Map(), out = [], keys = new Set(); l.forEach(x => { if (x.src === 'ign' && /^(PR|SL)/i.test(x.ref)) off.set(refKey(x.ref), x); });
  for (const x of l) { if (keys.has(x.key)) continue; keys.add(x.key); const o = x.src === 'osm' && /^(PR|SL)/i.test(x.ref) && off.get(refKey(x.ref)); if (o) o.alt = o.alt || x; else out.push(x); }
  return sortFound(out);
}
let foundLen = '', foundTitle = '', foundSort = 'ref', foundCat = '', foundQ = '', foundLate = null, foundMiss = [];
// Al abrirse la lista el mapa encoge: se ajusta para seguir viendo la zona buscada
function zoomIn(z) {
  if (map.getZoom() >= z) return true;
  if (map.getZoom() >= z - 3) { map.setZoom(z, { animate: false }); return true; }
  if (pos) { map.setView([pos.lat, pos.lon], z, { animate: false }); return true; }
  toast('Escribe antes un pueblo o una cima, o acerca el mapa a la zona'); return false;
}
const fitBox = (b, min) => { map.invalidateSize({ animate: false }); const B = L.latLngBounds([b[0], b[1]], [b[2], b[3]]), z = Math.min(map.getZoom(), map.getBoundsZoom(B)); setChase(false); map.setView(B.getCenter(), Math.max(min, map.getZoom() - 1, z), { animate: false }); };
async function findTrails() {
  if (!zoomIn(11)) return;
  toast('Buscando en todas las fuentes…'); const b = box(), Ls = Sources.ignLayers(b);
  const ign = Ls.length ? Promise.allSettled(Ls.map(l => get(Sources.ignList(l, b)).then(j => Sources.ignItems(l, j)))).then(r => { if (r.every(x => x.status === 'rejected')) throw 0; return r.flatMap(x => x.value || []); }) : Promise.resolve([]);
  const names = ['OpenStreetMap', 'el IGN', 'Camptocamp'], late = []; let mine2 = null;
  const r = await Sources.gather([osmTrails(b), ign, pages(k => Sources.c2cRoutes(b, k)).then(Sources.c2cItems)], 12000, (i, x) => {
    if (!mine2 || mine2 !== foundLate) return; foundMiss = foundMiss.filter(n => n !== names[i]); if (!x.ok) foundMiss.push(names[i] + ' no responde'); late.push(...x.v);
    if (tab === 'map' && found && !openRoute) lateBar();
  });
  if (r.every(x => x && !x.ok)) return toast('No se ha podido buscar. Comprueba la conexión y prueba otra vez.');
  if (!idleMap()) return;
  closeSheet(); found = joinFound(r.flatMap(x => x ? x.v : [])); foundCat = foundQ = foundTitle = ''; foundLate = mine2 = late; foundMiss = r.map((x, i) => !x ? names[i] : x.ok ? '' : names[i] + ' no responde').filter(Boolean);
  go('map'); if (found.length) fitBox(b, 11);
}
function lateBar() {
  const e = $('#late'); if (!e) return; const n = foundLate ? foundLate.length : 0, wait = foundMiss.filter(m => !/no responde/.test(m)), bad = foundMiss.filter(m => /no responde/.test(m));
  e.innerHTML = `${n ? `<button class="b go" id="addl">Añadir ${num(n)} más que acaban de llegar</button>` : ''}${wait.length ? `<p class="small mut">Falta por contestar: ${esc(wait.join(' y '))}.</p>` : ''}${bad.length ? `<p class="small mut">${esc(bad.join('. '))}: puede faltar información.</p>` : ''}`;
  if (n) $('#addl').onclick = () => { found = joinFound(found.flatMap(x => x.alt ? [x, x.alt] : [x]).concat(foundLate.splice(0))); renderFound(); };
}
function renderFound() {
  const cats = GROUP.filter(g => !g[0] || found.some(f => g[2].includes(f.act)));
  sheet.hidden = false; sheet.scrollTop = 0;
  sheet.innerHTML = `<div class="head"><div><h2>${found.length ? foundTitle ? `${foundTitle} ${num(found.length)} ${found.length === 1 ? 'ruta' : 'rutas'}` : `${num(found.length)} ${found.length === 1 ? 'ruta' : 'rutas'} en esta zona` : 'Sin rutas publicadas aquí'}</h2><span class="small mut">${found.length ? 'Toca una línea del mapa o un nombre de la lista' : 'Mueve el mapa y busca otra vez.'}</span></div><button class="x" id="close" aria-label="Cerrar">${X}</button></div><div id="late"></div>
    ${found.length > 12 ? `<input type="search" id="ftq" placeholder="Filtrar por nombre" aria-label="Filtrar por nombre" value="${esc(foundQ)}"><select id="fso" aria-label="Orden" style="margin-top:8px">${[['ref', 'Primero las oficiales'], ['near', 'Más cerca de mí'], ['short', 'Más cortas'], ['long', 'Más largas']].filter(o => o[0] !== 'near' || pos).map(([k, n]) => `<option value="${k}"${foundSort === k ? ' selected' : ''}>${n}</option>`).join('')}</select><select id="fkm" aria-label="Distancia" style="margin-top:8px">${LENS.map(([k, n]) => `<option value="${k}"${foundLen === k ? ' selected' : ''}>${n}</option>`).join('')}</select>` : ''}${cats.length > 2 ? `<div class="chips">${cats.map(g => `<button data-g="${g[0]}"${foundCat === g[0] ? ' class="on"' : ''}>${g[1]}${g[0] ? ` <span>(${found.filter(f => g[2].includes(f.act)).length})</span>` : ''}</button>`).join('')}</div>` : ''}<div id="flist"></div>
    ${found.length ? '<p class="small mut">Datos © colaboradores de OpenStreetMap, © Instituto Geográfico Nacional y FEDME (CC BY 4.0) y © autores de Camptocamp (CC BY-SA 3.0). Una ruta publicada puede estar cortada o cambiada: compruébalo antes de ir.</p>' : ''}`;
  $('#close').onclick = closeSheet; lateBar(); listFound();
  if ($('#fkm')) $('#fkm').onchange = e => { foundLen = e.target.value; listFound(); };
  if ($('#fso')) $('#fso').onchange = e => { foundSort = e.target.value; listFound(); };
  if ($('#ftq')) $('#ftq').oninput = e => { foundQ = e.target.value; listFound(); };
  sheet.querySelectorAll('[data-g]').forEach(b => b.onclick = () => { foundCat = b.dataset.g; sheet.querySelectorAll('[data-g]').forEach(x => x.classList.toggle('on', x === b)); listFound(); });
}
const FCOL = { 'BTT': '#37528c', 'Gravel': '#37528c', 'Bici de carretera': '#37528c', 'Esquí de montaña': '#1c638f', 'Raquetas': '#1c638f', 'Alpinismo': '#211d1a', 'Vía ferrata': '#6b6a37' };
function drawFound(l) {
  foundPins.clearLayers();
  for (const f of l) {
    const c = FCOL[f.act] || '#b3241a', tap = () => openFound(f);
    if (f.geo) { foundPins.addLayer(L.polyline(f.geo, { color: '#fcf3dc', weight: 7, opacity: .85, interactive: false })).addLayer(L.polyline(f.geo, { color: c, weight: 3.5, interactive: false })).addLayer(L.polyline(f.geo, { color: c, weight: 24, opacity: 0 }).on('click', tap)); }
    else if (f.lat != null) foundPins.addLayer(L.marker([f.lat, f.lon], { title: f.name, icon: L.divIcon({ className: '', html: `<div class="fdot"><i style="background:${c}"></i></div>`, iconSize: [36, 36] }) }).on('click', tap));
  }
}
function listFound() {
  const g = GROUP.find(x => x[0] === foundCat), l = found.filter(f => (found.length <= 12 || inLen(f.km, foundLen)) && (!foundCat || g[2].includes(f.act)) && plain(`${f.ref} ${f.name}`).includes(plain(foundQ.trim())));
  if (pos) l.forEach(f => { const P = f.geo ? f.geo.flat() : f.lat != null ? [[f.lat, f.lon]] : []; f.far = P.length ? Math.min(...P.map(q => Geo.dist([pos.lat, pos.lon], q))) : null; });
  const by = { near: f => f.far ?? 1e12, short: f => f.km || 1e12, long: f => -(f.km || 0) }[found.length > 12 ? foundSort : 'ref']; if (by && (foundSort !== 'near' || pos)) l.sort((a, b) => by(a) - by(b)); // lo que no se sabe, al final
  $('#flist').innerHTML = l.map((f, i) => `<button class="item" data-i="${i}"><span class="ref">${esc(f.ref || '·')}</span><div><strong>${esc(f.name)}</strong><span class="small mut">${esc([f.kind, f.km && `${num(f.km, 1)} km`, f.up && `+${num(f.up)} m`, f.far != null && (f.far < 150 ? 'pasa por donde estás' : `a ${num(f.far / 1000, 1)} km de ti`), f.src === 'c2c' && !f.line && 'ficha sin trazado', SRC[f.src]].filter(Boolean).join(', '))}</span></div></button>`).join('') || (found.length ? '<p class="mut">Ninguna coincide.</p>' : '');
  $('#flist').querySelectorAll('[data-i]').forEach(b => b.onclick = () => openFound(l[b.dataset.i], b)); drawFound(l);
}
async function openFound(f, b) {
  const here = found; if (!here) return; if (b) b.disabled = true; toast(f.src === 'c2c' && !f.line ? 'Cargando la ficha…' : 'Cargando el trazado…');
  try {
    let r; try { r = await loadFound(f); } catch (e) { if (!f.alt) throw e; r = await loadFound(f.alt); }
    if (!idleMap() || found !== here || openRoute) return; if (b) b.disabled = false;
    if (r.pts.length < 2) return noTrack(f, r);
    openRoute = { id: f.key, temp: true, name: [f.ref && f.src !== 'c2c' && !f.name.startsWith(f.ref) ? f.ref : '', f.name].filter(Boolean).join(' ').slice(0, 120), act: f.act, diff: '', desc: [r.desc, r.credit].filter(Boolean).join('\n\n'), link: f.link || undefined, date: Date.now(), pts: r.pts, wps: [] };
    setChase(false); renderRoute(); drawRoute(openRoute);
  } catch { if (b) b.disabled = false; if (found === here && found.solo) closeSheet(); if (found === here || !found) toast('No se ha podido cargar esta ruta'); }
}
async function loadFound(f) {
  if (f.src === 'c2c') return Sources.c2cRoute(await get(Sources.c2cDoc('routes', f.id)));
  let pts;
  if (f.src === 'ign') pts = Sources.ignPts(await get(Sources.ignGeom(f)));
  else {
    const e = (await overpass(`[out:json][timeout:30];${f.type}(${f.id});out geom;`))[0], g = l => l.filter(Boolean).map(g => [g.lat, g.lon]);
    pts = Geo.joinWays(e.geometry ? [g(e.geometry)] : (e.members || []).filter(m => m.type === 'way' && m.geometry && !/alternat|excursion|approach|connection/.test(m.role)).map(m => g(m.geometry)));
  }
  if (pts.length < 2) throw Error('sin trazado');
  return { pts, desc: f.desc || (f.src === 'ign' ? f.kind : ''), credit: CREDIT[f.src] };
}
function noTrack(f, r) {
  dlg(`<div class="head"><div><h2>${esc(f.name)}</h2><span class="small mut">${esc([f.kind, f.ref, f.up && `+${num(f.up)} m`].filter(Boolean).join(', '))}</span></div><button class="x" data-x aria-label="Cerrar">${X}</button></div><p class="rule">Nadie ha publicado el trazado: solo la descripción y un punto de referencia, que puede ser la cima y no la salida.</p>
    ${r.desc ? `<p style="white-space:pre-line;overflow-wrap:anywhere">${esc(r.desc)}</p>` : '<p class="mut">La ficha no tiene descripción.</p>'}<p class="small mut" style="overflow-wrap:anywhere">${esc(r.credit)}</p>
    <div class="row"><button class="b" id="nmap">Ver el punto</button><button class="b go" id="nlink">Abrir ficha</button></div>`);
  $('#nlink').onclick = () => { N.openUri(f.link); };
  $('#nmap').onclick = () => { D.close(); setChase(false); map.setView([f.lat, f.lon], 14, { animate: false }); shown.clearLayers(); shown.addLayer(L.marker([f.lat, f.lon], { icon: L.divIcon({ className: '', html: '<div class="poi pM">?</div>', iconSize: [26, 26] }) })); };
}

// ---------- Escalada y boulder ----------
let openCrag = null, foundCrags = null, libMode = 'routes', cragBand = '', cragSort = 'wall', cragQ = '';
const okPt = o => o && o.id && isFinite(o.lat) && isFinite(o.lon) && o.lat != null && o.lon != null;
let crags = load('crags.json', []); crags = (Array.isArray(crags) ? crags : []).filter(okPt).map(c => ({ ...c, name: String(c.name || 'Sector'), climbs: Array.isArray(c.climbs) ? c.climbs.filter(Boolean).map(v => ({ ...v, name: String(v.name || 'Sin nombre'), grade: String(v.grade || '') })) : [] }));
const cragPins = L.layerGroup().addTo(map), accessLayer = L.layerGroup().addTo(map);
const FACE = { N: 'Norte', NE: 'Noreste', E: 'Este', SE: 'Sureste', S: 'Sur', SW: 'Suroeste', W: 'Oeste', NW: 'Noroeste' };
const ROCK = { limestone: 'Caliza', granite: 'Granito', sandstone: 'Arenisca', conglomerate: 'Conglomerado', basalt: 'Basalto', gneiss: 'Gneis', quartzite: 'Cuarcita', schist: 'Esquisto', slate: 'Pizarra' };
const mine = id => crags.find(c => c.id === id);
const many = c => { const n = Math.max(c.climbs.length, c.count || 0), [a, b] = c.boulder ? ['bloque', 'bloques'] : ['vía', 'vías']; return n ? `${num(n)} ${n === 1 ? a : b}` : c.boulder ? 'Boulder' : 'Sin vías anotadas'; };
function saveCrag(c) { delete c.temp; c.climbs.forEach(v => { if (!v.id) v.id = newId(); }); crags = crags.filter(x => x.id !== c.id).concat(c); drawCrags(); return save('crags.json', crags); }
function drawCrags() {
  cragPins.clearLayers(); const seen = new Set();
  for (const c of crags.concat(foundCrags || [])) {
    if (seen.has(c.id)) continue; seen.add(c.id);
    cragPins.addLayer(L.marker([c.lat, c.lon], { title: c.name, icon: L.divIcon({ className: '', html: `<div class="crag${c.boulder ? ' bl' : ''}${openCrag && openCrag.id === c.id ? ' sel' : ''}"><svg viewBox="0 0 24 24">${c.boulder ? '<path d="M4 18 6 10l6-5 7 5 1 8z"/>' : '<path d="M6 20V9l5-5 7 4v12M11 20v-6"/>'}</svg></div><span class="lb">${esc(c.name)}</span>`, iconSize: [34, 34] }) }).on('click', () => plan ? planTap({ latlng: { lat: c.lat, lng: c.lon } }) : showCrag(mine(c.id) || c)));
  }
}
const cragSources = (b, ms) => Sources.gather([overpass(Climb.osmQuery(b.join())).then(Climb.fromOsm), openbeta(Climb.betaQuery(b)).then(d => Climb.fromBeta(d.cragsWithin)), Promise.all([pages(k => Sources.c2cWalls(b, k)), pages(k => Sources.c2cClimbs(b, k))]).then(([w, v]) => Sources.c2cCrags(w.documents, v.documents))], ms);
const joinCrags = r => { const [o, t, k] = r.map(x => x ? x.v : []); return Sources.addCrags(Climb.merge(o, t), k); };
const cragsIn = async (b, ms) => { const r = await cragSources(b, ms); if (r.every(x => x && !x.ok)) throw Error('sectores'); return joinCrags(r); };
async function findCrags() {
  if (!zoomIn(10)) return;
  toast('Buscando sectores…'); const b = box();
  const r = await cragSources(b, 25000);
  const dead = r.every(x => x && !x.ok), inBook = ESCUELAS.filter(e => e[4] >= b[0] && e[4] <= b[2] && e[5] >= b[1] && e[5] <= b[3]).map(e => bookCrag(e[0]));
  if (dead && !inBook.length) return toast('No se ha podido buscar. Comprueba la conexión y prueba otra vez.');
  if (!idleMap()) return;
  const m = map.getCenter(), l = dead ? inBook : joinCrags(r);
  closeSheet(); foundCrags = l.sort((x, y) => Geo.dist([m.lat, m.lng], [x.lat, x.lon]) - Geo.dist([m.lat, m.lng], [y.lat, y.lon]));
  drawCrags(); go('map'); if (l.length) fitBox(b, 10);
  const bad = ['OpenStreetMap', 'OpenBeta', 'Camptocamp'].filter((_, i) => !r[i] || !r[i].ok); if (bad.length) toast(`${bad.join(' y ')} no ${bad.length === 1 ? 'responde' : 'responden'}: puede faltar información`);
}
const cragRow = (c, a) => `<button class="item" ${a}><span class="ref">${c.boulder ? 'Bloque' : 'Vías'}</span><div><strong>${esc(c.name)}</strong><span class="small mut">${esc([c.parent, many(c)].filter(Boolean).join(', '))}</span></div></button>`;
function renderFoundCrags() {
  drawCrags(); sheet.hidden = false; sheet.scrollTop = 0; const l = foundCrags;
  sheet.innerHTML = `<div class="head"><div><h2>${l.length ? `${num(l.length)} ${l.length === 1 ? 'sector' : 'sectores'} en esta zona` : 'No hay sectores registrados aquí'}</h2><span class="small mut">${l.length ? 'Datos de OpenStreetMap, OpenBeta y Camptocamp' : 'Puedes añadir el tuyo con lo que sepas.'}</span></div><button class="x" id="close" aria-label="Cerrar">${X}</button></div>
    ${l.slice(0, 200).map((c, i) => cragRow(c, `data-i="${i}"`)).join('')}<div class="row"><button class="b" id="add">Añadir un sector mío</button></div>`;
  $('#close').onclick = closeSheet; $('#add').onclick = () => editCrag();
  sheet.querySelectorAll('[data-i]').forEach(b => b.onclick = () => showCrag(mine(l[b.dataset.i].id) || l[b.dataset.i]));
}
async function showCrag(c) {
  vanOn = false; foundVans = null; drawVans();
  plan = null; found = null; openRoute = null; cursor.remove(); if (!follow) shown.clearLayers();
  if (!mine(c.id)) c.temp = true;
  openCrag = c; cragBand = ''; setChase(false); size(''); go('map'); sheet.scrollTop = 0; drawCrags(); drawAccess(c); map.invalidateSize({ animate: false }); map.setView([c.lat, c.lon], Math.max(map.getZoom(), 15), { animate: false });
  const redraw = () => { if (mine(c.id)) saveCrag(c); if (openCrag === c && tab === 'map') renderCrag(); };
  if (c.uuid && !c.climbs.length && c.count) {
    toast('Cargando las vías…');
    try { const a = (await openbeta(Climb.betaDetail(c.uuid))).area; if (!c.climbs.length) c.climbs = Climb.betaClimbs(a.climbs).concat(c.later || []); delete c.later; c.note = c.note || a.content?.description || ''; redraw(); }
    catch { toast('No se han podido cargar las vías de este sector'); if (c.later && !c.climbs.length) { c.climbs = c.later; delete c.later; redraw(); } }
  }
  if (c.c2c && !(c.note || '').includes('camptocamp.org/waypoints/')) try { Sources.addVias(c, Sources.wallInfo(c, await get(Sources.c2cDoc('waypoints', c.c2c)))); redraw(); } catch { /* el resto de la ficha ya esta en pantalla */ }

}
function addVias(c) {
  dlg(`<h2>Añadir ${c.boulder ? 'bloques' : 'vías'}</h2><p class="small">Una por línea, separando con punto y coma: nombre; grado; metros; chapas. Solo el nombre es obligatorio.</p><textarea id="vl" style="min-height:170px" aria-label="Lista de vías" placeholder="${c.boulder ? 'La panza; 6B+' : 'Placa del pino; 6a+; 25; 11'}"></textarea><div class="row"><button class="b" data-x>Cancelar</button><button class="b go" id="ok">Añadir</button></div>`);
  $('#ok').onclick = () => { const l = Climb.parseList($('#vl').value, c.boulder); if (!l.length) return toast('Escribe al menos un nombre'); c.climbs.push(...l); D.close(); if (saveCrag(c)) { renderCrag(); toast(l.length === 1 ? 'Añadida' : `${l.length} añadidas`); } };
}
const libTabs = () => `<button id="cfg" aria-label="Ajustes"><svg viewBox="0 0 24 24"><path d="M4 7h9M17 7h3M4 12h3M11 12h9M4 17h11M19 17h1"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="17" r="2"/></svg></button><div class="seg"><button data-m="routes"${libMode === 'routes' ? ' class="on"' : ''}>Rutas</button><button data-m="climb"${libMode === 'climb' ? ' class="on"' : ''}>Escalada</button><button data-m="fer"${libMode === 'fer' ? ' class="on"' : ''}>Ferratas</button><button data-m="van"${libMode === 'van' ? ' class="on"' : ''}>Furgo</button></div>`;
const wireTabs = () => { $('#cfg').onclick = setup; document.querySelectorAll('[data-m]').forEach(b => b.onclick = () => { libMode = b.dataset.m; renderLib(); }); };
// ---------- Lo que llama Android ----------
window.App = {
  location(p) {
    if (p.age != null) { const t = Date.now() - p.age; skew = p.t - t; if (Math.abs(skew) < 3000) skew = 0; p.t = t; } // la edad la dice el sistema: vale aunque el reloj del movil vaya mal
    pos = p; const q = [p.lat, p.lon];
    if (!me) { halo = L.circle(q, { radius: p.acc, color: '#1769d2', weight: 1, fillOpacity: .1, interactive: false }).addTo(map); me = L.marker(q, { icon: L.divIcon({ className: '', html: '<div class="me"></div>', iconSize: [20, 20] }), interactive: false, zIndexOffset: 1000 }).addTo(map); }
    halo.setLatLng(q).setRadius(p.acc); me.setLatLng(q); me.setOpacity(fresh() ? 1 : .45);
    pointer();
    if (chase) map.getZoom() < 14 ? map.setView(q, 15) : map.panTo(q);
    if (follow) renderFollow();
    if ($('#sosbox') && D.open) sosBox();
  },
  heading(h) { head = h; pointer(); },
  restore, update, updateState, backedUp(ok) { if (!ok) toast('No se ha podido hacer la copia. ¿Queda espacio en el móvil?'); },
  permission(ok) {
    const f = afterPerm; afterPerm = null;
    if (ok) return f && needGps(f);
    ask('Falta el permiso de ubicación', 'Sin la ubicación precisa no se puede grabar ni seguir rutas. Puedes darlo en los ajustes de la app.', 'Abrir ajustes', () => N.openSettings('app'));
  },
  incoming() { // pueden llegar varios archivos a la vez
    let id, n = 0, bad = 0, json = 0;
    for (let s; (s = N.takeGpx());) {
      if (/^\uFEFF?\s*\{/.test(s)) { let j = null; try { j = JSON.parse(s.replace(/^\uFEFF/, '')); } catch { } if (j && j.comunidad) incomingComu(j); else if (j && j.sitios) importVans(j); else importCrags(s); json = 1; if (D.open) { D.addEventListener('close', () => setTimeout(() => App.incoming()), { once: true }); break; } continue; } // si pregunta algo, los demas archivos esperan
      let l = []; try { l = Geo.parseGpx(s); } catch { }
      if (!l.length) { bad++; continue; }
      for (const r of l) { const x = { id: newId(), name: (r.name || 'Ruta importada').slice(0, 120), act: 'Senderismo', diff: 'Moderada', desc: r.desc, date: r.pts[0][3] || Date.now(), pts: r.pts, wps: r.wps }; if (!putRoute(x)) return; id = x.id; n++; }
    }
    if (!n) { if (bad) toast(bad === 1 ? 'Ese archivo no es un GPX con una ruta' : 'Ninguno de los archivos es un GPX con una ruta'); return; }
    if (json) return toast(n === 1 ? 'Ruta importada' : `${n} rutas importadas`);
    if (D.open) D.close();
    if (n === 1) view(id); else { libMode = 'routes'; go('lib'); }
    toast((n === 1 ? 'Ruta importada' : `${n} rutas importadas`) + (bad ? `. ${bad} ${bad === 1 ? 'archivo no se ha podido leer' : 'archivos no se han podido leer'}` : ''));
  },
  progress(n, t) { const p = $('#dp'); if (p) p.textContent = `${num(n)} de ${num(t)} imágenes`; },
  downloaded(ok, bad, cancel) { dl = false; if ($('#dp') && D.open) D.close(); toast(cancel ? 'Descarga cancelada' : bad ? `Mapa descargado, faltan ${num(bad)} imágenes. Repite la descarga para completarlo.` : 'Mapa listo para usar sin cobertura'); },
  resume() { poll(); autoUpdate(); },
  http(id) { const w = waiting[id]; delete waiting[id]; const t = N.takeHttp(id); if (!w) return; if (w.raw) return w.ok(t); try { w.ok(JSON.parse(t)); } catch (e) { w.no(e); } },
  look(az, pt, rl) { panoLook = [az, pt, rl]; }, pulse(o) { pulseEvent(o); },
  back() { if (D.open) D.close(); else if (fullClose) fullClose(); else if (cutter && tab === 'map') leaveCut(); else if (tour) { stopTour(); size(''); } else if (topoOpen) closeTopo(); else if (plan && tab === 'map') $('#close').click(); else if (vanOn && tab === 'map') closeSheet(); else if (tab === 'map' && openCrag && foundCrags) { openCrag = null; renderFoundCrags(); } else if (tab === 'map' && (openCrag || foundCrags)) closeSheet(); else if (tab === 'map' && (openRoute || found)) { const o = openRoute; if (o && o.temp && found && !found.solo) { openRoute = null; if (follow) drawRoute(follow.r, false); else shown.clearLayers(); cursor.remove(); renderFound(); } else closeSheet(); } else if (tab === 'map' && openPlace) closeSheet(); else if (tab !== 'map') go('map'); else return false; return true; },
};
