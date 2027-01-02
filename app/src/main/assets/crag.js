'use strict';
// Todo lo de un sector: ficha, croquis, acceso, sol y tiempo, material, vias largas, cierres y diario
const STYLES = { os: 'A vista', fl: 'Flash', rp: 'Encadenada', tr: 'En polea', no: 'Intento' };
const clean = s => ['os', 'fl', 'rp'].includes(s);
const ymd = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dayMonth = md => new Date(`2024-${md}T12:00`).toLocaleDateString('es-ES', { day: 'numeric', month: 'long' });
const bandColor = g => ({ 5: '#7f8240', 6: '#e9a52b', 7: '#d9641e', 8: '#a51d14' })[Climb.band(g)] || '#f4e4c1';
const bindIn = root => (i, f) => { const b = root.querySelector('#' + i); if (b) b.onclick = f; };

// ---- Equivalencias (orientativas) ----
const FR = '5a 5.7 V+|5b 5.8 VI-|5c 5.9 VI|6a 5.10a VI+|6a+ 5.10b VII-|6b 5.10c VII|6b+ 5.10d VII+|6c 5.11b VIII-|6c+ 5.11c VIII-|7a 5.11d VIII|7a+ 5.12a VIII+|7b 5.12b VIII+|7b+ 5.12c IX-|7c 5.12d IX|7c+ 5.13a IX+|8a 5.13b IX+|8a+ 5.13c X-|8b 5.13d X|8b+ 5.14a X+|8c 5.14b X+|8c+ 5.14c XI-|9a 5.14d XI'.split('|').map(x => x.split(' '));
const FB = '5 V1|5+ V2|6a V3|6a+ V3|6b V4|6b+ V4|6c V5|6c+ V5|7a V6|7a+ V7|7b V8|7b+ V8|7c V9|7c+ V10|8a V11|8a+ V12|8b V13|8b+ V14|8c V15|8c+ V16|9a V17'.split('|').map(x => x.split(' '));
function convert(g, boulder) { const k = String(g || '').trim().toLowerCase(), r = (boulder ? FB : FR).find(x => x[0] === k); return r ? r.slice(1).map((v, i) => `${v} ${boulder ? '' : i ? 'UIAA' : 'YDS'}`.trim()).join(', ') : ''; }

// ---- Sol en la pared: posicion solar (NOAA simplificada), pared vertical y sin contar montanas de alrededor ----
const AZ = { N: 0, NE: 45, E: 90, SE: 135, S: 180, SW: 225, W: 270, NW: 315 };
function sunAt(t, lat, lon) {
  const R = Math.PI / 180, d = t / 864e5 + 2440587.5 - 2451545, g = (357.529 + .98560028 * d) * R, q = 280.459 + .98564736 * d, l = (q + 1.915 * Math.sin(g) + .02 * Math.sin(2 * g)) * R, e = (23.439 - 36e-8 * d) * R;
  const ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)), dec = Math.asin(Math.sin(e) * Math.sin(l)), h = ((18.697374558 + 24.06570982441908 * d) * 15 + lon) * R - ra, la = lat * R;
  return { alt: Math.asin(Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(h)) / R, az: (Math.atan2(-Math.sin(h), Math.tan(dec) * Math.cos(la) - Math.sin(la) * Math.cos(h)) / R + 360) % 360 };
}
function sunOnWall(date, lat, lon, face) {
  const f = String(face || '').split(/[;,]\s*/).map(x => AZ[x]).filter(x => x != null); if (!f.length) return null;
  const s = new Date(date); s.setHours(0, 0, 0, 0); const out = []; let a = null;
  for (let m = 0; m <= 1440; m += 5) {
    const t = +s + m * 6e4, p = sunAt(t, lat, lon), on = p.alt > 0 && f.some(x => Math.abs((p.az - x + 540) % 360 - 180) < 88);
    if (on && a == null) a = t; if (!on && a != null) { if (t - a > 15 * 6e4) out.push([a, t]); a = null; }
  }
  return out;
}
const sunText = l => l == null ? 'Añade la orientación en «Editar» para saber cuándo da el sol.' : l.length ? `Sol de ${l.map(x => `${hour(x[0])} a ${hour(x[1])}`).join(' y de ')}.` : 'A la sombra todo el día.';

// ---- Cierres por nidificacion ----
function isShut(c, now = new Date()) { if (!c.season) return false; const t = ymd(now).slice(5), { from, to } = c.season; return from <= to ? t >= from && t <= to : t >= from || t <= to; }

// ---- Cuerda y cintas ----
function gearFor(v) {
  if (v.kind === 'Bloque') return '';
  if (v.long && v.long.length > 1 || v.pitches > 1) { const m = Math.max(0, ...(v.long || []).map(l => l.len || 0)); return m ? `Largo mayor: ${num(m)} m. Mira qué cuerda pide el descenso.` : ''; }
  const o = []; if (v.len) o.push(`cuerda de ${[50, 60, 70, 80, 90, 100].find(r => r >= v.len * 2 + 5) || 'más de 100'} m`); if (v.bolts) o.push(`${v.bolts + 2} cintas`);
  return o.length ? o.join(' y ') : '';
}
function cragGear(c) {
  const l = c.climbs.filter(v => v.kind !== 'Bloque' && !(v.pitches > 1) && !(v.long && v.long.length > 1)), len = Math.max(0, ...l.map(v => v.len || 0)), bolts = Math.max(0, ...l.map(v => v.bolts || 0));
  return gearFor({ len, bolts });
}

