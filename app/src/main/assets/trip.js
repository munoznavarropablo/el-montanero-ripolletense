'use strict';
// Plan de salida, bateria, luz, estado del camino y de las vias, proyectos y temporizador
// ---- Anochecer, calculado en el movil ----
let duskMemo = null;
function dusk(lat, lon, from = Date.now()) {
  if (duskMemo && duskMemo.k === [Math.round(lat * 5), Math.round(lon * 5), Math.floor(from / 9e5)].join()) return duskMemo.t;
  let t = null, up = sunAt(from, lat, lon).alt > -.83; for (let m = 2; m <= 1440; m += 2) { const on = sunAt(from + m * 6e4, lat, lon).alt > -.83; if (up && !on) { t = from + m * 6e4; break; } up = on; }
  duskMemo = { k: [Math.round(lat * 5), Math.round(lon * 5), Math.floor(from / 9e5)].join(), t }; return t;
}
// ---- Linea de bateria y luz mientras grabas ----
function power() {
  const s = rec.state, l = rec.pts[rec.pts.length - 1], o = []; if (!s.meta) return ''; if (pulseLive()) o.push(pulseLive());
  if (s.bat > 0) {
    const used = (s.meta.bat || 0) - s.bat, h = (Date.now() - s.meta.start) / 36e5; let x = `Batería ${s.bat} %`;
    if (s.chg) x += ', cargando'; else if (s.meta.bat && used >= 3 && h > .4) x += `, para unas ${num(Math.min(99, s.bat / (used / h)))} h más`;
    o.push(`<span${s.bat <= 20 && !s.chg ? ' class="low"' : ''}>${x}</span>`);
  }
  if (s.recording && !s.paused && pos && !fresh(45000)) o.push('<span class="low">Sin señal GPS</span>');
  if (l) { const d = dusk(l[0], l[1]); if (d && d - Date.now() < 432e5) o.push(`<span${d - Date.now() < 54e5 ? ' class="low"' : ''}>Anochece a las ${hour(d)}</span>`); }
  return o.length ? `<p class="pw">${o.join('')}</p>` : '';
}

