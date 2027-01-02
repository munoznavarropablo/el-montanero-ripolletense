'use strict';
// Retos de cimas, meta del mes, mi huella y el resumen del ano. Todo sale de lo que ya hay guardado
let fullClose = null; // pantalla completa abierta: el boton de atras la cierra
function fullscreen(html, cls, onClose) { // capa por encima de todo; devuelve el elemento
  if (fullClose) fullClose(); const e = document.createElement('section'); e.className = 'full ' + cls; e.innerHTML = html; document.body.append(e); fullClose = () => { fullClose = null; e.remove(); if (onClose) onClose(); }; e.querySelectorAll('[data-fx]').forEach(b => b.onclick = () => fullClose && fullClose()); return e;
}
const pRing = (v, t, s = 62) => { const k = Math.max(0, Math.min(1, v)); return `<svg class="rng" width="${s}" height="${s}" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="26" class="rg0"/>${k ? `<circle cx="32" cy="32" r="26" class="rg1" pathLength="100" stroke-dasharray="${(k * 100).toFixed(1)} 100" transform="rotate(-90 32 32)"/>` : ''}<text x="32" y="38">${t}</text></svg>`; };

// ---- Retos de cimas ----
const sameName = (a, b) => { const w = s => plain(s).replace(/\b(pic|pico|puig|cim|punta|tuca|tossa|turo|el|la|les|los|de|del|dels|d)\b/g, ' ').replace(/[^a-z]+/g, ' ').trim(); const x = w(a), y = w(b); return !!x && (x === y || x.length > 4 && y.includes(x) || y.length > 4 && x.includes(y)); };
const gotPeak = p => cimas.find(c => c.id === 'wd-' + p[0]) || cimas.find(c => { const d = Geo.dist([c.lat, c.lon], [p[3], p[4]]); return d < 70 || d < 450 && sameName(c.name, p[1]); });
const retoOf = r => { const done = r.l.map(p => ({ p, c: gotPeak(p) })); return { all: done, n: done.filter(x => x.c).length }; };
function retos() {
  dlg(`<div class="head"><div><h2>Retos</h2><span class="small mut">Cuentan las cimas que pisas o marcas</span></div><button class="x" data-x aria-label="Cerrar">${X}</button></div>${goalHtml()}${RETOS.map((r, i) => { const t = retoOf(r); return `<button class="item" data-i="${i}">${pRing(t.n / r.l.length, t.n)}<div><strong>${r.n}</strong><span class="small mut">${r.d}</span><br><em>${num(t.n)} de ${num(r.l.length)}</em></div></button>`; }).join('')}<p class="small mut">Listas hechas con datos de Wikidata (CC0). Llevan puntas secundarias y las alturas pueden variar unos metros.</p>`);
  D.querySelectorAll('[data-i]').forEach(b => b.onclick = () => reto(RETOS[b.dataset.i])); wireGoal();
}
function reto(r, sort = 'alt', only = '') {
  const t = retoOf(r), d = x => pos ? Geo.dist([pos.lat, pos.lon], [x.p[3], x.p[4]]) : 0, l = t.all.filter(x => !only || (only === 'y') === !!x.c); if (sort === 'near') l.sort((a, b) => d(a) - d(b));
  dlg(`<div class="head"><div><h2>${r.n}</h2><span class="small mut">${r.d}</span></div><button class="x" data-x aria-label="Cerrar">${X}</button></div><div class="kline" style="margin:0">${pRing(t.n / r.l.length, t.n, 76)}<div><b>${t.n === r.l.length ? '¡Completo!' : `Te ${r.l.length - t.n === 1 ? 'queda' : 'quedan'} ${num(r.l.length - t.n)}`}</b><span class="small mut">${num(t.n)} de ${num(r.l.length)}</span></div></div>
    <div class="row"><button class="b" id="rtb">Volver</button><button class="b go" id="rtm">Ver en el mapa</button></div><div class="chips">${[['', 'Todas'], ['n', 'Por subir'], ['y', 'Hechas']].map(([k, n]) => `<button data-o="${k}"${only === k ? ' class="on"' : ''}>${n}</button>`).join('')}${pos ? `<button data-so${sort === 'near' ? ' class="on"' : ''}>Más cerca</button>` : ''}</div>
    ${l.map(x => `<button class="item" data-q="${r.l.indexOf(x.p)}"><i class="lvi${x.c ? ' top' : ''}" style="background:${x.c ? '#b3241a' : '#8a8072'}"><svg viewBox="0 0 24 24">${LIVE.C[2]}</svg></i><div><strong>${esc(x.p[1])}</strong><span class="small mut">${esc([x.p[5], x.c ? `Subida el ${day(x.c.d)}` : '', sort === 'near' && `a ${km(d(x))} km`].filter(Boolean).join(', ') || 'Por subir')}</span></div><em>${num(x.p[2])} m</em></button>`).join('') || '<p class="mut">Nada por aquí.</p>'}`);
  $('#rtb').onclick = retos; D.querySelectorAll('[data-o]').forEach(b => b.onclick = () => reto(r, sort, b.dataset.o)); const so = D.querySelector('[data-so]'); if (so) so.onclick = () => reto(r, sort === 'near' ? 'alt' : 'near', only);
  D.querySelectorAll('[data-q]').forEach(b => b.onclick = () => retoPeak(r, r.l[b.dataset.q], () => reto(r, sort, only))); $('#rtm').onclick = () => leavePlan(() => retoMap(r));
}
function retoPeak(r, p, back) {
  const c = gotPeak(p); dlg(`<div class="head"><div><h2>${esc(p[1])}</h2><span class="small mut">${num(p[2])} m${p[5] ? `, ${esc(p[5])}` : ''}</span></div><button class="x" data-x aria-label="Cerrar">${X}</button></div>${c ? `<p><b>Conquistada</b> el ${day(c.d)}.</p>` : ''}<div class="row"><button class="b" id="qb">Volver</button><button class="b" id="qm">Ver en el mapa</button></div>${c && !/^wd-/.test(c.id) ? '' : `<div class="row"><button class="b${c ? '' : ' go'}" id="qs">${c ? 'Quitarla de mis cimas' : '¡La he subido!'}</button></div>`}`);
  $('#qb').onclick = back; $('#qm').onclick = () => { D.close(); leavePlan(() => { closeSheet(); setChase(false); go('map'); map.setView([p[3], p[4]], 15, { animate: false }); }); };
  if ($('#qs')) $('#qs').onclick = () => { if (c) { cimas = cimas.filter(x => x.id !== c.id); save('cimas.json', cimas); return back(); } addPeaks([{ id: 'wd-' + p[0], name: p[1], ele: p[2], lat: p[3], lon: p[4] }], Date.now()); const t = retoOf(r); party(t.n === r.l.length ? '¡Reto completo!' : '¡Cima conquistada!', `${p[1]}, ${num(p[2])} m. Llevas ${num(t.n)} de ${num(r.l.length)}`); };
}
function retoMap(r) {
  D.close(); closeSheet(); setChase(false); go('map'); const t = retoOf(r), g = L.layerGroup();
  t.all.forEach(x => g.addLayer(L.circleMarker([x.p[3], x.p[4]], { radius: 8, weight: 2.5, color: '#fcf3dc', fillColor: x.c ? '#b3241a' : '#5b5346', fillOpacity: 1 }).bindTooltip(esc(`${x.p[1]}, ${num(x.p[2])} m`), { direction: 'top' }).on('click', e => { L.DomEvent.stop(e); retoPeak(r, x.p, () => D.close()); })));
  shown.addLayer(g); map.fitBounds(L.latLngBounds(r.l.map(p => [p[3], p[4]])), { padding: [30, 60], animate: false }); toast(`Rojas, hechas: ${num(t.n)}. Toca una para verla`);
}