// ---- Acceso ----
function drawAccess(c) {
  accessLayer.clearLayers(); if (!c.park) return;
  if (c.walk) { const g = track('#6fa8d6'); setTrack(g, c.walk); accessLayer.addLayer(g); }
  accessLayer.addLayer(L.marker([c.park.lat, c.park.lon], { icon: L.divIcon({ className: '', html: '<div class="poi pP">P</div>', iconSize: [26, 26] }) }).on('click', () => access(c)));
}
function access(c) {
  const w = c.walk && Geo.stats(c.walk), live = pos && Date.now() - pos.t < 15000, m = map.getCenter();
  const near = index.map(i => ({ i, d: i.stats.dist })).filter(x => x.d < 15000).slice(-40).reverse();
  dlg(`<h2>Acceso</h2>${c.park ? `<p>Aparcamiento guardado.${w ? ` Aproximación de <b>${km(w.dist)} km</b>${w.max != null ? ` y <b>+${num(w.up)} m</b>` : ''}, unos ${hm(Geo.estimate(w))}.` : ''}</p>` : '<p>Guarda dónde se aparca y la app te llevará hasta allí, no hasta la pared.</p>'}
    ${c.park ? `<div class="row"><button class="b go" id="aGo">Ir al aparcamiento</button>${w ? '<button class="b go" id="aFol">Seguir aproximación</button>' : ''}</div><div class="row"><button class="b" id="aWalk">${w ? 'Volver a trazar' : 'Trazar a pie de vía'}</button></div>` : ''}
    ${c.park ? '<details><summary>Cambiar o quitar el acceso</summary>' : ''}<label for="ap">${c.park ? 'Cambiar el aparcamiento' : 'Dónde se aparca'}</label><select id="ap"><option value="map">En el centro del mapa</option>${live ? '<option value="me">Donde estoy ahora</option>' : ''}</select><div class="row"><button class="b" id="aPark">Guardar aparcamiento</button></div>
    ${near.length ? `<label for="ar">Usar una ruta mía como aproximación</label><select id="ar">${near.map(x => `<option value="${esc(x.i.id)}">${esc(x.i.name)} (${km(x.d)} km)</option>`).join('')}</select><div class="row"><button class="b" id="aUse">Usar esta ruta</button></div>` : ''}
    ${c.park ? '<div class="row"><button class="b warn" id="aDel">Quitar acceso</button></div></details>' : ''}<div class="row"><button class="b" id="aVan">Dormir cerca con la furgo</button></div><div class="row"><button class="b" data-x>Cerrar</button></div>`);
  const on = bindIn(D), done = t => { if (saveCrag(c)) { if (openCrag === c && tab === 'map') { drawAccess(c); renderCrag(); } D.close(); toast(t); } };
  on('aGo', () => { D.close(); N.openUri(`geo:${c.park.lat},${c.park.lon}?q=${c.park.lat},${c.park.lon}`); });
  on('aFol', () => needGps(() => { if (!c.walk) return; D.close(); startFollow({ id: 'ap-' + c.id, name: `Aproximación a ${c.name}`, act: 'Senderismo', diff: '', desc: '', date: Date.now(), pts: c.walk, wps: [], stats: w }); }));
  on('aPark', () => { const me = $('#ap').value === 'me'; c.park = { lat: +(me ? pos.lat : m.lat).toFixed(6), lon: +(me ? pos.lon : m.lng).toFixed(6) }; delete c.walk; done('Aparcamiento guardado'); });
  on('aWalk', async () => {
    const b = $('#aWalk'); b.disabled = true; b.textContent = 'Buscando el camino…';
    try {
      const a = [c.park.lat, c.park.lon], z = [c.lat, c.lon], p = await leg(a, z, 'hike'), e = p[p.length - 1], gap = Geo.dist(e, z);
      c.walk = p.map(q => [q[0], q[1], q[2], null, 0]); if (gap > 15) c.walk.push([z[0], z[1], e[2], null, 0]);
      done(gap > 60 ? `Los últimos ${num(gap)} m van en línea recta: no hay camino en el mapa` : 'Aproximación guardada');
    } catch { if ($('#aWalk')) { b.disabled = false; b.textContent = 'Trazar a pie de vía'; } toast('No se ha podido trazar. Comprueba la conexión.'); }
  });
  on('aUse', () => { const r = load(`r_${$('#ar').value}.json`, null); if (!r) return; let p = Geo.simplify(r.pts, 3).map(q => [q[0], q[1], q[2], null, 0]); if (Geo.dist(p[0], [c.lat, c.lon]) < Geo.dist(p[p.length - 1], [c.lat, c.lon])) p.reverse(); c.walk = p; c.park = { lat: p[0][0], lon: p[0][1] }; done('Aproximación guardada'); });
  on('aVan', () => { D.close(); map.setView([c.lat, c.lon], 11, { animate: false }); findVans(); });
  on('aDel', () => { delete c.park; delete c.walk; done('Acceso quitado'); });
}

// ---- Croquis: foto con las vias dibujadas ----
let topoOpen = null;
const smoothPath = p => { if (p.length < 3) return 'M' + p.map(q => q.join(' ')).join('L'); let d = `M${p[0].join(' ')}`; for (let i = 1; i < p.length - 1; i++) d += `Q${p[i].join(' ')} ${((p[i][0] + p[i + 1][0]) / 2).toFixed(1)} ${((p[i][1] + p[i + 1][1]) / 2).toFixed(1)}`; return d + `L${p[p.length - 1].join(' ')}`; };
function topoSvg(c, t, sel) { // coordenadas de 0 a 1000 de ancho
  return `<svg viewBox="0 0 1000 ${t.h}" preserveAspectRatio="none">${t.lines.map(l => { const i = c.climbs.findIndex(v => v.id === l.v); if (i < 0) return ''; const v = c.climbs[i], d = smoothPath(l.p), s = l.p[0], off = sel && sel !== l.v;
    return `<g data-l="${esc(l.v)}" opacity="${off ? .3 : 1}"><path d="${d}" stroke="transparent" stroke-width="50"/><path d="${d}" stroke="#211d1a" stroke-width="13"/><path d="${d}" stroke="${bandColor(v.grade)}" stroke-width="7"/><circle cx="${s[0]}" cy="${s[1]}" r="25" fill="#211d1a" stroke="#f4e4c1" stroke-width="4"/><text x="${s[0]}" y="${s[1] + 10}" text-anchor="middle">${i + 1}</text>${marksSvg(l)}</g>`; }).join('')}</svg>`;
}
const topoPic = (c, t, sel) => `<div class="tp"><img src="${esc(N.read(t.photo))}" alt="Foto de la pared">${topoSvg(c, t, sel)}</div>`;
function closeTopo() { topoOpen = null; $('#topo').hidden = true; $('#topo').innerHTML = ''; if (openCrag && tab === 'map') renderCrag(); }
function newTopo(c) {
  dlg(`<h2>Nuevo croquis</h2><p>Haz una foto de la pared entera, de frente. Luego dibujas cada vía con el dedo.</p><div class="row"><button class="b go" id="tc">Hacer foto</button><button class="b" id="tg">De la galería</button></div><input type="file" id="t1" accept="image/*" capture="environment" hidden><input type="file" id="t2" accept="image/*" hidden><div class="row"><button class="b" data-x>Cancelar</button></div>`);
  $('#tc').onclick = () => $('#t1').click(); $('#tg').onclick = () => $('#t2').click();
  $('#t1').onchange = $('#t2').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const img = await shrink(f, 1900), i = new Image(); i.src = img; await i.decode();
      const t = { id: newId(), photo: `t_${newId()}.jpg`, h: Math.round(1000 * i.height / i.width), lines: [] };
      if (!N.write(t.photo, img)) return toast('No queda espacio para la foto');
      (c.topos = c.topos || []).push(t); D.close(); if (saveCrag(c)) showTopo(c, t, true);
    } catch { toast('No se ha podido leer la foto'); }
  };
}
function showTopo(c, t, edit = false, sel = '') {
  topoOpen = t; const T = $('#topo'), on = bindIn(T); T.hidden = false;
  let zoom = 1, move = false, cur = null, mk = '', via = sel || (c.climbs.find(v => !t.lines.some(l => l.v === v.id)) || c.climbs[0] || {}).id || '';
  const opt = () => c.climbs.map((v, i) => `<option value="${esc(v.id)}"${v.id === via ? ' selected' : ''}>${i + 1}. ${esc(v.name)} ${esc(v.grade)}${t.lines.some(l => l.v === v.id) ? ' ✓' : ''}</option>`).join('');
  T.innerHTML = `<div class="tbar"><b>${edit ? 'Dibujar vías' : esc(c.name)}</b><button class="x" id="tx" aria-label="Cerrar">${X}</button></div><div class="tview">${topoPic(c, t, sel)}</div>
    <div class="tfoot">${edit ? (c.climbs.length ? `<select id="tv" aria-label="Vía que dibujas">${opt()}</select><div class="chips" id="tk"><button data-k1="" class="on">Línea</button>${Object.entries(MARKS).map(([k, n]) => `<button data-k1="${k}"><svg viewBox="0 0 40 40" width="20" height="20">${markSvg(20, 20, k)}</svg>${n}</button>`).join('')}</div><p class="small" id="thow">Pasa el dedo desde el pie de la vía hasta la reunión.</p>` : '<p>Este sector no tiene vías. Añádelas primero y vuelve a dibujar.</p>') : ''}
    ${edit ? '' : `${markLegend(t.lines)}${t.cap || t.by ? `<p class="small mut">${esc([t.cap, t.by && credit(t.by)].filter(Boolean).join('. '))}</p>` : ''}`}<div class="row">${edit ? `<button class="b" id="tm">Mover</button><button class="b" id="tz">Ampliar</button><button class="b" id="tu">Borrar línea</button><button class="b go" id="tok">Listo</button>` : `<button class="b" id="tz">Ampliar</button><button class="b go" id="te">Dibujar</button><button class="b" id="tdel">Eliminar</button>`}</div></div>`;
  const pic = T.querySelector('.tp'), view = T.querySelector('.tview');
  const redraw = () => { pic.querySelector('svg').outerHTML = topoSvg(c, t, edit ? '' : sel); if ($('#tv')) $('#tv').innerHTML = opt(); taps(); };
  const taps = () => { if (!edit) pic.querySelectorAll('[data-l]').forEach(g => g.onclick = () => showVia(c, c.climbs.findIndex(v => v.id === g.dataset.l))); };
  taps(); pic.style.touchAction = edit ? 'none' : '';
  on('tx', closeTopo); on('tok', closeTopo); on('te', () => showTopo(c, t, true));
  on('tz', () => { zoom = zoom >= 3 ? 1 : zoom + 1; const fx = (view.scrollLeft + view.clientWidth / 2) / view.scrollWidth, fy = (view.scrollTop + view.clientHeight / 2) / view.scrollHeight; pic.style.width = zoom * 100 + '%'; view.scrollLeft = fx * view.scrollWidth - view.clientWidth / 2; view.scrollTop = fy * view.scrollHeight - view.clientHeight / 2; $('#tz').textContent = zoom === 3 ? 'Ver entera' : 'Ampliar'; });
  on('tm', () => { move = !move; pic.style.touchAction = move ? '' : 'none'; $('#tm').textContent = move ? 'Dibujar' : 'Mover'; });
  on('tu', () => { const n = t.lines.length; t.lines = t.lines.filter(l => l.v !== via); if (n === t.lines.length) return toast('Esa vía no está dibujada'); saveCrag(c); redraw(); });
  on('tdel', () => ask('¿Eliminar este croquis?', 'Se borrarán la foto y las líneas. Las vías se quedan.', 'Eliminar', () => { N.delete(t.photo); c.topos = c.topos.filter(x => x !== t); saveCrag(c); closeTopo(); }));
  if ($('#tv')) $('#tv').onchange = e => { via = e.target.value; };
  T.querySelectorAll('[data-k1]').forEach(b => b.onclick = () => { mk = b.dataset.k1; T.querySelectorAll('[data-k1]').forEach(x => x.classList.toggle('on', x === b)); $('#thow').textContent = mk ? `Toca donde haya ${mk === 'B' ? 'una chapa' : mk === 'P' ? 'un pitón' : mk === 'A' ? 'una reunión' : mk === 'R' ? 'un rápel' : 'algo con lo que tener cuidado'}. Toca otra vez encima para quitarla.` : 'Pasa el dedo desde el pie de la vía hasta la reunión.'; if (mk && via && !t.lines.some(l => l.v === via)) { const d = t.lines[t.lines.length - 1]; if (d) { via = d.v; $('#tv').value = via; } } });
  if (!edit || !c.climbs.length) return;
  const at = e => { const b = pic.getBoundingClientRect(); return [+(Math.max(0, Math.min(1, (e.clientX - b.left) / b.width)) * 1000).toFixed(1), +(Math.max(0, Math.min(1, (e.clientY - b.top) / b.height)) * t.h).toFixed(1)]; };
  pic.onpointerdown = e => { if (move || cur) return; e.preventDefault(); if (mk) { const l = t.lines.find(x => x.v === via); if (!l) return toast('Dibuja antes la línea de esa vía'); tapMark(l, at(e), mk); saveCrag(c); return redraw(); } pic.setPointerCapture(e.pointerId); cur = { id: e.pointerId, p: [at(e)] }; const n = document.createElementNS('http://www.w3.org/2000/svg', 'path'); n.setAttribute('stroke', '#fff'); n.setAttribute('stroke-width', 7); pic.querySelector('svg').append(n); cur.n = n; };
  pic.onpointermove = e => { if (!cur || e.pointerId !== cur.id) return; const q = at(e), l = cur.p[cur.p.length - 1]; if (Math.hypot(q[0] - l[0], q[1] - l[1]) < 9) return; cur.p.push(q); cur.n.setAttribute('d', smoothPath(cur.p)); };
  pic.onpointerup = pic.onpointercancel = e => {
    if (!cur || e.pointerId !== cur.id) return; let p = cur.p; cur.n.remove(); cur = null;
    if (e.type === 'pointercancel' || p.length < 4) return;
    if (p[0][1] < p[p.length - 1][1]) p.reverse(); // el numero va siempre al pie
    t.lines = t.lines.filter(l => l.v !== via).concat({ v: via, p, ...((t.lines.find(l => l.v === via) || {}).k ? { k: t.lines.find(l => l.v === via).k } : {}) }); saveCrag(c);
    const nx = c.climbs.find(v => !t.lines.some(l => l.v === v.id)); if (nx) via = nx.id; redraw();
  };
}

