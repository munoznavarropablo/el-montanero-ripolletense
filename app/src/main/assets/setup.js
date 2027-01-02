'use strict';
// Ajustes, comprobacion del movil, informe de errores y copia completa
const xiaomi = s => /xiaomi|redmi|poco/i.test(s.maker || '');
const phone = () => { try { return JSON.parse(N.status()); } catch { return {}; } };
function report() {
  const s = phone(), e = errorLog.list(), c = N.crash();
  return [`El Montañero Ripolletense ${s.version}`, `${s.maker} ${s.model}, Android API ${s.sdk}, WebView ${s.webview}`,
    `ubicación ${s.loc}, GPS ${s.gps}, avisos ${s.notif}, batería sin límite ${s.battery}, brújula ${s.compass}`, `libre ${s.free} MB, datos ${(s.data || 0).toFixed(1)} MB, rutas ${index.length}, sectores ${crags.length}, sitios ${vans.length}`,
    c && `\nCierre de la app:\n${c}`, e.length && `\nErrores:\n${e.map(x => `${x.t} ${x.m}`).join('\n')}`].filter(Boolean).join('\n');
}
function setup() {
  const s = phone(), row = (ok, t, d, b) => `<div class="ck ${ok ? 'ok' : 'no'}"><i>${ok ? '✓' : '!'}</i><div><b>${t}</b><span>${d}</span></div>${b && !ok ? `<button class="b" data-s="${b}">Arreglar</button>` : ''}</div>`, bad = errorLog.list().length || N.crash();
  dlg(`<div class="head"><div><h2>Ajustes</h2><span class="small mut">Versión ${esc(s.version)}</span></div><button class="x" data-x aria-label="Cerrar">${X}</button></div>
    <label class="chk"><input type="checkbox" id="sNight"${settings.night ? ' checked' : ''}> Modo noche</label><label class="chk"><input type="checkbox" id="sVoice"${settings.voice ? ' checked' : ''}> Avisos por voz</label><label class="chk"><input type="checkbox" id="sAnim"${settings.calm ? '' : ' checked'}> Animaciones y efectos</label>
    <div class="row" style="margin-top:0"><button class="b" id="sSnd">Sonidos</button></div>
    <h2 class="sub">¿Está listo para grabar?</h2>
    ${row(s.loc, 'Ubicación precisa', s.loc ? 'Permitida' : 'Sin ella no se puede grabar', 'loc')}${row(s.gps, 'GPS', s.gps ? 'Encendido' : 'Está apagado', 'gps')}${row(s.notif, 'Avisos', s.notif ? 'Permitidos' : 'No verás si te desvías de la ruta', 'notif')}${row(s.battery, 'Batería sin restricciones', s.battery ? 'Puede grabar con la pantalla apagada' : 'Android podría cortar la grabación', 'battery')}${s.saver ? row(false, 'Ahorro de batería del móvil', 'Está puesto: puede cortar el GPS con la pantalla apagada. Quítalo antes de salir.', '') : ''}
    ${xiaomi(s) ? '<div class="ck"><i>?</i><div><b>Inicio automático</b><span>Tu móvil es Xiaomi: actívalo para que no cierre la app. No puedo comprobar si ya lo está.</span></div><button class="b" data-s="autostart">Abrir</button></div>' : ''}
    <div id="net"></div><div class="row"><button class="b" id="sNet">Probar mapas y servicios</button></div>
    <div class="row"><button class="b" id="sUpd">Buscar versión nueva</button></div><h2 class="sub">Copia de seguridad</h2><p class="small">Un solo archivo con tus rutas, fotos, sectores, croquis, diario y sitios. Guárdalo fuera del móvil, por ejemplo en Drive.</p><div class="row"><button class="b go" id="sBak">Hacer copia</button><button class="b" id="sRes">Restaurar</button></div>
    <h2 class="sub">Si algo falla</h2><p class="small">${bad ? 'Hay errores guardados. Envía el informe para poder corregirlos.' : 'No hay errores guardados.'} El informe lleva el modelo del móvil y los errores, no tus rutas ni tu posición.</p><div class="row"><button class="b" id="sRep">Enviar informe</button>${bad ? '<button class="b" id="sClr">Borrar errores</button>' : ''}</div>`);
  const on = bindIn(D);
  $('#sNight').onchange = e => { settings.night = e.target.checked; keep(); nightFx(e.target); }; $('#sAnim').onchange = e => { settings.calm = !e.target.checked; keep(); setCalm(); }; $('#sVoice').onchange = e => { settings.voice = e.target.checked; keep(); N.setVoice(settings.voice); };
  D.querySelectorAll('[data-s]').forEach(b => b.onclick = () => { const k = b.dataset.s; if (k === 'loc') { afterPerm = setup; N.askLocation(); } else N.openSettings(k); });
  on('sSnd', soundSetup); on('sUpd', () => { toast('Comprobando…'); N.checkUpdate(true); }); on('sNet', testNet); on('sBak', () => { toast('Preparando la copia…'); N.backup(`El Montañero Ripolletense ${ymd()}`); }); on('sRes', () => N.pickGpx());
  on('sRep', () => N.shareText(report())); on('sClr', () => { errorLog.clear(); N.clearCrash(); setup(); });
}
async function testNet() {
  const box = $('#net'), b = $('#sNet'); if (!box) return; b.disabled = true; box.innerHTML = '<p class="mut">Probando…</p>';
  const img = u => new Promise((ok, no) => { const i = new Image(), t = setTimeout(no, 20000); i.onload = () => { clearTimeout(t); i.naturalWidth > 1 ? ok() : no(); }; i.onerror = () => { clearTimeout(t); no(); }; i.src = u; });
  const c = map.getCenter(), z = 9 + Math.floor(Math.random() * 6), n = 2 ** z, x = Math.floor((1.2 + Math.random() + 180) / 360 * n), la = (41.4 + Math.random() * .8) * Math.PI / 180, y = Math.floor((1 - Math.asinh(Math.tan(la)) / Math.PI) / 2 * n); // una zona al azar, para no leerla de la cache
  const T = [['Mapa del IGN', () => img(tileUrl(LAYERS.base.u[0], z, x, y))], ['Mapa de senderos', () => img(tileUrl(LAYERS.sendas.u[0], z, x, y))], ['Tiempo y altitud', async () => { if (!(await get('https://api.open-meteo.com/v1/elevation?latitude=41.64&longitude=2.018')).elevation) throw 0; }],
    ['Trazado por caminos', () => leg([41.63, 2.0068], [41.6413, 2.018], 'hike')], ['Buscador de lugares', async () => { if (!(await get('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=Ripollet')).length) throw 0; }], ['Senderos, furgo y puntos', () => overpass('[out:json][timeout:20];node(1);out;')],
    ['Senderos oficiales (IGN)', async () => { if (!(await get('https://nco.ign.es/server/rest/services/nco/GR/MapServer/1/query?objectIds=1478&outFields=nombre&returnGeometry=false&f=json')).features) throw 0; }], ['Rutas de montaña (Camptocamp)', async () => { if (!(await get(Sources.c2cWalls([42.1, 1.9, 42.5, 2.6]))).documents) throw 0; }], ['Fotos (Wikimedia)', async () => { if (!(await get('https://commons.wikimedia.org/w/api.php?action=query&format=json&meta=siteinfo')).query) throw 0; }], ['Refugios (Refuges.info)', async () => { if (!(await get(Sources.huts([42.35, 2.1, 42.4, 2.2]))).features) throw 0; }]];
  const r = await Promise.allSettled(T.map(t => t[1]())); if (!box.isConnected) return; b.disabled = false;
  box.innerHTML = T.map((t, i) => { const ok = r[i].status === 'fulfilled'; return `<div class="ck ${ok ? 'ok' : 'no'}"><i>${ok ? '✓' : '!'}</i><div><b>${t[0]}</b><span>${ok ? 'Funciona' : 'No responde ahora mismo'}</span></div></div>`; }).join('') + (r.every(x => x.status === 'rejected') ? '<p>Nada responde: comprueba que tienes conexión.</p>' : '');
}
function night() { document.body.classList.toggle('night', !!settings.night); N.bars(!!settings.night); }

