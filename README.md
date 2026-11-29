# Plaza Independencia — Tandil (recorrido 3D, uso personal)

three.js + Vite. Datos del mapa: © OpenStreetMap contributors (ODbL). Texturas: ambientCG (CC0).

## Correr

```
npm install
npm run dev
```

## Controles

- **PC:** WASD / flechas caminar · Shift correr · clic captura el mouse (Esc lo suelta) · rueda zoom · V vista libre (doble clic en un edificio = su id)
- **Celular:** joystick a la izquierda (a fondo = correr) · arrastrar a la derecha = cámara · pellizco = zoom

Personaje: Quaternius, Ultimate Modular Men Pack (CC0), en `public/models/`.

## Datos (sólo si querés regenerarlos)

| Comando | Qué hace |
|---|---|
| `npm run fetch-osm` | Baja la zona desde Overpass → `data/osm-raw.json` |
| `npm run build-map` | Procesa → `public/data/map.json` (manzanas, calles, edificios, plaza) |
| `npm run fetch-textures` | Baja las texturas PBR → `public/textures/` |

## Edificios reales (satélite + Street View)

- Plantas: OSM + Google Open Buildings (vía Overture). Para actualizarlas:
  `python -m overturemaps download --bbox=-59.1421,-37.3328,-59.1316,-37.3245 -f geojson --type=building -o data/overture-buildings.geojson` y `npm run build-map`.
- Alturas y colores de pared medidos con las capturas de Street View: `npm run sv-heights` → `public/data/heights.json`.
- Modelos 3D propios (Meshy u otros, .obj+png o .glb) en `public/models/meshy/<nombre>/`; se ven en http://localhost:5173/models.html y se asignan en `landmarks`, `placedModels` (por coordenadas) o `plaza.glorietaModel` de `src/config.js`.
- Modelos muy pesados (p. ej. "image to 3D"): `node --max-old-space-size=8192 tools/model-simplify.mjs <entrada.obj> public/models/meshy/<nombre> 40000` y reducir la textura a 2048 px.

## Plaza calcada desde la panorámica de drone

1. `node --max-old-space-size=8192 tools/pano-ortho.mjs "<panorámica 360>.jpg" data/ortho/plaza_ortho.jpg 4000 2.0 0` → vista cenital.
2. `node tools/ortho-calib.mjs` → calibra contra el mapa (puntos de control dentro del script).
3. `node --max-old-space-size=8192 tools/ortho-trace.mjs` → `public/data/plaza-trace.json` (suelo y árboles). Control visual: `data/ortho/trace_debug.jpg`.
4. En `src/config.js`, `plaza.useTrace` lo activa.

## Look y rendimiento (fase 5)

- Post-proceso (bloom, ACES, grading cálido, viñeta): `post` en `src/config.js`.
- Luz de tarde, cielo y bruma: `sun`, `sky`, `fog`. Sierras y ciudad lejana: `horizon`.
- Postes, árboles de vereda y paradas de colectivo: `streetProps`.
- Calidad: `quality.preset` (`auto` usa `low` en celulares), resolución dinámica, tecla **F** muestra FPS.

## Kit de fachadas estilo San Andreas (modo por defecto)

Módulos repetibles (planta baja, pisos, remates, pared lisa) recortados de las capturas de Street View.
- Vetar módulos: con `npm run dev` abierto, http://localhost:5173/kit.html, y después `npm run kit-build`.
- Cambiar cuáles se usan: `tools/kit-selection.json` (números de `streetview/kit_cand/`), y `npm run kit-build`.
- Ajustes (locales, toldos, tanques, pretiles...): `facades.kit` en `src/config.js`. `facades.mode` cambia a fotos reales o procedural.

## Fachadas con Street View (fase 3)

La clave va en `.env` (`GOOGLE_STREETVIEW_API_KEY=...`). Ya está todo bajado; esto es sólo para rehacerlo.

| Comando | Qué hace |
|---|---|
| `npm run sv-panos` | Busca panoramas cada ~10 m por todas las calles (gratis) |
| `npm run sv-fetch -- --go` | Baja 2 capturas candidatas por tramo de fachada → `streetview/raw/` |
| `npm run sv-rectify` | Recorta y endereza cada candidata → `streetview/rect/` |
| `npm run sv-auto` | Elige sola la captura más de frente y limpia de cada tramo (no toca lo elegido a mano; `-- --max=1.5` = más exigente) |
| *revisión (opcional)* | Con `npm run dev` abierto: http://localhost:5173/review.html (se guarda solo en `streetview/selection.json`) |
| `npm run sv-pack` | Junta las elegidas en `public/facades/` (correrlo después de revisar) |

Si cambiás `buildings.seed`, `lotWidth` o `lotDepth` en el config cambian los lotes y hay que rehacer desde `sv-fetch`.

## Ajustes

Todo lo visual está en `src/config.js` (comentado). Vite recarga solo al guardar.
Doble clic sobre un edificio muestra su `id` para usar en `buildings.overrides`.

## Archivos

- `tools/` scripts de Node (OSM, texturas)
- `src/world/layout.js` cordones, líneas de edificación, lotes y alturas
- `src/world/streets.js` asfalto, veredas, cordones, pintura
- `src/world/buildings.js` edificios extruidos + fachadas procedurales
- `src/world/plaza.js` pasto, senderos, fuente (base; detalle en fase 4)
- `src/world/cars.js` autos estacionados (instanciados)
- `.env` clave de Street View (fase 3; no se sube a ningún lado)