// ---- Ficha del sector ----
function renderCrag() {
  if (!openCrag || tab !== 'map') return;
  const c = openCrag, bands = { 5: 'Hasta 5', 6: '6', 7: '7', 8: '8 y 9', '?': 'Otros' }, cnt = {}, shut = isShut(c), w = c.walk && Geo.stats(c.walk), gear = cragGear(c);
  c.climbs.forEach(v => { const b = Climb.band(v.grade); cnt[b] = (cnt[b] || 0) + 1; });
  let l = c.climbs.map((v, i) => ({ v, i })).filter(x => !cragBand || Climb.band(x.v.grade) === cragBand);
  if (cragSort === 'grade') l.sort((a, b) => (Climb.rank(a.v.grade) ?? 999) - (Climb.rank(b.v.grade) ?? 999));
  const done = c.climbs.filter(v => v.state === 'done').length, facts = [many(c), c.rock && (ROCK[c.rock] || c.rock), c.face && 'Orientación ' + c.face.split(/[;,]\s*/).map(f => FACE[f] || f).join(', ').toLowerCase(), done && `Hechas: ${done}`].filter(Boolean);
  const sun = c.face ? sunOnWall(Date.now(), c.lat, c.lon, c.face) : null;
  sheet.hidden = false;
  sheet.innerHTML = `<div class="head"><div>${c.parent ? `<span class="small mut">${esc(c.parent)}</span>` : ''}<h2>${esc(c.name)}</h2><span class="small mut">${esc(facts.join('. '))}</span></div>${favBtn('e', c.id)}<button class="x" id="close" aria-label="Cerrar">${X}</button></div>
    ${c.season ? `<p class="rule${shut ? ' bad' : ''}">${shut ? `<b>Cerrado ahora</b>, hasta el ${dayMonth(c.season.to)}` : `Cierra del ${dayMonth(c.season.from)} al ${dayMonth(c.season.to)}`}${c.season.why ? `. ${esc(c.season.why)}` : ''}</p>` : ''}${c.rule ? `<p class="rule">${esc(c.rule)}</p>` : ''}${creditHtml(c)}
    ${c.temp ? '<div class="row"><button class="b go" id="keepc">Guardar sector</button></div>' : ''}
    <div class="tiles">${c.temp ? tile('goto', 'Cómo llegar', 'Abre tu app de mapas') : tile('acc', 'Acceso', c.park ? (w ? `${km(w.dist)} km a pie, ${hm(Geo.estimate(w))}` : 'Aparcamiento guardado') : 'Aparcar y aproximación')}
      ${tile('cwea', 'Condiciones', sun ? (sun.length ? `Sol hoy de ${hour(sun[0][0])} a ${hour(sun[sun.length - 1][1])}` : 'Hoy a la sombra') : 'Lluvia, viento y sombra')}
      ${tile('cph', 'Fotos', 'De los alrededores')}${tile('c3d', 'Sol en 3D', 'Sombra de los montes, hora a hora')}${c.temp ? '' : tile('newt', 'Croquis', c.topos && c.topos.length ? 'Añadir otra foto' : 'Foto con las vías')}${c.temp ? '' : tile('cmap', 'Mapa sin cobertura', 'Descargar esta zona') + tile('csal', 'Apuntar salida', 'Quedar con tu gente') + tile('cpdf', 'Guía en PDF', 'Para imprimir o pasar')}${tile('carr', 'Brújula', 'Flecha y distancia')}</div>
    ${gear ? `<p class="small"><b>Para todo el sector:</b> ${esc(gear)} como mínimo.</p>` : ''}
    ${c.topos && c.topos.length ? `<div class="strip">${c.topos.map((t, i) => `<button data-t="${i}" aria-label="Ver croquis ${i + 1}">${topoPic(c, t)}</button>`).join('')}</div>` : ''}${fotosOf(c).length ? `<div class="strip">${fotosOf(c).map((_, i) => `<button data-ft="${i}" aria-label="Ver croquis"><span class="nof">Cargando croquis…</span></button>`).join('')}</div>` : ''}${c2cTopos(c).length ? `<div class="strip">${c2cTopos(c).map((x, i) => `<button data-cc="${i}" aria-label="Ver croquis de ${esc(x.v ? x.v.name : x.t || c.name)}"><img src="${c2cImg(x.f, 'MI')}" alt="Croquis de ${esc(x.v ? x.v.name : x.t || c.name)}" loading="lazy"></button>`).join('')}</div>` : ''}
    <div class="bar" style="margin:16px 0 6px"><h2>${c.boulder ? 'Bloques' : 'Vías'}</h2>${c.temp ? '' : '<button class="b" id="addv">Añadir</button>'}</div>
    ${c.climbs.length > 3 ? gradeBars(c.climbs.map(v => v.grade)) : ''}${c.climbs.length > 1 ? `<div class="chips" style="margin-top:4px"><button data-b=""${cragBand ? '' : ' class="on"'}>Todas</button>${Object.keys(bands).filter(k => cnt[k]).map(k => `<button data-b="${k}"${cragBand === k ? ' class="on"' : ''}>${bands[k]} <span>(${cnt[k]})</span></button>`).join('')}</div>
    <select id="cs" aria-label="Orden de las vías"><option value="wall">En el orden del sector</option><option value="grade"${cragSort === 'grade' ? ' selected' : ''}>De fácil a difícil</option></select>` : ''}
    ${l.map(({ v, i }) => `<button class="via ${v.state}" data-v="${i}">${gBadge(v.grade)}<div>${i + 1}. ${esc(v.name)}${v.st ? ` <em class="st1">${'★'.repeat(v.st)}</em>` : ''}<span>${esc([viaFacts(v), v.foto && 'en el croquis'].filter(Boolean).join(', '))}</span>${badCond(v)}</div>${v.state ? `<i>${v.state === 'done' ? 'Hecha' : 'Proyecto'}</i>` : ''}</button>`).join('')
      || `<p class="mut">${c.count ? `Aquí constan ${many(c)}, pero nadie ha publicado el detalle.` : 'Nadie ha publicado las vías de este sector.'} Puedes anotarlas tú.</p>`}
    ${c.note ? `<p style="white-space:pre-line;overflow-wrap:anywhere">${esc(c.note)}</p>` : ''}<div id="comu"></div>${c.temp || !(c.topos || []).length && c.climbs.length < 3 ? '' : '<div class="row"><button class="b" id="cprop">Proponerlo a la comunidad</button></div>'}
    <p class="small mut">${{ osm: '© colaboradores de OpenStreetMap. ', ob: 'Datos de OpenBeta. ' }[c.src] || ''}${c.src === 'c2c' || c.c2c ? '© autores de Camptocamp (CC BY-SA 3.0). ' : ''}Los grados y seguros pueden estar mal o anticuados. Antes de ir, comprueba si hay regulación por nidificación. <button id="cfix" style="text-decoration:underline">Corregir datos</button></p>
    ${c.temp ? '' : '<div class="row"><button class="b" id="edc">Editar</button><button class="b" id="shc">Compartir</button><button class="b warn" id="dlc">Eliminar</button></div>'}`;
  const on = bindIn(sheet);
  on('close', closeSheet); on('goto', () => { N.openUri(`geo:${c.lat},${c.lon}?q=${c.lat},${c.lon}(${encodeURIComponent(c.name)})`); });
  on('keepc', () => { if (saveCrag(c)) { renderCrag(); toast('Sector guardado, disponible sin conexión'); keepFotos(c).then(() => keepC2c(c)); } });
  wireFav(sheet, { src: 'e', ref: c.id, n: c.name, a: [c.lat, c.lon] }); on('cfund', () => { N.openUri(c.fund); }); on('cpdf', () => guide([c.id])); on('carr', () => arrowTo(c.name, [c.lat, c.lon])); on('cfix', () => fixData(c)); sheet.querySelectorAll('[data-cc]').forEach(b => b.onclick = () => showPic(c2cTopos(c)[b.dataset.cc], c));
  comuBox($('#comu'), 'e:' + c.id, c.name); on('cprop', () => proposeCrag(c));
  on('c3d', () => view3dMap([c.lat, c.lon], 2500, { name: c.name, sol: true })); on('cph', () => photos(c.name, [[c.lat, c.lon]], 1500)); on('acc', () => access(c)); on('cwea', () => cragWeather(c)); on('csal', () => planPlace({ k: 'E', id: c.id, src: 'e', n: c.name, a: [c.lat, c.lon], sub: many(c), need: 3 })); on('newt', () => newTopo(c)); on('addv', () => addVias(c)); on('edc', () => editCrag(c)); on('shc', () => shareCrags(c.name, [c], false));
  on('cmap', () => { const p = [], k = Math.cos(c.lat * Math.PI / 180); for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) p.push([c.lat + y * .0025, c.lon + x * .0025 / k, null, null, p.length]); offline({ pts: p.concat((c.walk || []).map(q => [q[0], q[1], null, null, -1])) }); });
  on('dlc', () => ask('¿Eliminar este sector?', `Se borrarán «${c.name}», sus croquis, tus notas y su diario. No se puede deshacer.`, 'Eliminar', () => { (c.topos || []).forEach(t => N.delete(t.photo)); crags = crags.filter(x => x.id !== c.id); bookMemo.delete(c.id); save('crags.json', crags); closeSheet(); libMode = 'climb'; go('lib'); toast('Sector eliminado'); }));
  const chip = sheet.querySelector('.chips .on'); if (chip) chip.parentElement.scrollLeft = chip.offsetLeft - 60;
  sheet.querySelectorAll('[data-ft]').forEach(b => b.onclick = () => showFoto(c, +b.dataset.ft)); paintFotos(c);
  sheet.querySelectorAll('[data-t]').forEach(b => b.onclick = () => showTopo(c, c.topos[b.dataset.t]));
  sheet.querySelectorAll('[data-b]').forEach(b => b.onclick = () => { cragBand = b.dataset.b; renderCrag(); });
  if ($('#cs')) $('#cs').onchange = e => { cragSort = e.target.value; renderCrag(); };
  sheet.querySelectorAll('[data-v]').forEach(b => b.onclick = () => showVia(c, +b.dataset.v));
}