// Lo ultimo guardado en el movil gana en ajustes; en sectores y sitios, la copia sustituye a los que coinciden y el resto se queda
function restore(n) {
  const rd = (f, d) => { try { return JSON.parse(N.readRestore(f)) || d; } catch { return d; } };
  if (!n) { N.dropRestore(); return toast('Ese zip no es una copia de esta app'); }
  const c = rd('crags.json', []), v = rd('vans.json', []);
  ask('¿Restaurar esta copia?', `Trae ${n} archivos, con ${c.length} ${c.length === 1 ? 'sector' : 'sectores'} y ${v.length} ${v.length === 1 ? 'sitio' : 'sitios'}. Lo que coincida con lo que ya tienes se sustituye; lo demás no se toca.`, 'Restaurar', () => {
    const join = (a, b) => a.filter(x => !b.some(y => y.id === x.id)).concat(b), k = rd('kit.json', null);
    if (!save('crags.json', join(crags, c)) || !save('vans.json', join(vans, v)) || !save('cimas.json', join(cimas, rd('cimas.json', []))) || !save('misferratas.json', join(ferr, rd('misferratas.json', []))) || !save('salidas.json', join(outs, rd('salidas.json', []))) || !save('rocodromo.json', join(gym, rd('rocodromo.json', [])))) return N.dropRestore();
    if (k) save('kit.json', k);
    const bad = N.applyRestore(); if (bad) return toast(`No se han podido recuperar ${bad} archivos`);
    location.reload();
  });
  D.querySelector('[data-x]').onclick = () => { D.close(); N.dropRestore(); };
}

