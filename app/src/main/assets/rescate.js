// Si la app no arranca (un fallo, o un visor web muy viejo), al menos se puede actualizar, sacar una copia y mandar el informe.
// Escrito en JavaScript antiguo a proposito y sin depender de ningun otro archivo.
var fallo = false;
window.addEventListener('error', function (e) { if (!window.arrancada && e.message && !/ResizeObserver/.test(e.message)) fallo = true; });
window.addEventListener('load', function () {
  setTimeout(function () {
    if (window.arrancada && !fallo) return;
    var N = window.Native, d = document.createElement('div'), msg;
    d.setAttribute('style', 'position:fixed;left:0;top:0;right:0;bottom:0;z-index:99999;overflow:auto;padding:28px 22px;background:#f4e4c1;color:#211d1a;font:17px/1.45 sans-serif');
    function add(tag, text, style) { var e = document.createElement(tag); e.textContent = text; if (style) e.setAttribute('style', style); d.appendChild(e); return e; }
    function button(text, f) { add('button', text, 'display:block;width:100%;margin:12px 0;padding:15px;font:bold 17px sans-serif;color:#fcf3dc;background:#b3241a;border:0;border-radius:10px').onclick = f; }
    add('h1', 'La app no ha podido arrancar', 'font-size:25px;margin:0 0 10px');
    add('p', 'Tus rutas siguen guardadas en el móvil. No la desinstales: haz antes una copia. Si se estaba grabando una salida, la grabación va aparte.');
    msg = add('p', '', 'font-weight:bold;min-height:1.4em');
    window.App = window.App || {};
    window.App.update = function (u) { msg.textContent = u ? 'Bajando la versión ' + u.name + '…' : u === null ? 'No hay versión nueva todavía. Envía el informe para que se corrija.' : 'No se ha podido comprobar. Mira la conexión.'; if (u) N.installUpdate(String(u.sha256 || '')); };
    window.App.updateState = function (s) { msg.textContent = { perm: 'Permite instalar desde esta app, vuelve y pulsa otra vez.', ok: 'Confirma la instalación.', sig: 'Esta versión lleva otra firma y no se puede instalar encima.' }[s] || 'No se ha podido descargar.'; };
    window.App.backedUp = function (ok) { if (!ok) msg.textContent = 'No se ha podido hacer la copia.'; };
    window.App.back = function () { return false; };
    button('Buscar versión nueva', function () { msg.textContent = 'Comprobando…'; N.checkUpdate(true); });
    button('Hacer copia de seguridad', function () { msg.textContent = 'Preparando la copia…'; N.backup('El Montañero Ripolletense copia'); });
    button('Enviar informe', function () { N.shareText('No arranca\n' + N.status() + '\n' + N.crash() + '\n' + N.read('errors.json')); });
    button('Volver a intentarlo', function () { location.reload(); });
    add('p', 'Si vuelve a pasar, actualiza «Android System WebView» en Play Store.', 'font-size:15px');
    document.body.appendChild(d); N.ready();
  }, 800);
});