// ---- Ficha de una via ----
const viaFacts = v => { const n = v.long && v.long.length > 1 ? v.long.length : v.pitches, m = v.len || (v.long || []).reduce((a, l) => a + (l.len || 0), 0); return [v.kind, m && `${num(m)} m`, n > 1 && `${n} largos`, v.bolts && `${v.bolts} ${v.bolts === 1 ? 'chapa' : 'chapas'}`].filter(Boolean).join(', '); };
function showVia(c, i) {
  const v = c.climbs[i], eq = convert(v.grade, v.kind === 'Bloque' || c.boulder), g = gearFor(v), tp = (c.topos || []).find(t => t.lines.some(l => l.v === v.id)), log = v.log || [];
  dlg(`<div class="head"><div><h2>${esc(v.name)}</h2><span class="mut">${esc([v.grade, viaFacts(v)].filter(Boolean).join(', '))}</span>${v.st || v.mg ? `<span class="small" style="display:block">${v.st ? `<em class="st1">${'★'.repeat(v.st)}</em> ` : ''}${v.mg ? `Para ti es ${esc(v.mg)}` : ''}</span>` : ''}</div><button class="x" data-x aria-label="Cerrar">${X}</button></div>
    ${eq ? `<p class="small mut">Equivale a ${esc(eq)}</p>` : ''}${g ? `<p>${esc(g[0].toUpperCase() + g.slice(1))}${/^cuerda/.test(g) ? ' como mínimo. Haz siempre nudo en el extremo de la cuerda.' : ''}</p>` : ''}
    ${v.long && v.long.length ? `<div class="pit">${v.long.map((l, k) => `<div><b>L${k + 1}</b><b>${esc(l.grade || '–')}</b><span>${esc([l.len && `${num(l.len)} m`, l.note].filter(Boolean).join('. '))}</span></div>`).join('')}</div>` : ''}${v.descent ? `<p><b>Descenso:</b> ${esc(v.descent)}</p>` : ''}${v.note ? `<p style="white-space:pre-line;overflow-wrap:anywhere">${esc(v.note)}</p>` : ''}
    <div class="row"><button class="b go" id="vlog">Apuntar pegue</button><button class="b" id="vproj">${v.state === 'proj' ? 'Quitar proyecto' : 'Es proyecto'}</button></div>${c.temp ? '' : condHtml(v.cond, 'Estado de la vía')}<div class="row">${(tp || v.foto) && !topoOpen ? '<button class="b" id="vtp">Ver en croquis</button>' : ''}${log.some(e => clean(e.s)) ? '<button class="b" id="vim">Imagen</button>' : ''}<button class="b" id="ved">Editar vía</button></div>${c2cOf(v) ? '<div class="row"><button class="b" id="vrv">Reseña y fotos</button></div>' : ''}
    ${log.length ? `<h2 style="font-size:21px;margin-top:18px">Tus pegues</h2>${log.map((e, k) => ({ e, k })).sort((a, b) => b.e.d.localeCompare(a.e.d)).map(({ e, k }) => `<div class="lg"><div><b>${STYLES[e.s]}</b><span>${esc([day(e.d + 'T12:00'), e.n > 1 && `${e.n} intentos`, e.w && `con ${e.w}`].filter(Boolean).join(', '))}${e.t ? `<br>${esc(e.t)}` : ''}</span></div><button class="x" data-k="${k}" aria-label="Borrar apunte">${X}</button></div>`).join('')}` : ''}`);
  const on = bindIn(D), again = () => { if (saveCrag(c)) { if (openCrag === c && tab === 'map') renderCrag(); showVia(c, i); } };
  on('vproj', () => { v.state = v.state === 'proj' ? '' : 'proj'; again(); }); on('vlog', () => logVia(c, i, again)); on('ved', () => editVia(c, i)); on('vrv', () => review(c, i)); on('cadd', () => condAdd('via', x => { (v.cond = v.cond || []).push(x); again(); }, () => showVia(c, i))); on('vtp', () => { D.close(); if (tp) showTopo(c, tp, false, v.id); else showFoto(c, Math.max(0, fotosOf(c).findIndex(x => x[0] === v.foto)), i); }); on('vim', () => sendCard(c, v, log.filter(e => clean(e.s)).sort((a, b) => a.d.localeCompare(b.d))[0]));
  D.querySelectorAll('[data-k]').forEach(b => b.onclick = () => { log.splice(b.dataset.k, 1); if (!log.some(e => clean(e.s)) && v.state === 'done') v.state = ''; again(); });
}
function logVia(c, i, again) {
  const v = c.climbs[i], first = !(v.log || []).length;
  dlg(`<h2>Apuntar pegue</h2><p class="mut">${esc(v.name)} ${esc(v.grade)}</p><label for="ls">Cómo ha ido</label><select id="ls">${Object.entries(STYLES).filter(([k]) => first || !['os', 'fl'].includes(k)).map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select>
    <div class="row"><div><label for="ld">Día</label><input type="date" id="ld" value="${ymd()}" max="${ymd()}"></div><div style="flex:0 0 100px"><label for="ln">Intentos</label><input type="number" id="ln" min="1" max="999" value="1" inputmode="numeric"></div></div>
    <div class="row"><div><label for="lw">Con quién</label><input type="text" id="lw" maxlength="80"></div><div style="flex:0 0 118px"><label for="lg">Tu grado</label><input type="text" id="lg" maxlength="12" value="${esc(v.mg || '')}" placeholder="${esc(v.grade)}"></div></div><label>Qué te ha parecido</label><div class="stars">${[1, 2, 3].map(k => `<button data-s="${k}" aria-label="${k} de 3" class="${(v.st || 0) >= k ? 'on' : ''}">★</button>`).join('')}</div><label for="lt">Notas</label><textarea id="lt"></textarea><div class="row"><button class="b" id="lb">Volver</button><button class="b go" id="ok">Guardar</button></div>`);
  let st = v.st || 0; D.querySelectorAll('[data-s]').forEach(b => b.onclick = () => { st = st === +b.dataset.s ? 0 : +b.dataset.s; D.querySelectorAll('[data-s]').forEach(x => x.classList.toggle('on', st >= +x.dataset.s)); });
  $('#lb').onclick = () => showVia(c, i);
  $('#ok').onclick = () => { const s = $('#ls').value, bl = v.kind === 'Bloque' || c.boulder, had = crags.flatMap(k => k.climbs.filter(x => (x.kind === 'Bloque' || k.boulder) === bl && (x.log || []).some(e => clean(e.s))).map(x => grank(x.grade))).filter(x => x != null), firstSend = clean(s) && !(v.log || []).some(e => clean(e.s)), was = v.state === 'proj'; v.st = st || undefined; v.mg = $('#lg').value.trim() || undefined; (v.log = v.log || []).push({ d: $('#ld').value || ymd(), s, n: ['os', 'fl'].includes(s) ? 1 : Math.max(1, parseInt($('#ln').value) || 1), w: $('#lw').value.trim(), t: $('#lt').value.trim() }); if (clean(s)) v.state = 'done'; again(); if (firstSend && mine(c.id)) sentIt(c, i, v.log[v.log.length - 1], had.length ? Math.max(...had) : null, was); else toast(clean(s) ? '¡Enhorabuena! Apuntada' : 'Apuntado en tu diario'); };
}
function editVia(c, i) {
  const v = c.climbs[i], f = (id, l, val, w) => `<div${w ? ` style="flex:0 0 ${w}px"` : ''}><label for="${id}">${l}</label><input type="text" id="${id}" maxlength="120" value="${esc(val ?? '')}"></div>`;
  dlg(`<h2>Editar vía</h2>${f('vn', 'Nombre', v.name)}<div class="row">${f('vg', 'Grado', v.grade)}${f('vm', 'Metros', v.len)}${f('vb', 'Chapas', v.bolts)}</div>
    <label for="vk">Tipo</label><select id="vk">${['', 'Deportiva', 'Clásica', 'Bloque'].map(k => `<option value="${k}"${v.kind === k ? ' selected' : ''}>${k || 'Sin indicar'}</option>`).join('')}</select><label for="vs">Estado</label><select id="vs">${[['', 'Sin hacer'], ['proj', 'Proyecto'], ['done', 'Hecha']].map(([k, n]) => `<option value="${k}"${v.state === k ? ' selected' : ''}>${n}</option>`).join('')}</select>
    <label for="vl2">Largos, uno por línea: grado; metros; reunión o notas</label><textarea id="vl2" placeholder="5c; 35; reunión de dos parabolts">${esc((v.long || []).map(l => [l.grade, l.len || '', l.note].join('; ')).join('\n'))}</textarea><label for="vd">Descenso</label><textarea id="vd" placeholder="Dos rápeles de 30 m o bajar andando">${esc(v.descent || '')}</textarea><label for="vx">Notas</label><textarea id="vx">${esc(v.note)}</textarea>
    <div class="row"><button class="b" id="vback">Volver</button><button class="b go" id="ok">Guardar</button></div>${c.temp ? '' : '<div class="row"><button class="b warn" id="dv">Eliminar del sector</button></div>'}`);
  const n = s => { const x = parseFloat(String(s).replace(',', '.')); return x > 0 ? x : null; }, redo = () => { if (openCrag === c && tab === 'map') renderCrag(); };
  $('#vback').onclick = () => showVia(c, i);
  $('#ok').onclick = () => { Object.assign(v, { name: $('#vn').value.trim() || 'Sin nombre', grade: $('#vg').value.trim().slice(0, 12), len: n($('#vm').value), bolts: n($('#vb').value), kind: $('#vk').value, state: $('#vs').value, descent: $('#vd').value.trim(), note: $('#vx').value.trim(), long: $('#vl2').value.split('\n').map(x => x.trim()).filter(Boolean).map(x => { const p = x.split(/\s*;\s*/); return { grade: (p[0] || '').slice(0, 12), len: n(p[1]), note: p.slice(2).join('; ') }; }) }); if (v.long.length > 1) v.pitches = v.long.length; if (saveCrag(c)) { redo(); showVia(c, i); } };
  if ($('#dv')) $('#dv').onclick = () => ask('¿Eliminar del sector?', `Se borrará «${v.name}» con sus notas y tu diario.`, 'Eliminar', () => { c.climbs.splice(i, 1); (c.topos || []).forEach(t => { t.lines = t.lines.filter(l => l.v !== v.id); }); saveCrag(c); if (topoOpen) topoOpen.foto ? closeTopo() : showTopo(c, topoOpen); redo(); });
}