// ---- Meta del mes ----
const GOALS = { km: ['Kilómetros', 'km', r => r.stats.dist / 1000, 50], up: ['Metros de subida', 'm', r => r.stats.up, 3000], n: ['Salidas', '', () => 1, 4] };
const monthSum = (k, d = new Date()) => index.filter(r => r.own && new Date(r.date).getMonth() === d.getMonth() && new Date(r.date).getFullYear() === d.getFullYear()).reduce((a, r) => a + GOALS[k][2](r), 0);
function goalHtml() {
  const g = settings.goal; if (!g || !GOALS[g.k]) return `<div class="year"><h2>Tu meta del mes</h2><p class="small" style="margin:6px 0">Ponte un número y mira cómo se llena.</p><div class="row" style="margin-bottom:12px"><button class="b" id="gset">Poner una meta</button></div></div>`;
  const v = monthSum(g.k), [n, u] = GOALS[g.k], m = new Date().toLocaleDateString('es-ES', { month: 'long' }); return `<div class="year"><div class="kline" style="margin:0 0 6px">${pRing(v / g.v, `${Math.min(999, Math.floor(v / g.v * 100))}%`, 76)}<div><b>${v >= g.v ? `¡Meta de ${m} cumplida!` : `Meta de ${m}`}</b><span class="small mut">${n}: ${num(Math.floor(v))} de ${num(g.v)} ${u}</span></div><button class="b" id="gset" style="flex:none">Cambiar</button></div></div>`;
}
function wireGoal() {
  if ($('#gset')) $('#gset').onclick = () => {
    const g = settings.goal || { k: 'km', v: 50 }; dlg(`<h2>Meta del mes</h2><label for="gk">Qué cuentas</label><select id="gk">${Object.entries(GOALS).map(([k, v]) => `<option value="${k}"${g.k === k ? ' selected' : ''}>${v[0]}</option>`).join('')}</select><label for="gv">Cuánto</label><input type="number" inputmode="numeric" id="gv" min="1" value="${g.v}"><p class="small mut">Cuenta solo lo que grabas con la app.</p><div class="row"><button class="b" id="gno">${settings.goal ? 'Quitar' : 'Volver'}</button><button class="b go" id="gok">Guardar</button></div>`);
    $('#gk').onchange = e => { $('#gv').value = GOALS[e.target.value][3]; }; $('#gno').onclick = () => { delete settings.goal; keep(); retos(); }; $('#gok').onclick = () => { const v = Math.round(+$('#gv').value); if (!(v > 0 && v < 1e6)) return toast('Pon un número mayor que cero'); settings.goal = { k: $('#gk').value, v }; keep(); retos(); };
  };
}
function goalCheer(r) { const g = settings.goal; if (!g || !GOALS[g.k] || !r.own || new Date(r.date).getMonth() !== new Date().getMonth()) return; const v = monthSum(g.k); if (v >= g.v && v - GOALS[g.k][2](r) < g.v) setTimeout(() => flash('¡Meta cumplida!', `${num(Math.floor(v))} ${GOALS[g.k][1] || 'salidas'} este mes`), 2600); }