// Parciales por kilometro
function splits(r) {
  if (!r.stats.time) return ''; const c = Geo.cumulative(r.pts), el = Geo.smooth(r.pts), o = []; let a = 0, t = 0, up = 0, ref = null;
  for (let i = 0; i < c.length; i++) {
    if (i && r.pts[i][4] === r.pts[i - 1][4] && r.pts[i][3] && r.pts[i - 1][3]) { const dt = (r.pts[i][3] - r.pts[i - 1][3]) / 1000, d = c[i] - c[i - 1]; if (dt > 0 && d / dt > .3) t += dt; }
    if (el[i] != null) { if (ref == null) ref = el[i]; else if (Math.abs(el[i] - ref) >= 5) { if (el[i] > ref) up += el[i] - ref; ref = el[i]; } }
    if (c[i] - c[a] >= 1000 || (i === c.length - 1 && c[i] - c[a] > 100)) { o.push({ d: c[i] - c[a], t, up }); a = i; t = 0; up = 0; }
  }
  if (o.length < 2) return ''; const pace = x => x.t / (x.d / 1000), mx = Math.max(...o.map(pace)), bici = /BTT|bici|gravel/i.test(r.act), vel = x => x.t ? x.d / x.t : 0;
  return `<details><summary>Kilómetro a kilómetro</summary><div class="pyr">${o.slice(0, 200).map((x, i) => `<div><b>${x.d < 950 ? num(x.d / 1000, 1) : i + 1}</b><i style="width:${Math.max(4, (bici ? vel(x) / (Math.max(...o.map(vel)) || 1) : pace(x) / (mx || 1)) * 40)}%;background:var(--mark)"></i>${bici ? `${num(vel(x) * 3.6, 1)} km/h` : `${clock(pace(x)).replace(/^0:/, '')} min`}${x.up >= 5 ? `<span class="mut small">+${num(x.up)} m</span>` : ''}</div>`).join('')}</div></details>`;
}
// Volver sobre los propios pasos sin parar de grabar
function goBack() {
  if (rec.pts.length < 5) return toast('Aún no hay recorrido para volver');
  ask('¿Volver por donde has venido?', 'La app te guiará por tu propio recorrido hasta el inicio. La grabación continúa.', 'Volver', () => needGps(() => startFollow({ id: 'vuelta', name: 'Vuelta al inicio', act: '', diff: '', desc: '', date: Date.now(), wps: [], pts: rec.pts.slice().reverse().map(p => [p[0], p[1], p[2], null, 0]) })));
}

// ---- Versiones nuevas ----
let updating = false, looked = 0;
const busy = () => rec.state.meta || follow || plan || D.open; // en plena salida o con un cuadro abierto
function autoUpdate() { // al entrar en la app y al volver a ella
  if (Date.now() - looked < 12e4 || busy()) return;
  looked = Date.now(); setTimeout(() => N.checkUpdate(false), 1500);
}
function update(u, manual) { // objeto: hay version; null: al dia; false: no se pudo mirar
  if (u !== false) { settings.checked = Date.now(); keep(); } else looked = 0; // sin cobertura: se mira en la proxima entrada
  if (!u) { if (manual) toast(u === null ? 'Tienes la última versión' : 'No se ha podido comprobar. Mira la conexión.'); return; }
  if (!manual && settings.skip === u.code && Date.now() - (settings.skipAt || 0) < 864e5) return; // dijo «Ahora no» hoy
  if (!manual && busy()) { looked = 0; return; }
  dlg(`<h2>Hay una versión nueva</h2><p><b>${esc(u.name)}</b>${u.size ? `, ${num(u.size / 1048576, 1)} MB` : ''}</p><p style="white-space:pre-line;overflow-wrap:anywhere">${esc(u.notes || '')}</p><p class="small mut">Tus rutas, sectores y sitios se conservan.</p>
    <div class="row"><button class="b" id="uNo">Ahora no</button><button class="b go" id="uYes">Actualizar</button></div>`);
  $('#uNo').onclick = () => { settings.skip = u.code; settings.skipAt = Date.now(); keep(); D.close(); };
  $('#uYes').onclick = () => {
    if (rec.state.meta) return toast('Termina antes la grabación');
    if (updating) return; updating = true; $('#uYes').disabled = true; $('#uYes').textContent = 'Descargando…'; N.installUpdate(String(u.sha256 || ''));
  };
}
function updateState(s) {
  if (s === 'sig') { updating = false; return dlg(`<h2>No se puede instalar encima</h2><p>Esta versión lleva otra firma y Android no deja actualizar. No desinstales la app todavía.</p><p>Haz una copia de seguridad en Ajustes y guárdala fuera del móvil. Después desinstala, instala la nueva y restaura la copia.</p><div class="row"><button class="b go" data-x>Entendido</button></div>`); }
  updating = false; const b = $('#uYes'); if (b) { b.disabled = false; b.textContent = 'Actualizar'; }
  toast({ perm: 'Permite instalar desde esta app, vuelve y pulsa Actualizar', ok: 'Confirma la instalación', error: 'No se ha podido descargar. Prueba otra vez con buena conexión.' }[s]);
}
