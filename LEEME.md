# El Montañero Ripolletense

App Android personal para grabar, guardar y seguir rutas. Sin cuentas ni servidor: todo se queda en el móvil.

## Conseguir el APK

**Con Android Studio (gratis):** abre esta carpeta con *File > Open*, espera a que termine de sincronizar, conecta el móvil por USB con la depuración activada y pulsa *Run*. Para obtener el archivo: *Build > Build APK(s)*; queda en `app/build/outputs/apk/debug/app-debug.apk`.

**Con GitHub:** cada subida a `main` compila la app, la firma y la publica en *Releases*. La app del móvil lo detecta y ofrece actualizar. Hay que subir `versionCode` y `versionName` en `app/build.gradle` y contar los cambios en `NOVEDADES.md`.

La firma está en el secreto `KEYSTORE_B64` del repositorio. No la subas nunca como archivo y guarda una copia: sin ella no se puede actualizar.

## Antes de fiarte de ella en la montaña

Haz una prueba de media hora cerca de casa con la pantalla apagada. En los ajustes de batería de El Montañero Ripolletense, elige «Sin restricciones».

## Dónde está cada cosa

- `app/src/main/assets/`: interfaz (`app.js`, `app.css`) y cálculos (`geo.js`).
- `app/src/main/assets/climb.js`: lectura de sectores y vías de escalada.
- `app/src/main/assets/info.js`: relieve, pendientes, punto pulsado, fotos y opiniones.
- `app/src/main/assets/vivo.js`: mapa vivo (celdas que se cargan solas), fichas de sitios y mis cimas.
- `app/src/main/assets/fiesta.js`: medallas, celebraciones, ruta en marcha y pantalla de carga.
- `app/src/main/assets/ferlista.js`: directorio de ferratas (datos © colaboradores de OpenStreetMap, ODbL, y Camptocamp, CC BY-SA 3.0).
- `app/src/main/assets/ferdatos.js` y `ferrata.js`: lectura de ferratas, y sus pantallas.
- `app/src/main/assets/salida.js`: «¿Dónde voy?» y agenda de salidas.
- `app/src/main/assets/esclista.js`: directorio de sectores, vías y rocódromos (datos © colaboradores de OpenStreetMap, ODbL, y Camptocamp, CC BY-SA 3.0; fotos de los croquis en Wikimedia Commons, con su autor y licencia).
- `app/src/main/assets/escu.js`: pantallas de escalada.
- `app/src/main/assets/camino.js` y `ruta.js`: firme, cruces, retocar y unir rutas (cálculos y pantallas).
- `app/src/main/assets/guias.js`: chapas y reuniones en los croquis, guía en PDF, favoritos, grados y brújula.
- `app/src/main/assets/c2ctopo.js`: lista de croquis libres de Camptocamp (© sus autores, CC BY-SA 3.0). Las imágenes se bajan al abrirlas.
- `app/src/main/assets/brillo.js`: iconos de los botones, cabecera con cielo, animaciones y efectos. No guarda datos.
- `datretos.js`: cimas de los retos (Wikidata, CC0) y zonas de aludes (EAWS, CC0). `retos.js`: retos, meta del mes, huella y resumen del año.
- `alud.js`: parte de aludes del Pirineo (ICGC, Aludes Aragón, Météo-France y Andorra, reunidos por EAWS en avalanche.report).
- `motor3d.js` y `tresde.js`: el mapa en 3D. El primero pide y dibuja el mundo (teselas, sombras, árboles, nubes) y el segundo es lo que se toca (gestos, vuelo, a pie, vídeo).
- `relieve.js` y `cimasra.js`: alturas del terreno y cimas a la vista con la cámara.
- `sonido.js`, `snd/` y `Sonido.java`: los sonidos de la app y los avisos en ruta. Todos los sonidos están hechos para esta app.
- `ambiente.js`: el tiempo encima del mapa, el estilo cartel y los gestos.
- `pulso.js` y `Pulse.java`: pulsómetro Bluetooth. Las pulsaciones no salen del móvil.
- `grupo.js` y `Grupo.java`: posiciones del grupo, cifradas, por ntfy.sh. Los dos archivos tienen que cifrar igual.
- `comu.js`: comunidad. Lee `comunidad.json` de la raíz del repositorio; no lo borres al copiar una versión nueva.
- `app/src/main/assets/arranque.js`: último en cargarse, pone la app en marcha.
- `app/src/main/assets/sources.js`: IGN, Camptocamp y Refuges.info.
- `app/src/main/assets/crag.js`: ficha de sector, croquis, acceso, sol, diario y material.
- `app/src/main/assets/trip.js`: plan de salida, batería, estado de caminos y vías, proyectos y temporizador.
- `app/src/main/assets/setup.js`: ajustes, comprobaciones, informe de errores y copia completa.
- `app/src/main/assets/camper.js`: sitios de furgo y camper.
- `TrackService.java`: grabación en segundo plano y aviso de desvío.
- `MainActivity.java`: permisos, archivos y mapas sin cobertura.

## Datos y licencias

Caminos: BRouter. Tiempo y altitud: Open-Meteo.com (CC BY 4.0, uso no comercial). Lugares: Nominatim. Senderos oficiales: © Instituto Geográfico Nacional y FEDME (CC BY 4.0). Rutas de montaña y sectores: © autores de Camptocamp (CC BY-SA 3.0). Refugios y sus comentarios: Refuges.info (CC BY-SA 2.0). Relatos de salidas: cada autor en Camptocamp (CC BY-NC-ND 3.0: solo mientras la app sea gratuita y sin publicidad). Fotos: Wikimedia Commons, con autor y licencia en cada una. Resúmenes: Wikipedia (CC BY-SA 4.0). Pendientes: Terrain Tiles (EU-DEM, SRTM). Relieve del 3D: Mapterhorn, con el MDT02 del © Instituto Geográfico Nacional (CC BY 4.0) y las demás fuentes de https://mapterhorn.com/attribution. Foto aérea de Francia: © IGN Géoplateforme (Licence Ouverte 2.0). Satélite: Mapterhorn (Copernicus Sentinel). Escalada: © colaboradores de OpenStreetMap (ODbL) y OpenBeta (CC0). Mapas: © Instituto Geográfico Nacional (CC BY 4.0) y © colaboradores de OpenStreetMap (ODbL). Mapa de senderos © OpenTopoMap (CC-BY-SA). Leaflet (BSD-2). Tipografías Barlow y Ranchers (OFL).