// ---- Mi huella: todo lo que has pisado, mas fuerte donde mas pasas ----
let foot = null, footLayer = null, footBusy = false;
const FOOTV = 1, sq = (la, lo) => `${Math.floor(la * 110.574)}_${Math.floor(lo * 111.32 * Math.cos(Math.round(la) * Math.PI / 180))}_${Math.round(la)}`; // cuadros de 1 km
async function footprint() { // se guarda resumido: abrir cientos de rutas cada vez seria lento
  if (!foot) { foot = load('huella.json', null); if (!foot || foot.v !== FOOTV || !foot.r) foot = { v: FOOTV, r: {} }; }
  const want = index.filter(isDone), ids = new Set(want.map(r => r.id)); let ch = false; for (const k of Object.keys(foot.r)) if (!ids.has(k)) { delete foot.r[k]; ch = true; }
  let n = 0; for (const s of want) { const o = foot.r[s.id], d = Math.round(s.stats.dist); if (o && o.d === d) continue; const r = load(`r_${s.id}.json`, null); if (!r) continue; const q = new Set(); r.pts.forEach(p => q.add(sq(p[0], p[1]))); foot.r[s.id] = { d, q: [...q], l: lines(Geo.simplify(r.pts, 9)).map(l => l.map(p => [+p[0].toFixed(5), +p[1].toFixed(5)])).filter(l => l.length > 1) }; ch = true; if (++n % 6 === 0) await new Promise(f => setTimeout(f)); }
  if (ch) N.write('huella.json', JSON.stringify(foot)); return foot;
}
async function drawFoot() {
  if (footLayer) { footLayer.remove(); footLayer = null; } if (!settings.huella || footBusy) return; footBusy = true; try { await footprint(); } finally { footBusy = false; } if (!settings.huella) return; if (footLayer) footLayer.remove();
  const rd = L.canvas({ padding: .3 }); footLayer = L.layerGroup(Object.values(foot.r).map(r => L.polyline(r.l, { renderer: rd, color: '#b3241a', weight: 6, opacity: .34, interactive: false }))).addTo(map);
}
async function huella() {
  dlg(`<div class="head"><div><h2>Mi huella</h2><span class="small mut">Todo lo que has pisado</span></div><button class="x" data-x aria-label="Cerrar">${X}</button></div><div class="wait"><img src="mascota.webp" alt=""><p>Juntando tus pasos…</p></div>`); const my = dseq; await new Promise(f => setTimeout(f, 30)); await footprint(); if (!D.open || dseq !== my) return;
  const R0 = Object.values(foot.r), q = new Map(); R0.forEach(r => r.q.forEach(k => q.set(k, (q.get(k) || 0) + 1))); const top = Math.max(0, ...q.values());
  dlg(`<div class="head"><div><h2>Mi huella</h2><span class="small mut">Todo lo que has pisado</span></div><button class="x" data-x aria-label="Cerrar">${X}</button></div>${R0.length ? `<div class="nums">${cell(num(q.size), 'km²', 'Terreno pisado')}${cell(num(R0.reduce((a, r) => a + r.d, 0) / 1000), 'km', 'Recorridos')}${cell(num(top), '', 'Veces en tu sitio preferido')}</div><p>El mapa se pinta más fuerte donde más has pasado. Así ves también lo que te queda por conocer.</p><label class="chk"><input type="checkbox" id="hon"${settings.huella ? ' checked' : ''}> Verla en el mapa</label><div class="row"><button class="b go" id="hgo">Ir al mapa</button></div>` : '<p>Graba tu primera ruta y empezará a dibujarse.</p>'}`);
  if (!R0.length) return; const put = v => { settings.huella = v; keep(); drawFoot(); }; $('#hon').onchange = e => put(e.target.checked);
  $('#hgo').onclick = () => { put(true); const a = R0.flatMap(r => r.l.flatMap(l => [l[0], l[l.length - 1]])); D.close(); leavePlan(() => { closeSheet(); setChase(false); go('map'); if (a.length) map.fitBounds(L.latLngBounds(a), { padding: [30, 30], maxZoom: 13, animate: false }); }); };
}

