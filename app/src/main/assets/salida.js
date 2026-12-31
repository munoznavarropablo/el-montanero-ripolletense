'use strict';
// «¿Donde voy?»: compara el tiempo de tus sitios y de los de alrededor. Y agenda de salidas con amigos
let outs = load('salidas.json', []); outs = (Array.isArray(outs) ? outs : []).filter(o => o && o.id && o.n && /^\d{4}-\d\d-\d\d$/.test(o.d) && Array.isArray(o.a) && isFinite(o.a[0]) && isFinite(o.a[1]));
const saveOuts = () => save('salidas.json', outs);
const noon = d => new Date(d + 'T12:00'), addDays = n => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + n); return ymd(d); };
const dayName = d => d === addDays(0) ? 'Hoy' : d === addDays(1) ? 'Mañana' : cap1(noon(d).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' }));
const KDO = { R: 'Andar', E: 'Escalar', X: 'Ferrata' };
const farTxt = m => m < 1000 ? `${num(m)} m` : `${num(m / 1000)} km`;

// ---- Un dia, hora a hora: 0 bien, 1 cuidado, 2 no ----
function judgeK(k, h, i) {
  if (k === 'X') return judge(h, i);
  const c = h.weather_code[i], pr = h.precipitation_probability[i] ?? 0, mm = h.precipitation[i] ?? 0, g = h.wind_gusts_10m[i] ?? 0, t = h.temperature_2m[i], cape = (h.cape || [])[i] ?? 0, o = [], E = k === 'E';
  if (c >= 95) o.push([2, 'tormenta']); else if (cape >= 800 && pr >= 30) o.push([2, 'riesgo de tormenta']); else if (cape >= 400 && pr >= 20) o.push([1, 'posible tormenta']);
  if (mm >= (E ? .3 : 1.5) || (E && pr >= 60 && c >= 51)) o.push([2, c >= 71 && c <= 77 ? 'nieve' : 'lluvia']); else if (mm >= .3 || (pr >= 45 && c >= 51)) o.push([1, 'puede llover']);
  if (g >= (E ? 60 : 70)) o.push([2, `rachas de ${num(g)} km/h`]); else if (g >= 45) o.push([1, 'viento']); if (c === 45 || c === 48) o.push([1, 'niebla']); if (t != null) { if (t <= (E ? 3 : -5)) o.push([1, 'mucho frío']); else if (t >= 32) o.push([1, 'mucho calor']); }
  return { v: Math.max(0, ...o.map(x => x[0])), o };
}
function outlook(w, d, k, need = 3) { // null si la prevision no llega a ese dia
  const h = w.hourly, n = w.daily.time.indexOf(d); if (n < 0) return null; const now = Date.now(), up = +(w.daily.sunrise[n] || '').slice(11, 13) || 7, dn = +(w.daily.sunset[n] || '').slice(11, 13) || 21, bars = []; let wet = 0;
  h.time.forEach((t, i) => { const H = +t.slice(11, 13), D0 = t.slice(0, 10); if (D0 === d && H >= 7 && H <= 20) { if (h.weather_code[i] != null) bars.push({ H, i, ...judgeK(k, h, i), past: new Date(t).getTime() < now - 36e5, dark: H < up || H >= dn }); } if (D0 < d && +new Date(d + 'T08:00') - new Date(t) <= 864e5 || D0 === d && H < up) wet += h.precipitation[i] || 0; });
  if (!bars.length) return null; const lit = bars.filter(x => !x.past && !x.dark); let run = [], best = []; for (const x of lit) { if (x.v < 2) { run.push(x); if (run.length > best.length) best = run.slice(); } else run = []; } let good = [], r2 = []; for (const x of lit) { if (x.v === 0) { r2.push(x); if (r2.length > good.length) good = r2.slice(); } else r2 = []; }
  const list = v => [...new Set(lit.flatMap(x => x.o.filter(y => y[0] === v).map(y => y[1])))], why = list(2), care = list(1), damp = k !== 'R' && wet >= 3, snow = Math.max(0, ...bars.map(x => (h.snow_depth || [])[x.i] || 0)); if (damp) care.push('roca mojada por la lluvia de antes'); const white = snow >= .1 && k !== 'E'; if (white) care.unshift('nieve en el suelo: mira el boletín de aludes');
  const v = !lit.length ? 2 : good.length >= need ? (why.length || damp || white ? 1 : 0) : why.length && best.length < need ? 2 : 1, span = good.length >= Math.min(need, 2) ? good : best, bad = lit.find(x => x.v === 2), ts = lit.map(x => h.temperature_2m[x.i]).filter(x => x != null);
  return { v, bars, from: v < 2 && span.length ? span[0].H : null, to: span.length ? span[span.length - 1].H + 1 : null, why, care, bad: bad && bad.H, late: !lit.length, set: (w.daily.sunset[n] || '').slice(11, 16), lo: ts.length ? Math.min(...ts) : null, hi: ts.length ? Math.max(...ts) : null, code: lit.length ? h.weather_code[(span[span.length >> 1] || lit[lit.length >> 1]).i] : 0, hours: good.length };
}
const VTXT = ['buen día', 'con cuidado', 'mejor no'];
const barsHtml = o => `<div class="hb">${o.bars.map(x => `<i class="${x.past || x.dark ? 'p' : 'h' + x.v}"></i>`).join('')}</div><div class="hl"><span>7 h</span><span>14 h</span><span>20 h</span></div>`;
const outText = o => o.late ? 'Ya no quedan horas de luz' : [o.from != null && `Mejor de ${o.from}:00 a ${o.to}:00`, o.lo != null && `De ${num(o.lo)} a ${num(o.hi)} °C`, o.why.length && `${cap1(o.why.join(', '))}${o.bad ? ` desde las ${o.bad}:00` : ''}`, o.care.length && cap1(o.care.join(', ')), o.set && `Anochece a las ${o.set}`].filter(Boolean).join('. ');
const METEO = (la, lo, days) => `https://api.open-meteo.com/v1/forecast?latitude=${la}&longitude=${lo}&hourly=weather_code,precipitation_probability,precipitation,wind_gusts_10m,temperature_2m,cape,snow_depth&daily=sunrise,sunset&past_days=1&forecast_days=${days}&timezone=auto`;
const wCache = new Map();
async function forecasts(pts, days = 8) { // puntos cercanos comparten prevision; se guarda una hora
  const key = a => `${a[0].toFixed(2)},${a[1].toFixed(2)}`, now = Date.now(), ks = [...new Set(pts.map(key))], ask = ks.filter(k => { const c = wCache.get(k); return !c || c.t < now - 36e5 || c.days < days; });
  for (let i = 0; i < ask.length; i += 40) { const q = ask.slice(i, i + 40), j = await get(METEO(q.map(k => k.split(',')[0]).join(), q.map(k => k.split(',')[1]).join(), days)), l = Array.isArray(j) ? j : [j]; if (l.length !== q.length || !l.every(x => x && x.hourly && x.daily && x.daily.time)) throw Error('meteo'); q.forEach((k, n) => wCache.set(k, { t: now, days, w: l[n] })); }
  return a => (wCache.get(key(a)) || {}).w;
}

// ---- Candidatos: lo guardado, las ferratas y rutas publicadas por la zona ----
const startMemo = new Map();
const startOf = id => { if (!startMemo.has(id)) { const r = load(`r_${id}.json`, null), p = r && r.pts && r.pts[0]; startMemo.set(id, p ? [p[0], p[1]] : null); } return startMemo.get(id); };
const topK = () => Math.max(0, ...ferr.filter(f => f.done.length).map(f => kOf(baseF(f.id) || f)));
function candidates(o, rad, k, maxK) {
  const l = [], put = c => { c.dd = Geo.dist(o, c.a); if (c.dd <= rad) l.push(c); };
  if (!k || k === 'R') for (const r of index) { const a = startOf(r.id); if (a) put({ k: r.act === 'Vía ferrata' ? 'X' : 'R', id: r.id, src: 'r', n: r.name, a, done: isDone(r), todo: !isDone(r), sub: `${km(r.stats.dist)} km${r.stats.max != null ? `, +${num(r.stats.up)} m` : ''}`, need: Math.max(2, Math.ceil(Geo.estimate(r.stats) / 3600)) }); }
  if (!k || k === 'E') for (const c of crags) if (okPt(c)) put({ k: 'E', id: c.id, src: 'e', n: c.name, a: [c.lat, c.lon], shut: c.season, todo: c.climbs.some(v => v.state === 'proj'), sub: many(c), face: c.face, need: 3, crag: c });
  if (!k || k === 'E') { const near = []; for (const r of ESCUELAS) if (r[13].length >= 4 && !mine(r[0])) { const d = Geo.dist(o, [r[4], r[5]]); if (d <= rad) near.push([d, r]); } near.sort((x, y) => x[0] - y[0]).slice(0, k ? 45 : 15).forEach(([, r]) => put({ k: 'E', id: r[0], src: 'e', n: r[1], a: [r[4], r[5]], sub: `${num(r[13].length)} ${r[6] ? 'bloques' : 'vías'}`, face: r[8], need: 3 })); }
  if (!k || k === 'X') for (const f of allF()) { const g = kOf(f); if (shutF(f) || Math.floor(g) > maxK) continue; const m = mineF(f.id) || {}; put({ k: 'X', id: f.id, src: 'x', n: nameF(f), a: f.a, done: doneF(f) > 0, todo: !!m.todo, sub: g ? kName(g) : 'Grado sin publicar', blind: !g, face: f.s, need: Math.max(2, Math.ceil(((m.app || 30) + (m.via || 90)) / 60)) }); }
  return l;
}
const pickOf = (o, l) => l.sort((a, b) => (b.todo - a.todo) || a.dd - b.dd);
async function ideas(o, rad) { // rutas de Camptocamp alrededor
  const y = rad / 111320, x = y / Math.cos(o[0] * Math.PI / 180), items = Sources.c2cItems(await get(Sources.c2cRoutes([o[0] - y, o[1] - x, o[0] + y, o[1] + x])));
  return items.filter(f => f.lat != null && f.name && f.act !== 'Vía ferrata' && !/esqu|raquet|alpin/i.test(f.act)).map(f => ({ k: 'R', id: f.key, src: 'n', n: f.name, a: [f.lat, f.lon], f, sub: [f.act !== 'Senderismo' && f.act, f.up && `+${num(f.up)} m`].filter(Boolean).join(', '), need: f.up ? Math.max(3, Math.ceil(f.up / 300) + 1) : 4, dd: Geo.dist(o, [f.lat, f.lon]), line: f.line })).filter(c => c.dd <= rad).sort((a, b) => b.line - a.line || a.dd - b.dd);
}
function whereTo() {
  const S = settings.go = Object.assign({ k: '', r: 60, g: Math.min(6, Math.max(3, Math.floor(topK()) + 1)) }, settings.go), here = pos && fresh(36e5), o = here ? [pos.lat, pos.lon] : [map.getCenter().lat, map.getCenter().lng], wd = new Date().getDay(); let d = addDays(wd === 6 ? (new Date().getHours() < 11 ? 0 : 1) : wd === 0 ? (new Date().getHours() < 11 ? 0 : 6) : 6 - wd), run = 0, extra = {}, miss = false;
  if (!here && map.getZoom() < 7) return ask('¿Desde dónde sales?', 'Pulsa el botón de tu posición, o acerca el mapa a la zona donde quieres ir.', 'Ver el mapa', () => go('map'));
  dlg(`<div class="head"><div><h2>¿Dónde voy?</h2><span class="small mut">${here ? 'Cerca de ti' : 'Alrededor del centro del mapa'}, ordenado por el tiempo</span></div><button class="x" data-x aria-label="Cerrar">${X}</button></div>
    <div class="chips" id="wd">${[0, 1, 2, 3, 4, 5, 6].map(n => { const v = addDays(n); return `<button data-d="${v}"${v === d ? ' class="on"' : ''}>${n === 0 ? 'Hoy' : n === 1 ? 'Mañana' : cap1(noon(v).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric' }).replace('.', '').replace(',', ''))}</button>`; }).join('')}</div><div class="chips" id="wk" style="margin-top:6px">${[['', 'Todo'], ...Object.entries(KDO)].map(([k, t]) => `<button data-k="${k}"${k === S.k ? ' class="on"' : ''}>${t}</button>`).join('')}</div>
    <div class="row" style="margin-top:6px"><select id="wr" aria-label="Distancia">${[15, 30, 60, 120, 250].map(r => `<option value="${r}"${r === S.r ? ' selected' : ''}>Hasta ${r} km</option>`).join('')}</select><select id="wg" aria-label="Grado máximo de ferrata">${[1, 2, 3, 4, 5, 6].map(g => `<option value="${g}"${g === S.g ? ' selected' : ''}>Hasta K${g}</option>`).join('')}</select></div><div id="wl" aria-live="polite"></div><p class="small mut">Distancia en línea recta. Previsión de Open-Meteo.com (CC BY 4.0) y rutas © autores de Camptocamp. Es orientativa: mira el cielo y los avisos oficiales antes de salir.</p>`);
  const my = dseq, still = n => D.open && dseq === my && n === run;
  const draw = async () => {
    const n = ++run, box = $('#wl'); $('#wg').hidden = !!S.k && S.k !== 'X'; box.innerHTML = '<div class="wait"><img src="mascota.webp" alt=""><p>El gallo está mirando el cielo…</p></div>'; const rad = S.r * 1000;
    let l = pickOf(o, candidates(o, rad, S.k, S.g).filter(c => (!c.crag || !isShut(c.crag, noon(d))) && (!S.k || c.k === S.k))).slice(0, 60); miss = false;
    if (!S.k || S.k === 'R') { try { extra[S.r] = extra[S.r] || await ideas(o, rad); } catch { miss = true; } if (!still(n)) return; const seen = new Set(l.map(c => plain(c.n))); l = l.concat((extra[S.r] || []).filter(c => !seen.has(plain(c.n))).slice(0, 30)); }
    if (!l.length) { box.innerHTML = `<p class="rule">${miss ? 'No se ha podido buscar. Comprueba la conexión.' : 'No hay nada por aquí con esos filtros. Prueba con más distancia.'}</p>`; return; }
    let w; try { w = await forecasts(l.map(c => c.a)); } catch { if (still(n)) box.innerHTML = '<p class="rule">Sin conexión no puedo comparar el tiempo. Prueba otra vez con cobertura.</p>'; return; } if (!still(n)) return;
    for (const c of l) c.o = outlook(w(c.a), d, c.k, c.need); l = l.filter(c => c.o); const sc = c => c.o.v * 100 - (c.todo ? 25 : 0) + (c.done ? 30 : 0) + (c.blind ? 60 : 0) + c.dd / rad * 30 - Math.min(8, c.o.hours) * 2; l.sort((a, b) => sc(a) - sc(b)); const g = l.filter(c => c.o.v === 0).length, top = l.slice(0, 30);
    box.innerHTML = `<p class="rule${l.some(c => c.o.v < 2) ? '' : ' bad'}"><b>${dayName(d)}: ${g ? g === 1 ? '1 sitio con buen tiempo' : `${num(g)} sitios con buen tiempo` : l.some(c => c.o.v === 1) ? 'día justo. Mira bien las horas' : 'mal día. Mejor quedarse en casa'}.</b>${miss ? ' No he podido buscar rutas nuevas.' : ''}</p>${top.map((c, i) => `<button class="item wi" data-i="${i}"><i class="sem s${c.o.v}">${['✓', '!', '✕'][c.o.v]}</i><div><strong>${esc(c.n)}</strong><span class="small">${esc(c.o.late ? 'Sin horas de luz' : c.o.v === 2 ? cap1(c.o.why.join(', ')) : [`De ${c.o.from}:00 a ${c.o.to}:00`, ...(c.o.v ? [c.o.why.length ? `${c.o.bad >= c.o.to ? 'después ' : 'ojo: '}${c.o.why[0]}` : c.o.care[0]] : [])].filter(Boolean).join(', '))}</span><span class="small mut">${esc([KDO[c.k], c.sub, `a ${farTxt(c.dd)}`].filter(Boolean).join(', '))}</span></div>${c.todo ? '<i class="tick w">★</i>' : c.done ? '<i class="tick">✓</i>' : ''}</button>`).join('')}`;
    box.querySelectorAll('[data-i]').forEach(b => b.onclick = () => { const c = top[b.dataset.i]; oneDay(c, w(c.a), d); });
  };
  const chips = (id, a, f) => $(id).querySelectorAll('button').forEach(b => b.onclick = () => { $(id).querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); f(b.dataset[a]); draw(); }); chips('#wd', 'd', v => { d = v; }); chips('#wk', 'k', v => { S.k = v; keep(); });
  { const c = $('#wd .on'); if (c) c.parentElement.scrollLeft = c.offsetLeft - 60; } $('#wr').onchange = e => { S.r = +e.target.value; keep(); draw(); }; $('#wg').onchange = e => { S.g = +e.target.value; keep(); draw(); }; draw();
}
const outOf = c => ({ n: c.n, a: [+c.a[0].toFixed(5), +c.a[1].toFixed(5)], k: c.k, src: c.src, ref: c.id, sub: c.sub || '', need: c.need, ...(c.f ? { f: { ...c.f, alt: undefined } } : {}) });
function openOut(o) { // abre la ficha del sitio, si sigue existiendo
  const spotOnly = () => { D.close(); closeSheet(); setChase(false); go('map'); map.setView(o.a, 14, { animate: false }); shown.addLayer(L.marker(o.a, { interactive: false, icon: L.divIcon({ className: '', html: '<div class="pls"></div>', iconSize: [54, 54] }) })); toast(o.n); };
  if (follow || rec.state.meta) return toast('Termina antes la ruta que tienes en marcha');
  leavePlan(() => { if (o.src === 'r' && index.some(r => r.id === o.ref)) { D.close(); closeSheet(); view(o.ref); } else if (o.src === 'e' && cragOf(o.ref)) openBook(o.ref); else if (o.src === 'x' && baseF(o.ref)) openF(baseF(o.ref)); else if (o.src === 'n' && o.f) { D.close(); go('map'); map.setView(o.a, 13, { animate: false }); openLive(o.f); } else spotOnly(); });
}
function oneDay(c, w, d) {
  const days = w.daily.time.filter(t => t >= addDays(0)).map(t => ({ t, o: outlook(w, t, c.k, c.need) })).filter(x => x.o), cur = days.find(x => x.t === d) || days[0]; if (!cur) return;
  const ss = c.face ? sunOnWall(noon(cur.t), c.a[0], c.a[1], c.face) : null;
  dlg(`<div class="head"><div><h2>${esc(c.n)}</h2><span class="small mut">${esc([KDO[c.k], c.sub, c.dd != null && `a ${farTxt(c.dd)}`].filter(Boolean).join(', '))}</span></div><button class="x" data-x aria-label="Cerrar">${X}</button></div>
    <div class="wkd">${days.map(x => `<button data-t="${x.t}" class="s${x.o.v}${x === cur ? ' on' : ''}" aria-label="${esc(`${dayName(x.t)}, ${VTXT[x.o.v]}`)}"><b>${cap1(noon(x.t).toLocaleDateString('es-ES', { weekday: 'short' }).slice(0, 2))}</b><span>${+x.t.slice(8)}</span></button>`).join('')}</div>
    <div class="fd v${cur.o.v}"><b>${dayName(cur.t)}: ${VTXT[cur.o.v]}</b>${barsHtml(cur.o)}<span class="small">${esc(outText(cur.o))}.${ss ? ` ${esc(sunText(ss))}` : ''}</span></div>${c.blind ? '<p class="small mut">Nadie ha publicado su grado. Averígualo antes de ir.</p>' : ''}
    <div class="row"><button class="b go" id="oplan">Apuntar salida</button><button class="b" id="oopen">Ver ficha</button></div><div class="row"><button class="b" id="oback">Volver a la lista</button></div>`);
  D.querySelectorAll('[data-t]').forEach(b => b.onclick = () => oneDay(c, w, b.dataset.t)); $('#oplan').onclick = () => editOut({ ...outOf(c), d: cur.t }); $('#oopen').onclick = () => openOut(outOf(c)); $('#oback').onclick = whereTo;
}

// ---- Salidas: quedar con gente ----
function editOut(o) {
  const v = x => esc(x ?? '');
  dlg(`<h2>${o.id ? 'Editar salida' : 'Nueva salida'}</h2><label for="on1">Dónde</label><input type="text" id="on1" maxlength="120" value="${v(o.n)}"><div class="row"><div><label for="od1">Día</label><input type="date" id="od1" value="${v(o.d || addDays(1))}" min="${addDays(0)}"></div><div style="flex:0 0 118px"><label for="oh1">Hora</label><input type="time" id="oh1" value="${v(o.h || '09:00')}"></div></div><label for="op1">Punto de encuentro</label><input type="text" id="op1" maxlength="160" value="${v(o.p)}" placeholder="Bar de la plaza, aparcamiento…"><label for="ow1">Quién viene</label><input type="text" id="ow1" maxlength="200" value="${v(o.w)}" placeholder="Nombres"><label for="ot1">Notas</label><textarea id="ot1" maxlength="1500" placeholder="Llevar cuerda, comida para todos…">${v(o.t)}</textarea><div class="row"><button class="b" data-x>Volver</button><button class="b go" id="ok">Guardar</button></div>`);
  $('#ok').onclick = () => { const n = $('#on1').value.trim(), d = $('#od1').value; if (!n) return toast('Pon dónde vais'); if (!/^\d{4}-\d\d-\d\d$/.test(d)) return toast('Pon el día'); const x = { ...o, id: o.id || newId(), n, d, h: $('#oh1').value, p: $('#op1').value.trim(), w: $('#ow1').value.trim(), t: $('#ot1').value.trim() }, old = outs; outs = outs.filter(y => y.id !== x.id).concat(x); if (!saveOuts()) { outs = old; return; } if (tab === 'lib') renderLib(); showOut(x); };
}
const isPast = o => o.d < addDays(0);
function showOut(o) {
  const past = isPast(o); let wt = '';
  dlg(`<div class="head"><div><h2>${esc(o.n)}</h2><span class="small mut">${esc([KDO[o.k], o.sub].filter(Boolean).join(', '))}</span></div><button class="x" data-x aria-label="Cerrar">${X}</button></div><p class="when"><b>${esc(dayName(o.d))}</b>${o.h ? ` a las ${esc(o.h)}` : ''}</p>${o.p ? `<p><b>Quedamos en:</b> ${esc(o.p)}</p>` : ''}${o.w ? `<p><b>Vienen:</b> ${esc(o.w)}</p>` : ''}${o.t ? `<p style="white-space:pre-line;overflow-wrap:anywhere">${esc(o.t)}</p>` : ''}
    ${past ? '<div class="row"><button class="b go" id="oyes">¡Hecha!</button><button class="b" id="ono">No salió</button></div>' : '<div id="owx"></div><div class="row"><button class="b go" id="oinv">Invitar a la gente</button></div>'}<div class="tiles">${tile('oop', 'Ver ficha', 'Abrirla en el mapa')}${tile('ogo', 'Cómo llegar', 'Con tu app de mapas')}${past ? '' : tile('okit', 'Material', 'Repasar la mochila')}${tile('oed', 'Editar', 'Día, hora y notas')}</div><div class="row"><button class="b warn" id="odel">Eliminar salida</button></div>`);
  const on = bindIn(D), my = dseq, drop = () => { const old = outs; outs = outs.filter(x => x.id !== o.id); if (!saveOuts()) { outs = old; return false; } if (tab === 'lib') renderLib(); return true; };
  on('oop', () => openOut(o)); on('ogo', () => { N.openUri(`geo:${o.a[0]},${o.a[1]}?q=${o.a[0]},${o.a[1]}(${encodeURIComponent(o.n)})`); }); on('okit', () => kit(o.k === 'X' ? 'ferrata' : o.k === 'E' ? undefined : 'all')); on('oed', () => editOut(o)); on('odel', () => ask('¿Eliminar esta salida?', `Se quitará «${o.n}» de tus salidas. El sitio no se borra.`, 'Eliminar', () => { if (drop()) toast('Salida eliminada'); }));
  on('ono', () => { if (drop()) { D.close(); toast('Otra vez será'); } });
  on('oyes', () => { if (!drop()) return; D.close(); if (o.src === 'x' && baseF(o.ref)) { const f = baseF(o.ref); logF(f, () => { if (tab === 'lib') renderLib(); }); $('#fld').value = o.d; if (o.w) $('#flw').value = o.w.slice(0, 80); return; } if (o.src === 'r') { const r = load(`r_${o.ref}.json`, null); if (r) { r.done = true; putRoute(r); if (openRoute && openRoute.id === r.id) openRoute.done = true; if (tab === 'lib') renderLib(); } } toast('¡Bien hecho!'); });
  on('oinv', () => N.shareText([`¿Te vienes? ${o.n}${o.sub ? ` (${o.sub})` : ''}`, `${cap1(noon(o.d).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' }))}${o.h ? ` a las ${o.h}` : ''}`, o.p && `Quedamos en: ${o.p}`, o.w && `Vamos: ${o.w}`, wt && `Tiempo previsto: ${wt}`, o.t, `Mapa: https://www.openstreetmap.org/?mlat=${o.a[0]}&mlon=${o.a[1]}#map=14/${o.a[0]}/${o.a[1]}`].filter(Boolean).join('\n')));
  if (past) return; const box = $('#owx'), far = Math.round((noon(o.d) - noon(addDays(0))) / 864e5); if (far > 14) { box.innerHTML = '<p class="small mut">La previsión saldrá aquí cuando falten dos semanas.</p>'; return; }
  box.innerHTML = '<p class="mut">Mirando la previsión…</p>'; forecasts([o.a], far > 6 ? 16 : 8).then(w => { if (!D.open || dseq !== my) return; const x = outlook(w(o.a), o.d, o.k, o.need); if (!x) { box.innerHTML = ''; return; } wt = `${VTXT[x.v]}. ${outText(x)}`; box.innerHTML = `<div class="fd v${x.v}"><b>${cap1(VTXT[x.v])}</b>${barsHtml(x)}<span class="small">${esc(outText(x))}.${far > 5 ? ' Falta mucho: vuelve a mirarlo unos días antes.' : ''}</span></div>`; }).catch(() => { if (D.open && dseq === my) box.innerHTML = '<p class="small mut">Sin conexión no puedo ver la previsión.</p>'; });
}
const outRow = o => `<button class="item" data-o="${esc(o.id)}"><span class="ref dt"><b>${+o.d.slice(8)}</b>${noon(o.d).toLocaleDateString('es-ES', { month: 'short' }).replace('.', '')}</span><div><strong>${esc(o.n)}</strong><span class="small ${isPast(o) ? 'low' : 'mut'}">${esc(isPast(o) ? '¿La hicisteis?' : [dayName(o.d).split(',')[0], o.h, o.w && `con ${o.w}`].filter(Boolean).join(', '))}</span></div></button>`;
const wireOuts = root => root.querySelectorAll('[data-o]').forEach(b => b.onclick = () => { const o = outs.find(x => x.id === b.dataset.o); if (o) showOut(o); });
const sortOuts = () => outs.slice().sort((a, b) => (a.d + a.h).localeCompare(b.d + b.h));
function listOuts() {
  const l = sortOuts(), p = l.filter(isPast), n = l.filter(o => !isPast(o));
  dlg(`<div class="head"><h2 style="flex:1">Mis salidas</h2><button class="x" data-x aria-label="Cerrar">${X}</button></div>${n.map(outRow).join('') || '<div class="wait"><img src="mascota.webp" alt=""><p>No tienes ninguna salida apuntada. Busca un sitio con buen tiempo y queda con tu gente.</p></div>'}${p.length ? `<h2 class="sub">Ya pasadas</h2>${p.map(outRow).join('')}` : ''}<div class="row"><button class="b go" id="ownew">¿Dónde voy?</button></div>`); wireOuts(D); $('#ownew').onclick = whereTo;
}
function nextOut() { const o = sortOuts().find(x => isPast(x) || x.d <= addDays(7)); return o ? `<div class="nxt">${outRow(o)}</div>` : ''; } // en Guardado, lo mas proximo
const planPlace = c => editOut(outOf(c));
function planRoute(r) { const st = r.stats || Geo.stats(r.pts), sv = !r.temp && index.some(x => x.id === r.id), fer = !sv && r.fer && baseF(r.fer), m = /^c2c-(\d+)$/.exec(r.id || ''); planPlace(fer ? { k: 'X', id: r.fer, src: 'x', n: r.name, a: fer.a, sub: kName(kOf(fer)), need: 3 } : { k: r.act === 'Vía ferrata' ? 'X' : 'R', id: r.id, src: sv ? 'r' : m ? 'n' : 'p', n: r.name, a: r.pts[0], sub: `${km(st.dist)} km${st.max != null ? `, +${num(st.up)} m` : ''}`, need: Math.max(2, Math.ceil(Geo.estimate(st) / 3600)), ...(m ? { f: { key: r.id, src: 'c2c', id: +m[1], act: r.act, kind: r.act, ref: '', name: r.name, line: true, lat: r.pts[0][0], lon: r.pts[0][1], link: r.link } } : {}) }); }
function outToday() { // un aviso al dia al entrar en la app
  const o = sortOuts().find(x => x.d === addDays(0) || x.d === addDays(1)); if (!o || settings.outSeen === addDays(0) || rec.state.meta) return; settings.outSeen = addDays(0); keep(); setTimeout(() => { if (!D.open) toast(`${dayName(o.d)}${o.h ? ` a las ${o.h}` : ''}: ${o.n}`); }, 2600);
}