// ---- Plan de salida ----
const hhmm = t => { const d = new Date(t); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const atHour = (v, from = Date.now()) => { if (!/^\d\d:\d\d$/.test(v)) return 0; const d = new Date(from); d.setHours(+v.slice(0, 2), +v.slice(3), 0, 0); if (+d <= from) d.setDate(d.getDate() + 1); return +d; };
function trip(r) {
  const p = settings.trip; if (p && p.limit > Date.now() - 864e5) return tripNow();
  const now = Date.now(), secs = r ? Geo.estimate(r.stats || Geo.stats(r.pts)) * 1.25 : 4 * 3600, back = Math.ceil((now + secs * 1000) / 9e5) * 9e5, last = settings.tripWho || {};
  dlg(`<h2>Avisar de mi plan</h2><p class="small">Deja dicho a alguien dónde vas y a qué hora preocuparse. Se manda por WhatsApp, SMS o lo que uses.</p>
    <label for="pw1">Dónde vas</label><input type="text" id="pw1" maxlength="160" value="${esc(r ? r.name : '')}" placeholder="Ruta, sector o zona">
    <div class="row"><div><label for="pt1">Dar la vuelta</label><input type="time" id="pt1" value="${hhmm(now + (back - now) / 2)}"></div><div><label for="pt2">Vuelvo sobre</label><input type="time" id="pt2" value="${hhmm(back)}"></div></div>
    <label for="pt3">Si no sabes de mí, llama al 112 a las</label><input type="time" id="pt3" value="${hhmm(back + 72e5)}">
    <label for="pw2">Con quién vas</label><input type="text" id="pw2" maxlength="160" value="${esc(last.who || '')}" placeholder="Solo, o nombres y teléfonos"><label for="pw3">Coche y dónde lo dejas</label><input type="text" id="pw3" maxlength="160" value="${esc(last.car || '')}" placeholder="Modelo, color, aparcamiento">
    <p class="small mut">El móvil te recordará las dos primeras horas, con unos minutos de margen. La app no avisa a nadie por su cuenta: tu contacto tiene que estar pendiente.</p><div class="row"><button class="b" data-x>Cancelar</button><button class="b go" id="ok">Enviar plan</button></div>`);
  $('#ok').onclick = () => {
    const where = $('#pw1').value.trim(), b = atHour($('#pt2').value), who = $('#pw2').value.trim(), car = $('#pw3').value.trim(); if (!where) return toast('Escribe dónde vas'); if (!b) return toast('Pon la hora de vuelta');
    let turn = atHour($('#pt1').value), limit = atHour($('#pt3').value, b); if (turn > b) turn = 0; if (!limit) limit = b + 72e5;
    const s = r ? r.pts[0] : fresh() ? [pos.lat, pos.lon] : null, st = r && (r.stats || Geo.stats(r.pts)), dy = t => new Date(t).toDateString() === new Date().toDateString() ? '' : ` del ${new Date(t).toLocaleDateString('es-ES', { day: 'numeric', month: 'long' })}`;
    settings.trip = { where, turn, back: b, limit }; settings.tripWho = { who, car }; keep(); N.remind(String(turn), String(b)); D.close();
    N.shareText([`Voy a: ${where}`, st && `${km(st.dist)} km${st.max != null ? `, +${num(st.up)} m` : ''}`, `Vuelvo sobre las ${hour(b)}${dy(b)}.`, who && `Con: ${who}`, car && `Coche: ${car}`, s && `${r ? 'Inicio de la ruta' : 'Salgo de'}: ${s[0].toFixed(5)}, ${s[1].toFixed(5)} https://www.openstreetmap.org/?mlat=${s[0].toFixed(5)}&mlon=${s[1].toFixed(5)}#map=15/${s[0].toFixed(5)}/${s[1].toFixed(5)}`, `Si a las ${hour(limit)}${dy(limit)} no sabes nada de mí y no contesto, llama al 112 y dales estos datos.`].filter(Boolean).join('\n'));
    if (tab === 'rec') renderRec(true);
  };
}
function tripNow() {
  const p = settings.trip, late = Date.now() > p.back;
  dlg(`<h2>${late ? '¿Ya has vuelto?' : 'Tu plan de hoy'}</h2><p><b>${esc(p.where)}</b></p><p>${p.turn > Date.now() ? `Dar la vuelta a las ${hour(p.turn)}. ` : ''}Vuelta sobre las ${hour(p.back)}. Aviso al 112 a las ${hour(p.limit)}.</p><div class="row"><button class="b go" id="tk">Ya he vuelto</button></div><div class="row"><button class="b" id="tl">Voy a tardar más</button><button class="b" id="tn">Anular plan</button></div><div class="row"><button class="b" data-x>Cerrar</button></div>`);
  const end = () => { settings.trip = null; keep(); N.remind('0', '0'); D.close(); if (tab === 'rec') renderRec(true); };
  $('#tk').onclick = () => { const w = p.where; end(); N.shareText(`Ya he vuelto de ${w}, todo bien.`); };
  $('#tn').onclick = () => { end(); toast('Plan anulado. Díselo a tu contacto.'); };
  $('#tl').onclick = () => { const m = Math.max(Date.now(), p.back) - p.back + 36e5; p.back += m; p.limit += m; keep(); N.remind(String(p.turn), String(p.back)); D.close(); if (tab === 'rec') renderRec(true); N.shareText(`Voy bien, pero tardaré más. Vuelvo sobre las ${hour(p.back)}. Si a las ${hour(p.limit)} no sabes de mí, llama al 112.${fresh() ? ` Estoy en ${pos.lat.toFixed(5)}, ${pos.lon.toFixed(5)}` : ''}`); };
}
const tripBar = () => settings.trip ? `<button class="rule trip${Date.now() > settings.trip.back ? ' bad' : ''}" id="tbar">${Date.now() > settings.trip.back ? `Dijiste que volvías a las ${hour(settings.trip.back)}. Avisa de que estás bien.` : `Plan enviado. Vuelta sobre las ${hour(settings.trip.back)}`}</button>` : '';

// ---- Estado del camino o de la via, siempre con fecha ----
const COND = { route: ['En buen estado', 'Barro', 'Nieve o hielo', 'Árboles caídos', 'Tramo cortado', 'Mal señalizado', 'Fuente seca', 'Otra cosa'], via: ['En buen estado', 'Falta un seguro', 'Seguro flojo o gastado', 'Reunión en mal estado', 'Roca suelta', 'Presa rota', 'Mojada', 'Otra cosa'] };
const ago = d => { const n = Math.round((Date.now() - new Date(d + 'T12:00')) / 864e5); return n <= 0 ? 'hoy' : n === 1 ? 'ayer' : n < 45 ? `hace ${n} días` : n < 700 ? `hace ${Math.round(n / 30.4)} meses` : `hace ${Math.round(n / 365)} años`; };
const oldCond = d => Date.now() - new Date(d + 'T12:00') > 90 * 864e5;
function condHtml(l, title) {
  const s = (l || []).slice().sort((a, b) => b.d.localeCompare(a.d));
  return `<div class="cnd"><div class="bar" style="margin:0"><b>${title}</b><button class="b" id="cadd">Apuntar</button></div>${s.length ? s.slice(0, 4).map((c, i) => `<p${i ? ' class="mut small"' : ''}><b>${esc(c.k)}</b>, ${ago(c.d)}${c.t ? `. ${esc(c.t)}` : ''}${!i && oldCond(c.d) ? ' <span class="low">Puede haber cambiado.</span>' : ''}</p>`).join('') : '<p class="mut small">Nada apuntado todavía.</p>'}</div>`;
}
function condAdd(kind, done, back) {
  dlg(`<h2>${kind === 'via' ? 'Estado de la vía' : 'Estado del camino'}</h2><label for="ck">Cómo está</label><select id="ck">${COND[kind].map(k => `<option>${k}</option>`).join('')}</select><label for="cd">Día</label><input type="date" id="cd" value="${ymd()}" max="${ymd()}"><label for="ct2">Detalles</label><textarea id="ct2" maxlength="600" placeholder="${kind === 'via' ? 'Tercera chapa, tuerca suelta' : 'Desde el collado hasta la fuente'}"></textarea><div class="row"><button class="b" id="cb">Volver</button><button class="b go" id="ok">Guardar</button></div>`);
  $('#cb').onclick = () => back ? back() : D.close(); $('#ok').onclick = () => done({ d: $('#cd').value || ymd(), k: $('#ck').value, t: $('#ct2').value.trim() });
}
const condText = l => (l || []).map(c => `Estado (${c.d}): ${c.k}${c.t ? `. ${c.t}` : ''}`).join('\n');

// ---- Proyectos ----
function projects() {
  const l = crags.flatMap(c => c.climbs.map((v, i) => ({ c, v, i }))).filter(x => x.v.state === 'proj').map(x => { const g = x.v.log || []; return { ...x, n: g.reduce((a, e) => a + (e.n || 1), 0), last: g.map(e => e.d).sort().pop() || '' }; }).sort((a, b) => b.last.localeCompare(a.last));
  dlg(`<div class="head"><div><h2>Proyectos</h2><span class="small mut">${l.length ? `${l.length} ${l.length === 1 ? 'abierto' : 'abiertos'}` : ''}</span></div><button class="x" data-x aria-label="Cerrar">${X}</button></div>${l.map((x, k) => `<button class="via" data-g="${k}">${gBadge(x.v.grade)}<div>${esc(x.v.name)}<span>${esc([x.c.name, x.n ? `${x.n} ${x.n === 1 ? 'intento' : 'intentos'}` : 'sin probar', x.last && ago(x.last)].filter(Boolean).join(', '))}</span></div></button>`).join('') || '<p>Abre una vía y pulsa «Es proyecto» para tenerla aquí.</p>'}`);
  D.querySelectorAll('[data-g]').forEach(b => b.onclick = () => { const x = l[b.dataset.g]; showVia(x.c, x.i); });
}

// ---- Temporizador: descanso entre pegues o series ----
let tick = null;
function timer() {
  clearInterval(tick); const s = settings.timer || { w: 7, r: 3, n: 6 };
  dlg(`<div class="head"><div><h2>Temporizador</h2></div><button class="x" id="tx2" aria-label="Cerrar">${X}</button></div><div id="tbox"><p class="small">Descanso entre pegues</p><div class="row">${[2, 3, 5, 10].map(m => `<button class="b" data-m2="${m}">${m} min</button>`).join('')}</div>
    <p class="small" style="margin-top:18px">Series</p><div class="row">${[['w', 'Trabajo (s)', s.w], ['r', 'Pausa (s)', s.r], ['n', 'Veces', s.n]].map(([k, t, v]) => `<div><label for="t${k}">${t}</label><input type="number" id="t${k}" min="1" max="600" inputmode="numeric" value="${v}"></div>`).join('')}</div><div class="row"><button class="b go" id="tgo">Empezar series</button></div><p class="small mut">Avisa con sonido y vibración. Mantiene la pantalla encendida: no bloquees el móvil.</p></div>`);
  const v = (k, d) => Math.max(1, Math.min(600, parseInt($('#t' + k).value) || d));
  D.querySelectorAll('[data-m2]').forEach(b => b.onclick = () => runTimer([['Descansa', b.dataset.m2 * 60]]));
  $('#tgo').onclick = () => { const t = settings.timer = { w: v('w', 7), r: v('r', 3), n: Math.min(60, v('n', 6)) }; keep(); const q = [['Prepárate', 5]]; for (let i = 1; i <= t.n; i++) { q.push([`Aprieta, ${i} de ${t.n}`, t.w]); if (i < t.n) q.push(['Suelta', t.r]); } runTimer(q); };
  $('#tx2').onclick = () => D.close();
}
function runTimer(q) {
  let i = 0, end = Date.now() + q[0][1] * 1000, said = 0; N.keepScreen(true);
  const stop = () => { clearInterval(tick); tick = null; if (!follow) N.keepScreen(false); };
  $('#tbox').innerHTML = '<p class="tl" id="tl1"></p><p class="tn" id="tn1"></p><div class="row"><button class="b" id="tst">Parar</button></div>'; $('#tst').onclick = () => { stop(); timer(); };
  const f = () => {
    if (!D.open || !$('#tn1')) return stop();
    while (Date.now() >= end) { if (++i >= q.length) { stop(); N.buzz(true); $('#tl1').textContent = '¡Ya!'; $('#tn1').textContent = '0:00'; $('#tst').textContent = 'Otra vez'; return; } N.buzz(false); end += q[i][1] * 1000; said = 0; }
    const s = Math.ceil((end - Date.now()) / 1000); $('#tl1').textContent = q[i][0]; $('#tn1').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    if (q.length === 1 && s === 10 && !said) { said = 1; N.buzz(false); }
  };
  clearInterval(tick); tick = setInterval(f, 200); f();
}