// ---- Tu ano, en pantallas ----
function yearData(y) {
  const l = index.filter(r => r.own && new Date(r.date).getFullYear() === y), s = k => l.reduce((a, r) => a + (r.stats[k] || 0), 0), m = Array(12).fill(0); l.forEach(r => { m[new Date(r.date).getMonth()] += r.stats.dist / 1000; }); const inY = d => new Date(d).getFullYear() === y, pk = cimas.filter(c => inY(c.d)).sort((a, b) => (b.ele || 0) - (a.ele || 0)), best = m.indexOf(Math.max(...m)), acts = {}; l.forEach(r => { acts[r.act] = (acts[r.act] || 0) + 1; });
  const vias = crags.flatMap(c => c.climbs).filter(v => (v.log || []).some(e => inY(e.d + 'T12:00') && ['os', 'fl', 'rp'].includes(e.s))).length, fer = ferr.reduce((a, f) => a + f.done.filter(e => inY(e.d + 'T12:00')).length, 0);
  return { y, l, dist: s('dist') / 1000, up: s('up'), time: s('moving') || s('time'), m, best, pk, vias, fer, long: l.slice().sort((a, b) => b.stats.dist - a.stats.dist)[0], act: Object.entries(acts).sort((a, b) => b[1] - a[1])[0] };
}
const FAR = [[42, 'un maratón'], [90, 'ir de Ripollet a Girona'], [300, 'ir de Ripollet a Zaragoza'], [620, 'ir de Ripollet a Madrid'], [780, 'hacer el Camino Francés entero'], [1030, 'ir de Ripollet a París'], [3000, 'ir de Ripollet a Moscú en línea recta']];
function yearStory(y0) {
  const ys = [...new Set(index.filter(r => r.own).map(r => new Date(r.date).getFullYear()))].sort((a, b) => b - a); if (!ys.length) return toast('Graba alguna ruta y aquí saldrá tu año');
  const y = y0 || (ys[0] === new Date().getFullYear() && new Date().getMonth() < 1 && ys[1] ? ys[1] : ys[0]), d = yearData(y), eq = FAR.filter(f => d.dist >= f[0] * .9).pop(), ev = d.up / 8849, mn = new Date(y, d.best, 1).toLocaleDateString('es-ES', { month: 'long' });
  const S = [['alba', `<p>Esto ha sido tu</p><h1 class="big">${y}</h1><img src="mascota.webp" alt=""><p>${num(d.l.length)} ${d.l.length === 1 ? 'salida' : 'salidas'} al monte</p>`],
    ['rojo', `<p>Has recorrido</p><h1 class="big" data-n>${num(d.dist)}</h1><p class="u">kilómetros</p>${eq ? `<p>Más o menos como ${eq[1]}</p>` : '<p>Y los que vendrán</p>'}`],
    ['monte', `<p>Has subido</p><h1 class="big" data-n>${num(d.up)}</h1><p class="u">metros</p><p>${ev >= 1 ? `Son ${num(ev, 1)} Everests desde el mar` : `El ${num(ev * 100)} % de un Everest`}</p>`],
    d.time > 3600 && ['azul', `<p>Moviéndote</p><h1 class="big" data-n>${num(d.time / 3600)}</h1><p class="u">horas</p><p>${d.act ? `Lo que más: ${esc(d.act[0].toLowerCase())}` : ''}</p>`],
    d.pk.length && ['oro', `<p>Has pisado</p><h1 class="big" data-n>${num(d.pk.length)}</h1><p class="u">${d.pk.length === 1 ? 'cima' : 'cimas'}</p><p>La más alta: ${esc(d.pk[0].name)}${d.pk[0].ele ? `, ${num(d.pk[0].ele)} m` : ''}</p>`],
    (d.vias || d.fer) && ['rojo', `<p>En la roca</p><h1 class="big" data-n>${num(d.vias || d.fer)}</h1><p class="u">${d.vias ? d.vias === 1 ? 'vía o bloque' : 'vías y bloques' : d.fer === 1 ? 'ferrata' : 'ferratas'}</p>${d.vias && d.fer ? `<p>Y ${num(d.fer)} ${d.fer === 1 ? 'ferrata' : 'ferratas'}</p>` : ''}`],
    ['azul', `<p>Tu mejor mes, ${mn}</p><div class="mes">${d.m.map((v, i) => `<div><i style="height:${v ? Math.max(6, v / Math.max(...d.m) * 150).toFixed(0) : 3}px"${i === d.best ? ' class="top"' : ''}></i>${'EFMAMJJASOND'[i]}</div>`).join('')}</div><p>${num(d.m[d.best])} km</p>`],
    d.long && ['monte', `<p>La más larga</p><svg class="lsh" viewBox="0 0 64 64"><path pathLength="1" d="${esc(d.long.shape)}"/></svg><h2>${esc(d.long.name)}</h2><p>${km(d.long.stats.dist)} km</p>`],
    ['alba', `<h1>¡A por más!</h1><img src="mascota.webp" alt=""><p>${num(d.dist)} km, +${num(d.up)} m, ${num(d.l.length)} ${d.l.length === 1 ? 'salida' : 'salidas'}</p><div class="row"><button class="b" data-again>Otra vez</button><button class="b go" data-share>Compartir imagen</button></div>${ys.length > 1 ? `<div class="chips">${ys.slice(0, 6).map(v => `<button data-yy="${v}"${v === y ? ' class="on"' : ''}>${v}</button>`).join('')}</div>` : ''}`]].filter(Boolean);
  let i = -1, t = 0; const e = fullscreen(`<div class="sbar">${S.map(() => '<i><b></b></i>').join('')}</div><button class="x" data-fx aria-label="Cerrar">${X}</button><div class="sc0"></div>`, 'story', () => { clearTimeout(t); Snd.ambient(''); }), box = e.querySelector('.sc0');
  Snd.ambient('marcha', .35); const show = k => { clearTimeout(t); sfx('papel', { v: .7 }); if (k < 0) k = 0; if (k >= S.length) return; i = k; e.dataset.c = S[k][0]; box.innerHTML = `<div class="sl1">${S[k][1]}</div>`; e.querySelectorAll('.sbar i').forEach((b, n) => { b.className = n < k ? 'f' : n === k ? 'n' : ''; }); const n = box.querySelector('[data-n]'); if (n && !calm.matches) countUp(n, 200); if (k === S.length - 1) { confetti(); sfx('medalla'); } else t = setTimeout(() => show(i + 1), 4200);
    const ag = box.querySelector('[data-again]'), sh = box.querySelector('[data-share]'); if (ag) ag.onclick = () => show(0); if (sh) sh.onclick = () => yearCard(d); box.querySelectorAll('[data-yy]').forEach(b => b.onclick = () => yearStory(+b.dataset.yy)); };
  box.onclick = v => { if (v.target.closest('button')) return; show(v.clientX < innerWidth * .33 ? i - 1 : i + 1); }; show(0);
}
async function yearCard(d) {
  const W = 1080, H = 1920, c = document.createElement('canvas'), g = c.getContext('2d'), logo = new Image(); c.width = W; c.height = H; logo.src = 'logo.webp'; await Promise.all([logo.decode().catch(() => {}), document.fonts.load('80px Rancho'), document.fonts.load('600 80px BC')]);
  g.fillStyle = '#e88a2a'; g.fillRect(0, 0, W, H); g.save(); g.translate(W / 2, 430); g.fillStyle = '#f0ae35'; for (let k = 0; k < 15; k++) { g.rotate(Math.PI * 2 / 15); g.beginPath(); g.moveTo(0, 0); g.lineTo(2200, -230); g.lineTo(2200, 230); g.fill(); } g.restore();
  const mt = (f, y, p) => { g.fillStyle = f; g.beginPath(); g.moveTo(0, H); p.forEach((v, k) => g.lineTo(k / (p.length - 1) * W, y - v)); g.lineTo(W, H); g.fill(); }; mt('#8a4b14', 820, [40, 190, 90, 330, 110, 230, 60, 180, 70]); mt('#6b6a37', 900, [120, 40, 170, 30, 110, 20, 190, 80]); g.fillStyle = '#211d1a'; g.fillRect(0, 900, W, H); const lh = 560; if (logo.naturalWidth) g.drawImage(logo, (W - lh * logo.naturalWidth / logo.naturalHeight) / 2, 90, lh * logo.naturalWidth / logo.naturalHeight, lh);
  g.textAlign = 'center'; g.fillStyle = '#f0ae35'; g.font = '190px Rancho'; g.fillText(`Mi ${d.y}`, W / 2, 1070); const cells = [[num(d.dist), 'kilómetros'], ['+' + num(d.up), 'metros de subida'], [num(d.l.length), d.l.length === 1 ? 'salida' : 'salidas'], d.pk.length ? [num(d.pk.length), d.pk.length === 1 ? 'cima' : 'cimas'] : [num(d.time / 3600), 'horas en marcha']];
  cells.forEach(([v, n], k) => { const x = k % 2 ? 790 : 290, y = 1250 + Math.floor(k / 2) * 230; g.fillStyle = '#fcf0d2'; let f = 130; do { g.font = `600 ${f}px BC`; f -= 6; } while (g.measureText(v).width > 440 && f > 50); g.fillText(v, x, y); g.font = '500 38px Barlow'; g.fillStyle = '#d9c59c'; g.fillText(n, x, y + 55); }); const mx = Math.max(...d.m, 1); d.m.forEach((v, k) => { const h = Math.max(4, v / mx * 120), x = 108 + k * 72; g.fillStyle = k === d.best ? '#b3241a' : '#f0ae35'; g.fillRect(x, 1770 - h, 50, h); g.fillStyle = '#d9c59c'; g.font = '500 28px Barlow'; g.fillText('EFMAMJJASOND'[k], x + 25, 1810); });
  g.font = '44px Rancho'; g.fillStyle = '#f0ae35'; g.fillText('El Montañero Ripolletense', W / 2, 1882); const u = c.toDataURL('image/jpeg', .9); if (!N.sharePicture(`Mi ${d.y}`, u.slice(u.indexOf(',') + 1))) toast('No se ha podido compartir la imagen');
}