function editCrag(c) {
  const m = map.getCenter(), n = c || { name: '', parent: '', boulder: false, rock: '', face: '', note: '' }, live = pos && Date.now() - pos.t < 15000, s = n.season || {}, Y = new Date().getFullYear(), f0 = String(n.face || '').split(/[;,]/)[0];
  dlg(`<h2>${c ? 'Editar sector' : 'Nuevo sector'}</h2><label for="cn">Nombre</label><input type="text" id="cn" maxlength="120" value="${esc(n.name)}"><label for="cp">Escuela o zona</label><input type="text" id="cp" maxlength="120" value="${esc(n.parent)}">
    <label for="ct">Tipo</label><select id="ct"><option value="">Escalada con cuerda</option><option value="1"${n.boulder ? ' selected' : ''}>Boulder</option></select>
    <div class="row"><div><label for="cf">Orientación</label><select id="cf"><option value="">No lo sé</option>${Object.entries(FACE).map(([k, v]) => `<option value="${k}"${f0 === k ? ' selected' : ''}>${v}</option>`).join('')}</select></div><div><label for="cr">Roca</label><select id="cr"><option value="">No lo sé</option>${n.rock && !ROCK[n.rock] ? `<option selected>${esc(n.rock)}</option>` : ''}${Object.entries(ROCK).map(([k, v]) => `<option value="${k}"${n.rock === k ? ' selected' : ''}>${v}</option>`).join('')}</select></div></div>
    ${c ? '' : `<label for="cw">Dónde está</label><select id="cw">${live ? '<option value="me">Donde estoy ahora</option>' : ''}<option value="map">En el centro del mapa</option></select>`}
    <div class="row"><div><label for="s1">Cierra desde</label><input type="date" id="s1" value="${s.from ? `${Y}-${s.from}` : ''}"></div><div><label for="s2">Hasta</label><input type="date" id="s2" value="${s.to ? `${Y}-${s.to}` : ''}"></div></div><p class="small mut" style="margin:6px 0 0">Se repite cada año. Déjalo vacío si no hay cierre.</p><label for="s3">Motivo del cierre</label><input type="text" id="s3" maxlength="200" placeholder="Nidificación, solo la parte derecha…" value="${esc(s.why || '')}">
    <label for="cb1">Equipadores</label><input type="text" id="cb1" maxlength="200" value="${esc(n.by || '')}" placeholder="Quién abrió o equipó las vías"><label for="cb2">Enlace para ayudar a reequipar</label><input type="url" id="cb2" maxlength="300" value="${esc(n.fund || '')}" placeholder="https://"><label for="cx">Notas</label><textarea id="cx">${esc(n.note)}</textarea><div class="row"><button class="b" data-x>Cancelar</button><button class="b go" id="ok">Guardar</button></div>`);
  $('#ok').onclick = () => {
    const a = $('#s1').value.slice(5), b = $('#s2').value.slice(5), v = { name: $('#cn').value.trim(), parent: $('#cp').value.trim(), boulder: !!$('#ct').value, rock: $('#cr').value, note: $('#cx').value.trim(), by: $('#cb1').value.trim() || undefined, fund: $('#cb2').value.trim() || undefined }; if (v.fund && !/^https:\/\/[^\s"'<>]+$/.test(v.fund)) return toast('El enlace tiene que empezar por https://');
    if (!v.name) return toast('Ponle un nombre al sector'); if (!a !== !b) return toast('Pon las dos fechas del cierre, o ninguna');
    v.face = $('#cf').value === f0 ? n.face : $('#cf').value; v.season = a ? { from: a, to: b, why: $('#s3').value.trim() } : undefined;
    if (c) Object.assign(c, v); else { const me = $('#cw').value === 'me'; c = { id: 'own-' + newId(), ...v, lat: +(me ? pos.lat : m.lat).toFixed(6), lon: +(me ? pos.lon : m.lng).toFixed(6), rule: '', count: 0, src: 'own', climbs: [] }; }
    D.close(); if (saveCrag(c)) showCrag(c);
  };
}

// ---- Compartir e importar. Al compartir un sector no viaja el diario; en la copia de seguridad, si ----
function shareCrags(name, l, full) {
  const { out, lost } = packCrags(l, full);
  if (!N.shareClimbs(name, JSON.stringify({ montanero: 1, completo: !!full, sectores: out }))) return toast('No se ha podido crear el archivo');
  if (lost) toast(`Por tamaño, ${lost === 1 ? 'un croquis no va' : `${lost} croquis no van`} en el archivo. Compártelos sector a sector.`);
}
function packCrags(l, full) {
  let size = 0, lost = 0;
  const out = l.map(c => ({ ...c, temp: undefined, climbs: full ? c.climbs : c.climbs.map(({ log, state, st, mg, ...v }) => v), topos: (c.topos || []).map(({ photo, ...t }) => { const img = N.read(photo); if (!img || (size += img.length) > 3e7) { lost++; return null; } return { ...t, img }; }).filter(Boolean) }));
  return { out, lost };
}
function importCrags(s) {
  let l = [], full = false; const t = (v, n = 200) => String(v ?? '').slice(0, n), p = v => +v > 0 ? +v : null, a = v => Array.isArray(v) ? v : [], ll = o => o && isFinite(o.lat) && isFinite(o.lon) && Math.abs(o.lat) <= 90 && Math.abs(o.lon) <= 180, id = v => /^[\w-]{1,80}$/.test(v) ? v : newId(), md = v => /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(v), xy = q => Array.isArray(q) && isFinite(q[0]) && isFinite(q[1]);
  try {
    const j = JSON.parse(s.replace(/^\uFEFF/, '')); full = !!j.completo;
    l = j.sectores.filter(c => c && c.name && ll(c)).map(c => ({ id: /^[\w-]{1,80}$/.test(c.id) ? c.id : 'own-' + newId(), uuid: /^[\w-]{36}$/.test(c.uuid) ? c.uuid : undefined, name: t(c.name), parent: t(c.parent), lat: +c.lat, lon: +c.lon, boulder: !!c.boulder, rock: t(c.rock), face: t(c.face), rule: t(c.rule, 500), count: p(c.count) || 0, note: t(c.note, 5000), by: c.by ? t(c.by) : undefined, fund: /^https:\/\/[^\s"'<>]{3,300}$/.test(c.fund) ? c.fund : undefined, src: ['osm', 'ob', 'c2c'].includes(c.src) ? c.src : 'own', c2c: Number.isInteger(c.c2c) && c.c2c > 0 ? c.c2c : undefined,
      season: c.season && md(c.season.from) && md(c.season.to) ? { from: c.season.from, to: c.season.to, why: t(c.season.why) } : undefined, park: ll(c.park) ? { lat: +c.park.lat, lon: +c.park.lon } : undefined, walk: a(c.walk).filter(xy).length > 1 ? a(c.walk).filter(xy).map(q => [+q[0], +q[1], q[2] == null || !isFinite(q[2]) ? null : +q[2], null, 0]) : undefined,
      topos: a(c.topos).filter(x => x && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(x.img) && p(x.h)).map(x => ({ id: id(x.id), h: +x.h, img: x.img, by: x.by ? t(x.by) : undefined, cap: x.cap ? t(x.cap) : undefined, cc: Number.isInteger(x.cc) ? x.cc : undefined, lines: a(x.lines).filter(k => k && a(k.p).filter(xy).length > 1).map(k => ({ v: id(k.v), p: k.p.filter(xy).map(q => [+q[0], +q[1]]), ...(a(k.k).length ? { k: a(k.k).filter(q => xy(q) && MARKS[q[2]]).slice(0, 80).map(q => [+q[0], +q[1], q[2]]) } : {}) })) })),
      climbs: a(c.climbs).map(v => ({ id: id(v.id), name: t(v.name), grade: t(v.grade, 12), len: p(v.len), bolts: p(v.bolts), pitches: p(v.pitches), kind: t(v.kind, 30), note: t(v.note, 5000), descent: t(v.descent, 2000), long: a(v.long).map(k => ({ grade: t(k.grade, 12), len: p(k.len), note: t(k.note, 500) })), cond: a(v.cond).filter(e => e && e.k && /^\d{4}-\d\d-\d\d$/.test(e.d)).map(e => ({ d: e.d, k: t(e.k, 60), t: t(e.t, 600) })), st: [1, 2, 3].includes(v.st) ? v.st : undefined, mg: v.mg ? t(v.mg, 12) : undefined, ...(typeof v.foto === 'string' && v.foto.length < 240 && a(v.path).filter(xy).length > 1 ? { foto: v.foto, path: v.path.filter(xy).map(q => [+q[0], +q[1], /^[A-Z]$/.test(q[2]) ? q[2] : '']) } : {}), state: ['done', 'proj'].includes(v.state) ? v.state : '', log: a(v.log).filter(e => e && STYLES[e.s] && /^\d{4}-\d\d-\d\d$/.test(e.d)).map(e => ({ d: e.d, s: e.s, n: p(e.n) || 1, w: t(e.w, 80), t: t(e.t, 2000) })) })) }));
  } catch { l = []; }
  if (!l.length) return toast('Ese archivo no contiene rutas ni sectores');
  const rep = l.filter(c => mine(c.id)).length, fin = () => {
    for (const c of l) {
      const old = mine(c.id);
      if (old && !full) c.climbs.forEach(v => { const o = old.climbs.find(x => x.id === v.id) || old.climbs.find(x => x.name === v.name); if (o) { v.state = o.state; v.log = o.log || []; v.st = o.st; v.mg = o.mg; } });
      if (old) (old.topos || []).forEach(x => N.delete(x.photo));
      c.topos = c.topos.filter(x => { x.photo = `t_${newId()}.jpg`; const ok = N.write(x.photo, x.img); delete x.img; return ok; });
    }
    crags = crags.filter(c => !l.some(x => x.id === c.id)).concat(l); save('crags.json', crags); drawCrags(); libMode = 'climb'; go('lib'); toast(l.length === 1 ? 'Sector importado' : `${l.length} sectores importados`);
  };
  rep ? ask('Ya tienes parte de estos sectores', full ? `La copia sustituirá ${rep}, con sus notas, croquis y diario.` : `Se actualizarán ${rep} con sus croquis y notas. Tu diario se conserva en las vías que coincidan.`, full ? 'Sustituir' : 'Actualizar', fin) : fin();
}

// ---- Diario ----
function diary() {
  const all = crags.flatMap(c => c.climbs.flatMap((v, i) => (v.log || []).map(e => ({ c, v, i, e })))).sort((a, b) => b.e.d.localeCompare(a.e.d)), y = String(new Date().getFullYear()), yr = all.filter(x => x.e.d.startsWith(y));
  const bl = x => x.v.kind === 'Bloque' || x.c.boulder, best = (f) => { const l = all.filter(x => f(x) && Climb.rank(x.v.grade) != null); return l.length ? l.reduce((a, b) => Climb.rank(b.v.grade) > Climb.rank(a.v.grade) ? b : a).v.grade : '–'; };
  const seen = new Set(), pyr = {}; all.forEach(x => { if (clean(x.e.s) && !seen.has(x.v)) { seen.add(x.v); const g = x.v.grade.toLowerCase(); if (Climb.rank(g) != null) pyr[g] = (pyr[g] || 0) + 1; } });
  const pk = Object.keys(pyr).sort((a, b) => Climb.rank(b) - Climb.rank(a)).slice(0, 10), mx = Math.max(1, ...Object.values(pyr)); let last = '';
  dlg(`<div class="head"><div><h2>Diario de escalada</h2></div><button class="x" data-x aria-label="Cerrar">${X}</button></div>${all.length ? `<div class="nums">${cell(num(new Set(yr.map(x => x.e.d)).size), '', `Días en ${y}`)}${cell(num(yr.filter(x => clean(x.e.s)).length), '', `Encadenes en ${y}`)}${cell(best(x => !bl(x) && x.e.s === 'os'), '', 'Mejor a vista')}${cell(best(x => !bl(x) && clean(x.e.s)), '', 'Mejor encadenada')}${cell(best(x => bl(x) && clean(x.e.s)), '', 'Mejor bloque')}</div>
    ${pk.length > 1 ? `<h2 style="font-size:21px">Pirámide de grados</h2><div class="pyr">${pk.map(g => `<div><b>${esc(g)}</b><i style="width:${pyr[g] / mx * 70}%;background:${bandColor(g)}"></i>${pyr[g]}</div>`).join('')}</div>` : ''}
    ${all.slice(0, 300).map((x, k) => `${x.e.d !== last ? (last = x.e.d, `<h2 style="font-size:20px;margin-top:16px">${day(x.e.d + 'T12:00')}</h2>`) : ''}<button class="via" data-g="${k}">${gBadge(x.v.grade)}<div>${esc(x.v.name)}<span>${esc([STYLES[x.e.s], x.c.name, x.e.w && `con ${x.e.w}`].filter(Boolean).join(', '))}</span></div></button>`).join('')}` : '<p>Todavía no hay nada apuntado. Abre una vía y pulsa «Apuntar pegue».</p>'}`);
  D.querySelectorAll('[data-g]').forEach(b => b.onclick = () => { const x = all[b.dataset.g]; showVia(x.c, x.i); });
}

// ---- Lista de material ----
const KIT = { sport: ['Deportiva', ['Cuerda', 'Cintas exprés', 'Arnés', 'Pies de gato', 'Asegurador y mosquetón', 'Casco', 'Magnesio', 'Cabo de anclaje', 'Mosquetones de seguro', 'Cinta para chapar']], boulder: ['Boulder', ['Crash pads', 'Pies de gato', 'Magnesio', 'Cepillo', 'Esparadrapo', 'Portero de confianza']], multi: ['Vía larga', ['Cuerdas dobles o de rápel', 'Cintas exprés largas', 'Friends y fisureros', 'Casco', 'Arnés', 'Pies de gato', 'Reverso y mosquetones', 'Cordinos y maillón de abandono', 'Frontal', 'Croquis descargado', 'Cortavientos']], ferrata: ['Ferrata', ['Casco', 'Arnés', 'Disipador de ferrata (EN 958)', 'Cabo corto para descansar', 'Mosquetón de seguro de repuesto', 'Guantes de ferrata', 'Calzado con buena suela', 'Polea, si hay tirolina', 'Cuerda corta, si va alguien que empieza', 'Mochila pequeña y pegada', 'Frontal', 'Cortavientos']], all: ['Siempre', ['Agua', 'Comida', 'Botiquín', 'Manta térmica', 'Móvil cargado', 'Batería externa', 'Ropa de abrigo', 'Crema solar', 'Bolsa para la basura']] };
function kit(k = settings.kit || 'sport') {
  const st = load('kit.json', { on: {}, own: [] }), row = (n, own) => `<label class="chk ln"><input type="checkbox" data-n="${esc(n)}"${st.on[n] ? ' checked' : ''}><span>${esc(n)}</span>${own != null ? `<button class="x" data-o="${own}" aria-label="Quitar">${X}</button>` : ''}</label>`, names = [...KIT[k][1], ...KIT.all[1], ...st.own];
  settings.kit = k; keep();
  dlg(`<h2>Material</h2><div class="chips">${['sport', 'boulder', 'multi', 'ferrata'].map(x => `<button data-q="${x}"${x === k ? ' class="on"' : ''}>${KIT[x][0]}</button>`).join('')}</div><p class="mut" id="kn"></p>${KIT[k][1].map(n => row(n)).join('')}<h2 style="font-size:21px;margin-top:16px">Siempre</h2>${KIT.all[1].map(n => row(n)).join('')}${st.own.map((n, i) => row(n, i)).join('')}
    <form id="kf" class="row"><input type="text" id="ki" maxlength="60" placeholder="Añadir algo tuyo" aria-label="Añadir algo tuyo"><button class="b" style="flex:0 0 96px">Añadir</button></form><div class="row"><button class="b" id="kr">Desmarcar todo</button><button class="b go" data-x>Listo</button></div>`);
  { const ch = D.querySelector('.chips .on'); if (ch) ch.parentElement.scrollLeft = ch.offsetLeft - 60; }
  const cnt = () => { const n = names.filter(x => !st.on[x]).length; $('#kn').textContent = n ? `Te ${n === 1 ? 'falta 1 cosa' : `faltan ${n} cosas`}` : 'Lo llevas todo'; }, put = () => save('kit.json', st); cnt();
  D.querySelectorAll('[data-q]').forEach(b => b.onclick = () => kit(b.dataset.q));
  D.querySelectorAll('[data-n]').forEach(b => b.onchange = () => { st.on[b.dataset.n] = b.checked; put(); cnt(); });
  D.querySelectorAll('[data-o]').forEach(b => b.onclick = e => { e.preventDefault(); st.own.splice(b.dataset.o, 1); put(); kit(k); });
  $('#kf').onsubmit = e => { e.preventDefault(); const v = $('#ki').value.trim(); if (!v || names.includes(v)) return; st.own.push(v); put(); kit(k); }; $('#kr').onclick = () => { st.on = {}; put(); kit(k); };
}

// ---- Mis sectores ----
function renderCrags() {
  $('#library').innerHTML = `${brand(crags.length)}${libTabs()}${nextOut()}<div class="bar"><h1>Mis sectores</h1></div><div class="tiles" style="margin-top:0">${tile('esc0', 'Escuelas', `${num(ESCUELAS.length)} sectores sin cobertura`)}${tile('fvi', 'Buscar vías', 'Por grado, sol y distancia')}${tile('dia', 'Diario', 'Todos tus pegues')}${tile('pgr', 'Progreso', 'Pirámide y meses')}${tile('prj', 'Proyectos', 'Tus vías pendientes')}${tile('gym0', 'Rocódromo', gym.length ? `${num(gym.length)} ${gym.length === 1 ? 'sesión' : 'sesiones'}` : 'Sesiones y salas cerca')}</div><div class="chips"><button id="trn">Entrenar</button><button id="kit">Material</button><button id="tmr">Temporizador</button><button id="ptn">Antes de subir</button><button id="gcv">Grados</button><button id="gpd">Guía en PDF</button></div>
    <div class="row" style="margin-bottom:14px"><button class="b go" id="newc">Nuevo sector</button><button class="b" id="cimp">Importar</button></div>
    ${crags.length ? '<input type="search" id="cq" placeholder="Buscar sector o vía" aria-label="Buscar sector o vía">' : ''}<div id="citems"></div>${crags.length ? '<div class="row"><button class="b" id="cexp">Copia de seguridad</button></div>' : ''}`;
  const draw = () => {
    const q = plain(cragQ), l = crags.filter(c => plain([c.name, c.parent, ...c.climbs.map(v => v.name)].join('\n')).includes(q)).sort((a, b) => (a.parent + a.name).localeCompare(b.parent + b.name, 'es', { numeric: true }));
    $('#citems').innerHTML = l.map(c => cragRow(c, `data-c="${esc(c.id)}"`)).join('') || `<div class="empty">${crags.length ? 'Ningún sector ni vía coincide.' : '<img src="mascota.webp" alt=""><div><h2>Todavía no hay sectores</h2><p>Búscalos desde el buscador del mapa o crea el tuyo y anota sus vías.</p></div>'}</div>`;
    document.querySelectorAll('[data-c]').forEach(b => b.onclick = () => { foundCrags = null; showCrag(mine(b.dataset.c)); });
  };
  wireTabs(); wireOuts($('#library')); $('#newc').onclick = () => editCrag(); $('#cimp').onclick = () => N.pickGpx(); $('#dia').onclick = diary; $('#kit').onclick = () => kit(); $('#prj').onclick = projects; $('#esc0').onclick = listSchools; $('#fvi').onclick = findVias; $('#pgr').onclick = () => progress(); $('#gym0').onclick = gymList; $('#trn').onclick = train; $('#ptn').onclick = partner; $('#gcv').onclick = () => gradeTable(); $('#gpd').onclick = () => guide(); $('#tmr').onclick = timer;
  if (crags.length) { $('#cq').value = cragQ; $('#cq').oninput = e => { cragQ = e.target.value; draw(); }; $('#cexp').onclick = () => shareCrags('El Montañero Ripolletense - mis sectores', crags, true); } else cragQ = '';
  draw();
}
const badCond = v => { const c = (v.cond || []).slice().sort((a, b) => b.d.localeCompare(a.d))[0]; return c && c.k !== COND.via[0] ? `<span class="low">${esc(c.k)}, ${ago(c.d)}</span>` : ''; };
