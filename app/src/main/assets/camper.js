'use strict';
// Furgo y camper: areas, campings, parkings que las admiten y servicios (OpenStreetMap), mas los sitios propios
const VAN = { area: ['Área de autocaravanas', 'A'], camp: ['Camping', 'C'], park: ['Parking', 'P'], serv: ['Agua y vaciado', 'S'], own: ['Sitio mío', 'M'] };
const SERV = { water: 'Agua potable', dump: 'Vaciado', power: 'Electricidad', toilets: 'Aseos', shower: 'Duchas' };
let vans = load0('vans.json').filter(v => v && v.id && VAN[v.kind] && isFinite(v.lat) && isFinite(v.lon) && v.lat != null && v.lon != null).map(v => ({ ...v, name: String(v.name || VAN[v.kind][0]), s: v.s || {} })), foundVans = null, vanOn = false, vanKind = '', vanPins = null;
function load0(f) { const s = window.Native.read(f); try { const j = s ? JSON.parse(s) : []; return Array.isArray(j) ? j : []; } catch { window.Native.write(f.replace('.json', '_roto.json'), s); return []; } } // danado: se aparta, no se pisa
const mineVan = id => vans.find(v => v.id === id);
const yn = v => v == null ? null : !/^(no|none)$/i.test(v);
const metres = v => { const m = /^\s*(\d+(?:[.,]\d+)?)\s*(m)?\s*$/.exec(v || ''); return m ? +m[1].replace(',', '.') : null; };
const vanQuery = b => `[out:json][timeout:40];(nwr["tourism"~"^(caravan_site|camp_site)$"](${b});nwr["amenity"="parking"]["motorhome"~"^(yes|designated)$"](${b});nwr["amenity"="parking"]["caravan"~"^(yes|designated)$"](${b});nwr["amenity"~"^(sanitary_dump_station|water_point)$"](${b}););out center tags 600;`;
function vansFromOsm(els) {
  return els.map(e => {
    const t = e.tags || {}, lat = e.lat ?? e.center?.lat, lon = e.lon ?? e.center?.lon;
    if (lat == null || /^(private|no|permit)$/.test(t.access || '')) return null;
    const kind = t.tourism === 'caravan_site' ? 'area' : t.tourism === 'camp_site' ? 'camp' : t.amenity === 'parking' ? 'park' : 'serv';
    if (kind === 'camp' && (t.group_only === 'yes' || t.backcountry === 'yes' || [t.motorhome, t.motorhomes, t.caravan, t.caravans].includes('no'))) return null; // solo tiendas o grupos
    return { id: `osm-${e.type}${e.id}`, src: 'osm', kind, name: t.name || (t.amenity === 'water_point' ? 'Toma de agua' : t.amenity === 'sanitary_dump_station' ? 'Punto de vaciado' : VAN[kind][0]), lat, lon,
      s: { water: t.amenity === 'water_point' ? t.drinking_water !== 'no' : yn(t.drinking_water ?? t.water_point), dump: t.amenity === 'sanitary_dump_station' || yn(t.sanitary_dump_station), power: yn(t.power_supply ?? t.electricity), toilets: yn(t.toilets), shower: yn(t.shower) },
      fee: t.charge || (yn(t.fee) == null ? '' : yn(t.fee) ? 'De pago' : 'Gratis'), cap: t['capacity:motorhome'] || t.capacity || '', stay: t.maxstay || '', height: metres(t.maxheight), hours: t.opening_hours || '', web: /^https?:\/\//.test(t.website || t['contact:website'] || '') ? t.website || t['contact:website'] : '', tel: t.phone || t['contact:phone'] || '', note: t.description || '' };
  }).filter(Boolean);
}
const lowVan = v => v.height && settings.vanH && v.height < settings.vanH + .1;
function drawVans() {
  if (!vanPins) vanPins = L.layerGroup().addTo(map); vanPins.clearLayers(); const seen = new Set();
  for (const v of vans.concat(foundVans || [])) {
    if (seen.has(v.id) || (vanOn && vanKind && v.kind !== vanKind)) continue; seen.add(v.id);
    vanPins.addLayer(L.marker([v.lat, v.lon], { title: v.name, icon: L.divIcon({ className: '', html: `<div class="van v${VAN[v.kind][1]}${mineVan(v.id) ? ' sv' : ''}"><svg viewBox="0 0 24 24"><path d="M3 16.5V8q0-1.5 1.5-1.5H15l4 4.5 2 .8v4.7z"/><circle cx="7.5" cy="17" r="1.8"/><circle cx="16.5" cy="17" r="1.8"/><path d="M7 10.5h6"/></svg></div>`, iconSize: [32, 32] }) }).on('click', () => plan ? planTap({ latlng: { lat: v.lat, lng: v.lon } }) : showVan(mineVan(v.id) || v)));
  }
}
async function findVans() {
  if (map.getZoom() < 9) return toast('Acerca más el mapa a la zona que te interesa');
  toast('Buscando sitios para la furgo…'); const m = map.getCenter(), c = [m.lat, m.lng];
  let l; try { l = vansFromOsm(await overpass(vanQuery(box().join()))); } catch { return toast('No se ha podido buscar. Comprueba la conexión y prueba otra vez.'); }
  if (!idleMap()) return;
  closeSheet(); vanKind = ''; foundVans = l.map(v => ({ ...v, d: Geo.dist(c, [v.lat, v.lon]) })).sort((a, b) => a.d - b.d); vanOn = true; go('map'); drawVans();
}
const vanFacts = v => [VAN[v.kind][0] !== v.name && VAN[v.kind][0], v.fee, v.d != null && `a ${km(v.d)} km`, lowVan(v) && `${v.height <= settings.vanH ? 'no cabes' : 'muy justo'}: ${num(v.height, 1)} m`].filter(Boolean).join(', ');
const vanRow = (v, a) => `<button class="item" ${a}><span class="ref v${VAN[v.kind][1]}">${{ area: 'Área', camp: 'Camping', park: 'Parking', serv: 'Agua', own: 'Mío' }[v.kind]}</span><div><strong>${esc(v.name)}</strong><span class="small ${lowVan(v) ? 'low' : 'mut'}">${esc(vanFacts(v))}</span></div></button>`;
function renderVanSheet() {
  const cnt = {}; foundVans.forEach(v => { cnt[v.kind] = (cnt[v.kind] || 0) + 1; }); const l = foundVans.filter(v => !vanKind || v.kind === vanKind);
  sheet.hidden = false; sheet.scrollTop = 0;
  sheet.innerHTML = `<div class="head"><div><h2>${foundVans.length ? `${num(foundVans.length)} ${foundVans.length === 1 ? 'sitio' : 'sitios'} para la furgo` : 'No hay sitios registrados aquí'}</h2><span class="small mut">${foundVans.length ? 'Del más cercano al más lejano. © colaboradores de OpenStreetMap' : 'Aleja el mapa y busca otra vez, o añade el tuyo.'}</span></div><button class="x" id="close" aria-label="Cerrar">${X}</button></div>
    ${Object.keys(cnt).length > 1 ? `<div class="chips"><button data-k=""${vanKind ? '' : ' class="on"'}>Todos</button>${Object.keys(VAN).filter(k => cnt[k]).map(k => `<button data-k="${k}"${vanKind === k ? ' class="on"' : ''}>${VAN[k][0]} <span>(${cnt[k]})</span></button>`).join('')}</div>` : ''}
    ${l.slice(0, 150).map((v, i) => vanRow(v, `data-i="${i}"`)).join('')}<div class="row"><button class="b" id="vadd">Añadir un sitio mío</button></div>`;
  const chip = sheet.querySelector('.chips .on'); if (chip) chip.parentElement.scrollLeft = chip.offsetLeft - 60;
  $('#close').onclick = closeSheet; $('#vadd').onclick = () => editVan();
  sheet.querySelectorAll('[data-k]').forEach(b => b.onclick = () => { vanKind = b.dataset.k; renderVanSheet(); drawVans(); });
  sheet.querySelectorAll('[data-i]').forEach(b => b.onclick = () => { const v = l[b.dataset.i]; setChase(false); map.setView([v.lat, v.lon], Math.max(14, map.getZoom())); showVan(mineVan(v.id) || v); });
}
function showVan(v) {
  const saved = mineVan(v.id), sv = Object.entries(SERV).filter(([k]) => v.s[k] != null);
  dlg(`<div class="head"><div><h2>${esc(v.name)}</h2><span class="small mut">${esc([VAN[v.kind][0], v.fee, v.rate && `${v.rate} de 5`].filter(Boolean).join(', '))}</span></div><button class="x" data-x aria-label="Cerrar">${X}</button></div>
    ${v.height ? `<p class="rule${lowVan(v) ? ' bad' : ''}">Altura máxima ${num(v.height, 1)} m${lowVan(v) ? `. Tu furgo mide ${num(settings.vanH, 2)} m: ${v.height <= settings.vanH ? 'no cabes' : 'pasas muy justo'}.` : ''}</p>` : ''}
    ${sv.length ? `<div class="srv">${sv.map(([k, n]) => `<span class="${v.s[k] ? '' : 'no'}">${v.s[k] ? n : `Sin ${n[0].toLowerCase() + n.slice(1)}`}</span>`).join('')}</div>` : v.kind === 'own' ? '' : '<p class="mut">No constan los servicios que tiene.</p>'}
    ${[v.cap && `Plazas: ${esc(v.cap)}`, v.stay && `Estancia máxima: ${esc(v.stay)}`, v.hours && `Horario: ${esc(v.hours)}`].filter(Boolean).map(x => `<p>${x}</p>`).join('')}${v.note ? `<p style="white-space:pre-line;overflow-wrap:anywhere">${esc(v.note)}</p>` : ''}
    <div class="row"><button class="b go" id="ngo">Cómo llegar</button><button class="b" id="nsv">${saved ? 'Editar' : 'Guardar'}</button></div>
    ${v.tel || v.web ? `<div class="row">${v.tel ? '<button class="b" id="ntel">Llamar</button>' : ''}${v.web ? '<button class="b" id="nweb">Ver web</button>' : ''}</div>` : ''}${saved ? '<div class="row"><button class="b warn" id="ndel">Eliminar</button></div>' : ''}
    <p class="small mut">Que salga aquí no garantiza que se pueda dormir. Mira la señalización y la normativa del municipio, y si es espacio protegido, la del parque.</p>`);
  const on = bindIn(D);
  on('ngo', () => { D.close(); N.openUri(`geo:${v.lat},${v.lon}?q=${v.lat},${v.lon}(${encodeURIComponent(v.name)})`); }); on('ntel', () => { N.openUri('tel:' + v.tel.split(';')[0].replace(/[^\d+]/g, '')); }); on('nweb', () => { N.openUri(v.web); });
  on('nsv', () => { if (saved) return editVan(saved); const { d, ...o } = v; if (saveVan(o)) { showVan(o); toast('Guardado, disponible sin conexión'); } });
  on('ndel', () => ask('¿Eliminar este sitio?', `Se borrarán «${v.name}» y tus notas.`, 'Eliminar', () => { vans = vans.filter(x => x.id !== v.id); save('vans.json', vans); drawVans(); if (tab === 'lib') renderLib(); toast('Sitio eliminado'); }));
}
function saveVan(v) { vans = vans.filter(x => x.id !== v.id).concat(v); drawVans(); if (tab === 'lib') renderLib(); return save('vans.json', vans); }
function editVan(v) {
  const live = pos && Date.now() - pos.t < 15000, m = map.getCenter(), n = v || { name: '', kind: 'own', s: {}, fee: '', height: null, note: '', rate: 0 };
  dlg(`<h2>${v ? 'Editar sitio' : 'Nuevo sitio'}</h2><label for="nn">Nombre</label><input type="text" id="nn" maxlength="120" value="${esc(n.name)}"><label for="nk">Tipo</label><select id="nk">${Object.entries(VAN).map(([k, x]) => `<option value="${k}"${n.kind === k ? ' selected' : ''}>${x[0]}</option>`).join('')}</select>
    ${v ? '' : `<label for="nw">Dónde está</label><select id="nw">${live ? '<option value="me">Donde estoy ahora</option>' : ''}<option value="map">En el centro del mapa</option></select>`}
    <div style="margin-top:10px">${Object.entries(SERV).map(([k, x]) => `<label class="chk ln"><input type="checkbox" data-s="${k}"${n.s[k] ? ' checked' : ''}><b style="font-weight:500">${x}</b></label>`).join('')}</div>
    <div class="row"><div><label for="nf">Precio</label><input type="text" id="nf" maxlength="60" placeholder="Gratis" value="${esc(n.fee)}"></div><div><label for="nh">Altura máx. (m)</label><input type="text" id="nh" inputmode="decimal" maxlength="5" value="${n.height ? num(n.height, 2) : ''}"></div></div>
    <label for="nr">Tu valoración</label><select id="nr">${['Sin valorar', '1 de 5', '2 de 5', '3 de 5', '4 de 5', '5 de 5'].map((x, i) => `<option value="${i}"${(n.rate || 0) === i ? ' selected' : ''}>${x}</option>`).join('')}</select><label for="nx">Notas</label><textarea id="nx" placeholder="Llano, tranquilo, pasa camión a las 7…">${esc(n.note)}</textarea><div class="row"><button class="b" data-x>Cancelar</button><button class="b go" id="ok">Guardar</button></div>`);
  $('#ok').onclick = () => {
    const name = $('#nn').value.trim(); if (!name) return toast('Ponle un nombre al sitio');
    const s = { ...n.s }; D.querySelectorAll('[data-s]').forEach(b => { const k = b.dataset.s; if (b.checked) s[k] = true; else if (s[k]) s[k] = false; });
    const me = !v && $('#nw').value === 'me', o = { ...(v || { id: 'own-' + newId(), src: 'own', lat: +(me ? pos.lat : m.lat).toFixed(6), lon: +(me ? pos.lon : m.lng).toFixed(6) }), name, kind: $('#nk').value, s, fee: $('#nf').value.trim(), height: metres($('#nh').value), rate: +$('#nr').value, note: $('#nx').value.trim() };
    if (saveVan(o)) { showVan(o); toast('Sitio guardado'); }
  };
}
function renderVanLib() {
  $('#library').innerHTML = `${brand(vans.length)}${libTabs()}<div class="bar"><h1>Mis sitios</h1></div><div class="row" style="margin:0 0 12px"><button class="b go" id="vfind">Buscar sitios</button><button class="b" id="vnew">Nuevo sitio</button></div>
    ${vans.slice().sort((a, b) => (b.rate || 0) - (a.rate || 0) || a.name.localeCompare(b.name, 'es')).map(({ d, ...v }) => vanRow(v, `data-w="${esc(v.id)}"`)).join('') || '<div class="empty"><img src="mascota.webp" alt=""><div><h2>Todavía no hay sitios</h2><p>Búscalos en el mapa o guarda ese rincón que ya conoces.</p></div></div>'}
    <div class="row"><button class="b" id="vimp">Importar</button>${vans.length ? '<button class="b" id="vexp">Compartir mis sitios</button>' : ''}</div>
    <details${settings.vanH ? '' : ' open'}><summary>Altura de mi furgo${settings.vanH ? `: ${num(settings.vanH, 2)} m` : ''}</summary><label for="vh" class="small">En metros</label><input type="text" id="vh" inputmode="decimal" maxlength="5" placeholder="Por ejemplo, 2,60" value="${settings.vanH ? num(settings.vanH, 2) : ''}"><p class="small mut" style="margin:6px 0 12px">Te aviso si un sitio tiene un gálibo más bajo.</p></details>`;
  wireTabs(); $('#vnew').onclick = () => editVan(); $('#vfind').onclick = () => { go('map'); findVans(); }; $('#vimp').onclick = () => N.pickGpx();
  $('#vh').onchange = e => { const m = metres(e.target.value); if (e.target.value.trim() && (!m || m < 1 || m > 5)) return toast('Escribe la altura en metros, por ejemplo 2,60'); settings.vanH = m; keep(); renderVanLib(); };
  if (vans.length) $('#vexp').onclick = () => { if (!N.shareClimbs('El Montañero Ripolletense - sitios de furgo', JSON.stringify({ montanero: 1, sitios: vans }))) toast('No se ha podido crear el archivo'); };
  document.querySelectorAll('[data-w]').forEach(b => b.onclick = () => showVan(mineVan(b.dataset.w)));
}
function importVans(j) {
  const t = (v, n = 200) => String(v ?? '').slice(0, n), l = (Array.isArray(j.sitios) ? j.sitios : []).filter(v => v && v.name && VAN[v.kind] && isFinite(v.lat) && isFinite(v.lon) && Math.abs(v.lat) <= 90 && Math.abs(v.lon) <= 180).map(v => ({ id: /^[\w-]{1,80}$/.test(v.id) ? v.id : 'own-' + newId(), src: v.src === 'osm' ? 'osm' : 'own', kind: v.kind, name: t(v.name), lat: +v.lat, lon: +v.lon, s: Object.fromEntries(Object.keys(SERV).filter(k => typeof v.s?.[k] === 'boolean').map(k => [k, v.s[k]])), fee: t(v.fee), cap: t(v.cap, 40), stay: t(v.stay, 60), hours: t(v.hours), height: +v.height > 0 ? +v.height : null, web: /^https?:\/\//.test(v.web) ? t(v.web, 500) : '', tel: t(v.tel, 60), note: t(v.note, 5000), rate: Math.min(5, Math.max(0, Math.round(+v.rate) || 0)) }));
  if (!l.length) return toast('Ese archivo no contiene sitios');
  const add = l.filter(v => !mineVan(v.id)); vans = vans.concat(add); save('vans.json', vans); drawVans(); libMode = 'van'; go('lib');
  toast(add.length ? `${add.length === 1 ? '1 sitio importado' : `${add.length} sitios importados`}${add.length < l.length ? '. Los que ya tenías no se han tocado' : ''}` : 'Ya tenías todos esos sitios');
}
