// =============================================================================
//  CONFIG — todo lo que se puede ajustar a mano. Guardá y el navegador recarga.
//  Unidades: metros, grados, colores en hex (0xRRGGBB).
// =============================================================================

const cfg = {
  // ---------------------------------------------------------------------------
  // LOOK: preset de estilo que pisa luz, cielo, bruma, post-proceso y mugre (ver `looks` al final).
  // 'sa' = San Andreas (bruma turquesa, colores apagados, luz plana, todo mate) · 'base' = el de antes.
  // Para comparar sin tocar esto: agregá ?look=base (o ?look=sa) a la dirección.
  // ---------------------------------------------------------------------------
  look: 'sa',

  // ---------------------------------------------------------------------------
  // CALLES
  // ---------------------------------------------------------------------------
  streets: {
    roadWidth: 10,            // ancho de calzada (cordón a cordón)
    widthByName: {            // anchos particulares por calle (opcional)
      // 'General Pinto': 11,
      // 'Belgrano': 11,
    },
    sidewalkWidth: 3.2,       // ancho de vereda (cordón a línea de edificación)
    // vereda de vainillas (tools/vereda-texture.mjs). 'sidewalk' = la baldosa anterior
    sidewalkTexture: 'vereda',
    sidewalkColor: 0xe6d6a6,  // color claro de las vainillas (amarillo pálido)
    // líneas de vainillas rojas: distancia desde el cordón (o desde la línea de
    // edificación con fromLot) y ancho, en metros. [] = sin líneas
    sidewalkStripes: [{ offset: 0.2, width: 0.2 }],
    stripeColor: 0xb4574a,
    curbColor: 0x74777c,      // cordón de granito (cara y faja de arriba)
    curbWidth: 0.15,          // ancho de la faja de granito sobre el borde (m)
    // rampas en cada punta de senda peatonal: muesca en el cordón con vainillas amarillas
    ramps: { enabled: true, width: 0.9, flare: 0.3, depth: 0.7, color: 0xe0b54a },
    curbHeight: 0.16,         // altura del cordón
    curbCornerRadius: 4.5,    // radio de las esquinas redondeadas del cordón

    // 'asphalt' = todo asfalto; 'osm' = adoquines donde OSM dice cobblestone/sett
    surface: 'asphalt',
    // adoquines (textura del usuario, public/textures/adoquin): calzada a menos de aroundPlaza m de la
    // manzana de la plaza, más las calles enteras de 'streets' (nombres). tile = m por repetición
    // (12 hileras: ~12 cm cada una); tint = tono que multiplica la textura (0xffffff = tal cual)
    // fromOSM: también todas las calles que OpenStreetMap marca como adoquín (cobblestone/sett): en la zona
    // son casi todas; quedan de asfalto 9 de Julio y un tramo de San Martín (la foto satelital no alcanza
    // para distinguirlo: adoquín y asfalto se ven del mismo gris)
    cobbles: { enabled: true, fromOSM: true, aroundPlaza: 18, streets: [], tile: 1.45, tint: 0xffffff, piece: 4, extraWidth: 1 },

    markings: {
      enabled: true,
      color: 0xf2efe6,        // pintura blanca (un poco gastada)
      centerDash: true,       // línea central discontinua
      dashLength: 3,
      dashGap: 5,
      lineWidth: 0.14,
      crosswalks: true,       // sendas peatonales en las esquinas
      crosswalkDepth: 3.2,    // largo de la senda (en el sentido de la calle)
      stripeWidth: 0.5,
      stripeGap: 0.55,
    },
  },

  // ---------------------------------------------------------------------------
  // EDIFICIOS
  // ---------------------------------------------------------------------------
  buildings: {
    floorHeight: 3,           // altura de cada piso
    groundFloorExtra: 0.8,    // la planta baja es más alta que los pisos
    defaultLevels: 2,         // si OSM no dice building:levels (≈ 6 m)

    // Plantas reales: OSM + Google Open Buildings (detectadas por satélite, vía Overture).
    // Alturas: OSM o medidas con Street View (npm run sv-heights); si no hay, se sortean.
    // Lotes generados: true = siempre, false = nunca, 'auto' = sólo manzanas casi sin datos
    useMeasuredHeights: true, // usar public/data/heights.json (alturas y colores medidos con Street View)
    fillLots: 'auto',
    fillCoverageBelow: 0.12,  // 'auto': rellena si los edificios conocidos cubren menos de esto de la manzana
    // línea de edificación: ningún edificio se mete en la vereda, y los bordes que quedan a menos
    // de estos metros de la línea se pegan a ella ("imán"); 0 = sólo recortar lo que se pasa
    snapDistance: 3.0,        // plantas de satélite (Google)
    osmSnapDistance: 3.0,     // edificios de OpenStreetMap
    lotWidth: [7, 14],        // frente de cada lote (mín, máx)
    lotDepth: 20,             // fondo de cada lote
    // pisos de los lotes de relleno: [pisos, probabilidad]
    fillerLevels: [[1, 0.25], [2, 0.42], [3, 0.18], [4, 0.1], [5, 0.05]],
    seed: 7,                  // cambiá la semilla para otra mezcla de alturas/colores

    // Torres identificadas en la captura satelital (por sombra y altura).
    // Se aplica al edificio o lote que contiene ese punto. Corregí pisos o
    // posición a gusto; para encontrar el id/coords de un edificio, hacé
    // doble clic sobre él en la vista y mirá el panel de abajo a la izquierda.
    towers: [
      { name: 'Torre Pinto e Yrigoyen (sombra larga)', lat: -37.327490, lon: -59.137782, levels: 12 },
      { name: 'Edificio con pileta en terraza (Pinto)', lat: -37.327503, lon: -59.137274, levels: 9 },
      { name: 'Torre de ladrillo frente al Correo', lat: -37.327541, lon: -59.136740, levels: 8 },
      { name: 'Hotel Dior', lat: -37.327871, lon: -59.135623, levels: 7 },
      { name: 'Torre de ladrillo Rodríguez/Pinto', lat: -37.327729, lon: -59.134469, levels: 11 },
      { name: 'Edificio Chacabuco y Pinto (norte)', lat: -37.327604, lon: -59.138668, levels: 9 },
      { name: 'Torre Chacabuco oeste 1', lat: -37.329214, lon: -59.138504, levels: 13 },
      { name: 'Torre Chacabuco oeste 2', lat: -37.329338, lon: -59.138199, levels: 13 },
      { name: 'Edificio con pileta (Chacabuco oeste)', lat: -37.328990, lon: -59.138245, levels: 8 },
      { name: 'Plaza Hotel', lat: -37.328227, lon: -59.138281, levels: 6 },
      { name: 'Torre Rodríguez sur', lat: -37.329663, lon: -59.134700, levels: 9 },
      { name: 'Torre Belgrano (extremo este)', lat: -37.329794, lon: -59.134141, levels: 8 },
    ],
    // Ajustes por id de edificio (ids "w123..." = OSM, "L12_3" = lote generado).
    // Ej: { 'L17_4': { levels: 5 }, 'w938217377': { hide: true } }
    overrides: {},

    // Paleta de fachadas (se mezcla con la textura de ventanas)
    facadeColors: [0xe8dcc4, 0xd9c7a7, 0xf1ebe0, 0xc9a68a, 0xb7826a, 0xe3d3b8, 0xcfc6b8, 0xa9a49b, 0xe7c9a1, 0xd8b59a],
    roofColors: [0x8d8a85, 0x9a948b, 0x7d7a76, 0xa39a8c, 0x8a6d5e],
  },

  // ---------------------------------------------------------------------------
  // EDIFICIOS EMBLEMÁTICOS (hechos a mano, forma de OSM)
  // id: el que muestra el doble clic en la vista libre (V). Estilos: 'church',
  // 'belltower' (campanario con cúpula), 'palace' (piedra, balaustrada, pórtico opcional)
  // ---------------------------------------------------------------------------
  landmarks: [
    // La iglesia usa una fachada detallada (torres, frontones, cúpulas, rosetón) centrada
    // entre los dos campanarios de OSM, que reemplaza. facade.width: forzar ancho en m (0 = automático).
    // model: modelo 3D propio (.obj de Meshy o .glb). Si no carga, se usa la fachada generada (facade).
    // Para volver a la generada: borrá la línea model. Ver los modelos: http://localhost:5173/models.html
    { id: 'w904335328', name: 'Parroquia Santísimo Sacramento', style: 'church', color: 0xefe3cc, height: 11, // height = nave (detrás de la fachada)
      // modelWidth 'face': ocupa todo el frente sobre Belgrano (escala pareja: ancho y alto)
      // modelo entero hecho en Blender (tools/blender/iglesia.py): fachada, torres, nave, crucero y casa parroquial
      // v2 (tools/blender/iglesia2.py): elevaciones ortográficas de frente y costados; la v1 era model.glb
      model: 'models/blender/iglesia/model2.glb', modelFit: 'exact', // atrio: usa modelBack (6,3 m, más abajo) para correrla detrás de la línea de OSM
      // el de Meshy (sólo fachada): model: 'models/meshy/iglesia/model.obj', modelFit: 'facade', con lo de abajo
      modelWidth: 'face', modelWidthFactor: 0.92, modelAnchorCorner: true, modelCornerGap: 1.8,
      modelBack: 6.3, modelFront: 0, // modelBack = atrio delante de la iglesia (m)
      naveSetback: 'auto',      // 'auto' = la nave arranca justo donde termina el fondo del modelo (o un número en m)
      modelDepthRatio: 0.3,     // fondo/ancho del modelo de Meshy (para calcular dónde termina)
      // costados: foto real de Street View con la paleta de Meshy (tools/church-texture.mjs)
      naveTexture: 'models/meshy/iglesia/nave.jpg', naveTextureWidth: 6.3, naveBaseColor: 0xa89a86,
      facade: { width: 0, color: 0xf0dcbc, trim: 0xc6a35a, dome: 0xb9bcc2 },
      replaces: ['w938217377', 'w938217378'] },
    // Hotel Dior: hecho en Blender (tools/blender/hotel_dior.py) con frente y costado de ChatGPT
    { id: 'g7832cab905f447', name: 'Hotel Dior', style: 'model', color: 0xd8d2cc, height: 24,
      model: 'models/blender/hotel-dior/model.glb', modelFit: 'exact' },
    { id: 'w938217377', name: 'Campanario izquierdo', style: 'belltower', color: 0xf3efe6, height: 26 },
    { id: 'w938217378', name: 'Campanario derecho', style: 'belltower', color: 0xf3efe6, height: 26 },
    { id: 'w904335331', name: 'Municipalidad', style: 'palace', color: 0xe6d6b6, height: 19, floors: 2, portico: true,
      // hecho en Blender (tools/blender/municipio.py); origen = centro de la línea de fachada (el pórtico sale 1,4 m)
      model: 'models/blender/municipio/model.glb', modelFit: 'exact', modelOrigin: [1.1, -115.05],
      // el de Meshy: model: 'models/meshy/edificio/model.obj', modelFit: 'footprint',
      flags: true, flagColors: [0x75aadb, 0x2f7a3e] },
    // Escuela Manuel Belgrano: hecha en Blender (tools/blender/escuela.py) con el frente de ChatGPT y filtro SA suave
    { id: 'w904335329', name: 'Escuela Manuel Belgrano', style: 'palace', color: 0xdfcfb0, height: 13, floors: 2,
      // modelBack: alineada con el frente de la iglesia (que se corre 6,3 m; la línea de OSM de la escuela ya está 1,9 m atrás)
      model: 'models/blender/escuela/model.glb', modelFit: 'exact', modelBack: 4.45 },
    // Banco (Belgrano y Chacabuco): hecho en Blender (tools/blender/banco2.py) con el frente y costado de Gemini
    { id: 'w904335325', name: 'Banco (Belgrano y Chacabuco)', style: 'palace', color: 0xd8c8a8, height: 13, floors: 2,
      model: 'models/blender/banco/model.glb', modelFit: 'exact', modelBack: 1.5 }, // modelBack: sobresalía 1,5 m de la línea sobre Belgrano
  ],

  // Asignador automático: a cada edificio con frente a la calle (hasta maxLevels pisos y a
  // menos de radius metros del centro de la plaza) le pone casas del catálogo que encajen en
  // el ancho del frente (estiradas entre minScale y maxScale; los frentes anchos llevan varias
  // casas de ~typicalWidth). El volumen generado detrás se recorta clipDepth metros.
  // library: width = ancho real de la fachada (m), height = alto real (m), floors = pisos.
  // Medidas calibradas con las puertas (modernas ~2,4 m, antiguas con banderola ~3,2-3,4 m)
  // y los pisos (3 m); el ancho sale de la proporción del modelo a ese alto.
  autoFacades: {
    enabled: true,
    radius: 9999,             // todo el mapa (240 = sólo las cuadras alrededor de la plaza)
    // carga por distancia: celdas de 'cell' m; a menos de detailRadius se ven los modelos y
    // moldeables (se cargan al acercarse a loadRadius); más lejos, cajas simples con ventanas
    streaming: { cell: 120, detailRadius: 200, loadRadius: 240 },
    maxLevels: 2,             // casas bajas: edificios de hasta tantos pisos
    // escala fija: cada modelo tiene SIEMPRE su alto real (height/stack en metros); para llenar
    // el lote sólo se estira el ancho, entre minScale y maxScale (fixedScale: false = como antes)
    fixedScale: true,
    // empaquetado: cada frente se llena con modelos a su ancho real; lo que sobra se reparte
    // estirando un poco (si es menos de stretchMax m) o va un EDIFICIO MOLDEABLE hecho por
    // código (fillerBuilding.js: ventanas y puerta se acomodan a cualquier ancho y alto)
    fillers: true, stretchMax: 4, minFront: 1.5,          // (moldeables sólo como último recurso)
    // noFillers: en vez de un moldeable, el modelo de al lado se estira para cubrir lo que sobra (en todo el
    // mapa, como ya pasaba en la vuelta de la plaza). false = vuelven los moldeables
    noFillers: true,
    // un edificio del mapa = una pieza (modelo o moldeable del ancho entero) si el frente mide
    // hasta singleMax m; los modelos se pueden estirar hasta singleStretch para entrar
    onePiece: true, singleMax: 20, singleStretch: 1.7,
    // zonas donde NO va ningún edificio (atrios, explanadas, lotes que el mapa inventa): punto en
    // metros del mapa (x este, y norte; doble clic en vista libre muestra coordenadas) y radio en m
    noBuild: [
      { at: [22, -95], r: 7 }, // esquina de la explanada de la Municipalidad
      { at: [51.3, -108.6], r: 6 }, { at: [67.4, -142.4], r: 7 }, // costado de la iglesia sobre Fuerte Independencia (el modelo está corrido 6,3 m y el mapa veía un hueco)
    ],
    // huecos del frente (lotes sin edificio en el mapa): se llenan con moldeables del alto de los
    // vecinos, en partes de ~pieceWidth m, tan hondos como se pueda (hasta maxDepth) sin pisar nada
    fillGaps: true,
    gaps: { minGap: 2.5, pieceWidth: 7.5, maxDepth: 10, defaultHeight: 6.5, touch: 3 },
    // versiones del moldeable (probabilidades) según el alto del hueco:
    // casa = una planta con ventanas · local = comercial (vidriera, cartel, toldo, cortina)
    // antigua / moderna = edificio de varios pisos
    // colores de pared del moldeable (apagados y cálidos, como las paredes de San Andreas)
    // fondo real (m, detrás de la línea) de cada modelo a su escala fija: el edificio viejo se
    // recorta hasta ahí, así no queda encimado con el modelo (medido con los modelos cargados)
    modelDepths: { 'casa-a1': 1.6, 'casa-a2': 0.6, 'casa-a3': 1.0, 'casa-a5': 7.1, 'fachada-1-lo': 5.4, 'fachada-2-lo': 6.5,
      'casa-b1': 2.4, 'casa-b2': 7.7, 'casa-b3': 1.6, 'casa-c3': 3.6, 'casa-a4': 0.7, 'casa-a6': 0.4, 'casa-b4': 0.4,
      'casa-b5': 3.5, 'casa-b6': 4.5, 'casa-e1': 12.5, 'casa-e2': 7.6, 'casa-e3': 8.1,
      't3_nueva_era': 6, 't4_farmacia': 6, 't9_golosinas': 7, 't2_casa_deco': 7, 't5_art_deco': 7, 'c4_balcon_hierro': 8, 'c1_departamentos': 10,
      'r02_cerveceria': 10, 'r04_comercial': 8, 'r06_casona': 8, 'r07_bar_casona': 8, 'r11_local_gris': 8, 'p02_oficina_hormigon': 10,
      'p07_comercial_blanco': 8, 'p08_cafe_oliva': 8, 'c03a_casa_beige': 8, 'c03b_casa_gris': 8, 'b03_bodegon': 8, 'p11_departamentos': 10,
      'a4_blanco_ladrillo': 12,
      'a5_basamento_torres': 6, 'a6_casa_blanca_postigos': 8, 'a7_beige_balcones': 10, 'a2_torre_blanca': 12, 'a3_torre_ladrillo': 11 },
    // estilo y si tiene local en planta baja, de cada modelo: con la clasificación de frentes
    // (public/data/frentes.json) se elige el modelo que más se parece a lo real
    modelTags: { 'casa-a1': ['antigua', false], 'casa-a2': ['antigua', false], 'casa-a3': ['antigua', false], 'casa-a5': ['antigua', false],
      'fachada-1-lo': ['antigua', false], 'fachada-2-lo': ['antigua', false], 'casa-b1': ['moderna', true], 'casa-b2': ['moderna', true],
      'casa-b3': ['antigua', true], 'casa-c3': ['antigua', false], 'casa-a4': ['antigua', false], 'casa-a6': ['antigua', false],
      'casa-b4': ['antigua', true], 'casa-b5': ['moderna', false], 'casa-b6': ['moderna', false], 'casa-e1': ['moderna', true],
      'casa-e2': ['moderna', false], 'casa-e3': ['moderna', true],
      't3_nueva_era': ['antigua', true], 't4_farmacia': ['moderna', true], 't9_golosinas': ['moderna', true], 't2_casa_deco': ['antigua', true],
      't5_art_deco': ['moderna', false], 'c4_balcon_hierro': ['antigua', true], 'c1_departamentos': ['moderna', true], 'k4_esquina_moderna': ['moderna', true],
      'r02_cerveceria': ['moderna', true], 'r04_comercial': ['antigua', true], 'r06_casona': ['antigua', true], 'r07_bar_casona': ['antigua', true],
      'r11_local_gris': ['moderna', true], 'p02_oficina_hormigon': ['moderna', true], 'p07_comercial_blanco': ['moderna', true], 'p08_cafe_oliva': ['moderna', true],
      'c03a_casa_beige': ['antigua', false], 'c03b_casa_gris': ['antigua', false], 'b03_bodegon': ['antigua', true], 'p11_departamentos': ['moderna', true],
      'a4_blanco_ladrillo': ['moderna', true],
      'a5_basamento_torres': ['moderna', true], 'a6_casa_blanca_postigos': ['antigua', false], 'a7_beige_balcones': ['moderna', true], 'a2_torre_blanca': ['moderna', true], 'a3_torre_ladrillo': ['moderna', true],
      'k5_esquina_curva_helados': ['antigua', true], 'k6_esquina_bar_deco': ['antigua', true], 'k7_esquina_gris': ['moderna', true] },
    useFrontData: false,      // (asignador clásico: sorteo entre los modelos que entran) usar la clasificación de frentes (Street View + satélite + mapa) donde exista
    fillerDirt: 0.6,        // mugre pintada del moldeable (1 = como SA original, 0 = limpio)
    fillerPalette: [0xc9b58f, 0xb9965f, 0x8d9aa3, 0xa3ad92, 0xc39478, 0xaaa59b, 0xd6c9ab, 0xa5735a, 0x9fb0b5, 0xcbb9a0],
    fillerStyles: {
      low: { casa: 0.45, local: 0.4, antigua: 0.15 },     // huecos de hasta 6,6 m de alto
      mid: { antigua: 0.4, local: 0.35, moderna: 0.25 },  // 2 pisos
      tall: { moderna: 0.6, local: 0.25, antigua: 0.15 }, // edificios altos (local con pisos arriba)
    },
    typicalWidth: 8, minWidth: 4, minScale: 0.65, maxScale: 1.5,
    // edificios altos (desde tallFrom pisos): modelos con 'stack' = planta baja + piso tipo que se
    // repite hasta la altura real + remate. stack: { ground, top, floors } en fracciones del alto
    // del modelo: ground = dónde termina la parte de abajo, top = dónde empieza el remate,
    // floors = cuántos pisos tipo hay entre los dos (se repite uno solo).
    tallFrom: 3, maxTallLevels: 14, tallTypicalWidth: 12,
    clipDepth: 2.5,
    saStyle: { size: 512, saturation: 1.15 },
    // variedad: tint = cuánto toma cada casa el color de pared real de su edificio (0 = nada);
    // mirror = espejar la mitad de las casas; repeatRadius = no repetir un modelo tan cerca (m)
    tint: 0.35, mirror: true, repeatRadius: 30,
    corners: true,            // esquinas con los modelos de esquina del catálogo (false = se dejan como estaban)
    // modelos fijados en su edificio real (sacados de su captura de Street View): at = punto sobre
    // el frente (m del mapa); va a su ancho, sin espejar ni teñir, y el resto del frente con moldeables
    pins: [
      { model: 'models/blender/tanda/t2_casa_deco/model.glb', at: [94.71, 100.13] },      // Rodríguez, al lado del Dior
      { model: 'models/blender/tanda/t3_nueva_era/model.glb', at: [128.52, 29.35] },      // Rodríguez
      { model: 'models/blender/tanda/t4_farmacia/model.glb', at: [137.34, 10.89] },       // Rodríguez
      { model: 'models/blender/tanda/t9_golosinas/model.glb', at: [-82.49, -146.49] },    // Belgrano y Chacabuco
      { model: 'models/blender/tanda/t5_art_deco/model.glb', at: [-104.39, -90.9] },      // Chacabuco
      // H = alto real (m) para los de piso repetible (en Street View: C1 y E1 ~7 pisos, E2 13)
      { model: 'models/blender/tanda/c1_departamentos/model.glb', at: [-90.45, 51.88], H: 21 },  // Pinto
      { model: 'models/blender/tanda/m_e2/model.glb', at: [-111.4, -76.3], H: 39 },                  // Chacabuco, torre de balcones curvos (tanda4.py; antes Meshy)
      { model: 'models/blender/tanda/m_e3/model.glb', at: [-133.96, -29.5] },                  // Chacabuco, oficina vidriada (tanda4.py)
      { model: 'models/blender/tanda/m_b5/model.glb', at: [-98.87, -102.36] },                // Chacabuco, casa con mansarda (tanda4.py)
      // tanda 2 (vuelta a la plaza, streetview/vuelta/listado.md)
      { model: 'models/blender/tanda/r02_cerveceria/model.glb', at: [88.67, 112.31] },
      // r04 (dulcería y heladería) no entra: el mapa junta ese tramo con el de T2 en un solo edificio de 11,5 m
      { model: 'models/blender/tanda/r06_casona/model.glb', at: [111.89, 63.7] },
      { model: 'models/blender/tanda/r07_bar_casona/model.glb', at: [118.61, 49.63] },
      { model: 'models/blender/tanda/r11_local_gris/model.glb', at: [142.48, -0.33] },
      { model: 'models/blender/tanda/p07_comercial_blanco/model.glb', at: [-66.09, 63.34] },
      { model: 'models/blender/tanda/p08_cafe_oliva/model.glb', at: [-59.57, 66.59] },
      { model: 'models/blender/tanda/c03a_casa_beige/model.glb', at: [-91.13, -117.96] },
      { model: 'models/blender/tanda/c03b_casa_gris/model.glb', at: [-95.47, -108.95] },
      { model: 'models/blender/tanda/b03_bodegon/model.glb', at: [117.94, -51.56] },
      { model: 'models/blender/tanda/p11_departamentos/model.glb', at: [-19.72, 86.46] },
      // tanda 3 (tools/tanda/tanda3.py): el de la recova (los altos van en facadeModels)
      { model: 'models/blender/tanda/a4_blanco_ladrillo/model.glb', at: [-76.06, 58.36] },       // P07
      { model: 'models/blender/tanda/m_e2/model.glb', at: [4.14, 98.36], H: 40 },                    // P12-P13: torre de balcones curvos (como la de Chacabuco)
    ],
    // esquinas fijadas: el modelo de esquina va en el cruce más cercano a 'at' (aunque el edificio tenga más pisos)
    cornerPins: [
      { model: 'models/blender/tanda/k5_esquina_curva_helados/model.glb', at: [146.36, -38.11] }, // B01-B02 Belgrano y Rodríguez
      { model: 'models/blender/tanda/k6_esquina_bar_deco/model.glb', at: [-39.56, 76.56] },       // P10 Pinto
      { model: 'models/blender/tanda/k7_esquina_gris/model.glb', at: [-83.67, -133.45] },         // C02 Chacabuco y Belgrano
    ],
    cornerMaxLevels: 3,      // esquinas de hasta tantos pisos llevan modelo de esquina (3 = entra la K4)
    cornerMaxWidth: 22,       // largo máximo de cada frente de un modelo de esquina (m)
    cornerDistance: 6,        // un frente que llega a menos de esto de la esquina cuenta como esquina (m)
    // variantes de color de cada modelo (sin modelos nuevos): se repinta la pared y la
    // carpintería de madera de la textura. variants = cuántas versiones por modelo (1 = solo la
    // original); en el catálogo se puede poner variants por modelo.
    variants: 4,
    // tonos sutiles: blancos, grises y beiges para la pared; maderas claras y oscuras
    variantWalls: [0xeeebe4, 0xdedbd5, 0xc9c7c2, 0xb4b2ae, 0xe8dfcf, 0xdcd0bb, 0xd2c6b4, 0xf1ece2],
    variantWoods: [0x8a5a34, 0x5e3b22, 0xa8784a, 0x4a3324, 0x6f4a2c, 0xb98c5e],
    library: [
      // tanda 3
      { model: 'models/blender/tanda/m_b5/model.glb', width: 7.1, height: 8.6, floors: 2, saStyle: false, pinOnly: true },  // casa con mansarda (tanda4.py; antes Meshy)
      // tanda 4: edificios altos de la vuelta de la plaza. stack en metros: groundHeight = alto de
      // la parte de abajo (local + 1er piso), floorHeight = alto de cada piso tipo
      { model: 'models/blender/tanda/m_e2/model.glb', width: 14, floors: 9, saStyle: false, stack: { ground: 0.1463, top: 0.8537, floors: 6, groundHeight: 3.6, floorHeight: 2.9 }, front: -2.4, pinOnly: true }, // torre de balcones curvos (Chacabuco) · front = metros hacia la vereda (negativo: retirada; sus balcones sobresalen 3,7 m)
      { model: 'models/blender/tanda/m_e3/model.glb', width: 10.3, floors: 5, height: 17, saStyle: false, pinOnly: true },  // oficina vidriada (Chacabuco) · rare = que salga poco
      // hechos en Blender (tools/blender/*.py): escala exacta, pocos polígonos
      { model: 'models/blender/edificio-522/model.glb', width: 17, height: 14.2, floors: 4, exactFloors: true, variants: 1, mirror: false },  // Belgrano 522: 2 locales + 3 pisos, 1264 triángulos · exactFloors = sólo en edificios de 4 niveles (no se aplasta); sin variantes de color ni espejo (tiene número escrito)
      // tanda 1 hecha en Blender sin IA (tools/tanda/tanda.py: ficha por edificio + biblioteca de texturas).
      // saStyle: false = no achicar su textura (ya viene pintada estilo GTA; el filtro la aplasta a 512)
      { model: 'models/blender/tanda/t3_nueva_era/model.glb', width: 8.8, height: 6.6, floors: 1, saStyle: false, mirror: false },   // portón y cortina verdes, puerta con arco
      { model: 'models/blender/tanda/t4_farmacia/model.glb', width: 9.2, height: 6.8, floors: 1, saStyle: false, mirror: false },    // local de dos arcos
      { model: 'models/blender/tanda/t9_golosinas/model.glb', width: 7.6, height: 7.8, floors: 2, saStyle: false, mirror: false },   // local verde + persianas
      { model: 'models/blender/tanda/t2_casa_deco/model.glb', width: 7.2, height: 8.4, floors: 2, saStyle: false, mirror: false },   // local + balconcito de hierro
      { model: 'models/blender/tanda/t5_art_deco/model.glb', width: 8.6, height: 7.6, floors: 2, saStyle: false },    // casa blanca, cochera de listones
      { model: 'models/blender/tanda/c4_balcon_hierro/model.glb', width: 9.3, height: 12.4, floors: 3, saStyle: false }, // antiguo con balcones de hierro y marquesina
      { model: 'models/blender/tanda/c1_departamentos/model.glb', width: 10.1, floors: 6, saStyle: false, mirror: false,
        stack: { ground: 0.2442, top: 0.9419, floors: 4, groundHeight: 4.2, floorHeight: 3.0 } },                 // departamentos con balcones corridos; kiosco abajo
      // tanda 5 (tools/tanda/tanda5.py): relleno genérico para todo el mapa (reemplaza a los moldeables); tipos que no estaban
      { model: 'models/blender/tanda/n_a6/model.glb', width: 9.1, height: 5.8, floors: 1, saStyle: false },        // casa colorada con postigos
      { model: 'models/blender/tanda/n_almacen/model.glb', width: 8.0, height: 5.2, floors: 1, saStyle: false, mirror: false },   // almacén con toldo a rayas
      { model: 'models/blender/tanda/n_b4/model.glb', width: 7.2, height: 7.6, floors: 2, saStyle: false, mirror: false },        // frente antiguo con café
      { model: 'models/blender/tanda/n_b6/model.glb', width: 6.9, height: 8.4, floors: 2, saStyle: false },        // chalet de ladrillo con portón
      { model: 'models/blender/tanda/n_cochera/model.glb', width: 8.0, height: 6.8, floors: 2, saStyle: false },   // moderna con cochera y balcón
      { model: 'models/blender/tanda/n_ladrillo3/model.glb', width: 9.0, height: 9.8, floors: 3, saStyle: false, mirror: false }, // 3 plantas de ladrillo visto
      { model: 'models/blender/tanda/n_jardin/model.glb', width: 9.0, height: 6.4, floors: 1, saStyle: false },      // casa retirada con jardín y reja
      { model: 'models/blender/tanda/n_vidriado/model.glb', width: 10.0, height: 11.0, floors: 3, saStyle: false, mirror: false },  // oficinas con muro cortina
      { model: 'models/blender/tanda/n_galeria/model.glb', width: 11.0, height: 8.2, floors: 2, saStyle: false, mirror: false },    // galería comercial
      { model: 'models/blender/tanda/n_setentas/model.glb', width: 10.5, floors: 7, saStyle: false, mirror: false,
        stack: { ground: 0.2111, top: 0.8556, floors: 4, groundHeight: 3.8, floorHeight: 2.9 } },          // torre de los 70 de ladrillo oscuro
      // tanda 2 (vuelta a la plaza). pinOnly = sólo en su lugar real (tienen su cartel propio)
      { model: 'models/blender/tanda/r02_cerveceria/model.glb', width: 20, height: 13, floors: 2, saStyle: false, pinOnly: true },
      { model: 'models/blender/tanda/r04_comercial/model.glb', width: 15.2, height: 12, floors: 2, saStyle: false, mirror: false },
      { model: 'models/blender/tanda/r06_casona/model.glb', width: 15.3, height: 13.5, floors: 2, saStyle: false, mirror: false },
      { model: 'models/blender/tanda/r07_bar_casona/model.glb', width: 17.2, height: 10.8, floors: 2, saStyle: false, pinOnly: true },
      { model: 'models/blender/tanda/r11_local_gris/model.glb', width: 16.1, height: 10, floors: 2, saStyle: false, mirror: false },
      { model: 'models/blender/tanda/p02_oficina_hormigon/model.glb', width: 19.4, height: 10.5, floors: 2, saStyle: false },
      { model: 'models/blender/tanda/p07_comercial_blanco/model.glb', width: 9.6, height: 7.6, floors: 2, saStyle: false, mirror: false },
      { model: 'models/blender/tanda/p08_cafe_oliva/model.glb', width: 6.0, height: 8.3, floors: 2, saStyle: false, mirror: false },
      { model: 'models/blender/tanda/c03a_casa_beige/model.glb', width: 10.2, height: 7.8, floors: 1, saStyle: false },
      { model: 'models/blender/tanda/c03b_casa_gris/model.glb', width: 10.2, height: 7.8, floors: 1, saStyle: false },
      { model: 'models/blender/tanda/b03_bodegon/model.glb', width: 14.7, height: 7.2, floors: 1, saStyle: false, pinOnly: true },
      { model: 'models/blender/tanda/p11_departamentos/model.glb', width: 16.4, height: 17.8, floors: 4, saStyle: false },
      { model: 'models/blender/tanda/u_palacete/model.glb', width: 14.0, height: 13.6, floors: 2, saStyle: false, pinOnly: true },
      // tanda 3 (tools/tanda/tanda3.py, sin IA): sólo en su lugar real (pins / cornerPins)
      { model: 'models/blender/tanda/a4_blanco_ladrillo/model.glb', width: 13.0, height: 14.0, floors: 4, saStyle: false },
      { model: 'models/blender/tanda/k5_esquina_curva_helados/model.glb', corner: true, floors: 2, height: 8.8, saStyle: false },
      { model: 'models/blender/tanda/k6_esquina_bar_deco/model.glb', corner: true, floors: 2, height: 7.6, saStyle: false },
      { model: 'models/blender/tanda/k7_esquina_gris/model.glb', corner: true, floors: 2, height: 9.3, saStyle: false },
      // tanda 3 en el sorteo general (los de cartel propio quedan sólo en su lugar: cervecería, bodegón, palacete, Plaza Hotel)
      { model: 'models/blender/tanda/a5_basamento_torres/model.glb', width: 22.2, height: 4.4, floors: 1, saStyle: false, rare: 2 },   // basamento blanco con halls
      { model: 'models/blender/tanda/a6_casa_blanca_postigos/model.glb', width: 7.2, height: 7.6, floors: 2, saStyle: false },         // casa blanca con persianas de madera
      { model: 'models/blender/tanda/a7_beige_balcones/model.glb', width: 12.3, floors: 6, saStyle: false, mirror: false,
        stack: { ground: 0.1905, top: 0.9577, floors: 5, groundHeight: 3.6, floorHeight: 2.9 } },             // beige de 6 pisos con balcones y fotocopiadora
      { model: 'models/blender/tanda/a2_torre_blanca/model.glb', width: 11.0, floors: 9, saStyle: false,
        stack: { ground: 0.1722, top: 0.9603, floors: 7, groundHeight: 5.2, floorHeight: 3.4 } },               // torre blanca de balcones profundos
      { model: 'models/blender/tanda/a3_torre_ladrillo/model.glb', width: 8.0, floors: 8, saStyle: false, rare: 1.5,
        stack: { ground: 0.1339, top: 0.9606, floors: 7, groundHeight: 3.4, floorHeight: 3.0 } },              // torre de ladrillo con balcones blancos
      // esquinas (edificio entero con los dos frentes y la ochava; se estira a cada frente real)
      { model: 'models/blender/tanda/k4_esquina_moderna/model.glb', corner: true, floors: 3, height: 10.4, saStyle: false }, // esquina moderna con locales (tanda 1)
    ],
  },

  // Casas hechas con Meshy desde una captura de Street View (tools/sv-facade-full.mjs).
  // chunk: tramo de frente de la captura; from/to: metros a lo largo del tramo (los mismos
  // del recorte de la foto); height: alto real hasta el remate (m); depth: fondo del modelo
  // (sin poner = proporcional); saStyle: textura más chica y simple ("San Andreas"),
  // quitarlo = textura completa; hideBuilding: false deja el volumen generado detrás.
  facadeModels: [
    { name: 'A1 (Belgrano)', model: 'models/meshy/casa-a1/model.glb', chunk: 'w1580995255_e0_0',
      from: 0, to: 10.6, height: 9.2, saStyle: { size: 512, saturation: 1.15 } },
    // line: el tramo de la captura (a, c = puntas en metros, out = hacia la calle); hace falta
    // en los lotes de relleno, cuyos ids cambian
    { name: 'A2 (Maipú)', model: 'models/meshy/casa-a2/model.glb', chunk: 'L11_5_e0_0',
      line: { a: [393.27, -82.35], c: [385.94, -85.75], out: [-0.4208, 0.9071] },
      from: -1.3, to: 8.1, depth: 0.6, saStyle: { size: 512, saturation: 1.15 } },
    { name: 'A5 (Fuerte Independencia)', model: 'models/meshy/casa-a5/model.glb', chunk: 'L28_3_e0_0',
      line: { a: [119.77, -253.91], c: [122.33, -259.43], out: [-0.9073, -0.4205] },
      from: -0.7, to: 5.2, saStyle: { size: 512, saturation: 1.15 } },
    // B1: modo detallado de Meshy simplificado a 8000 triángulos (el de pocos polígonos falló)
    { name: 'B1 (Chacabuco)', model: 'models/blender/tanda/m_b1/model.glb', chunk: 'L6_12_e0_0',
      line: { a: [-167.2, 39.74], c: [-171.94, 49.68], out: [0.9025, 0.4308] },
      from: 3.3, to: 11.4, saStyle: false },
    // segunda tanda (sin la franja de vereda: se recortó de la imagen antes del 3D)
    { name: 'A3 (San Martín)', model: 'models/meshy/casa-a3/model.glb', chunk: 'L6_22_e0_0',
      line: { a: [-232.3, 127.32], c: [-240.2, 123.51], out: [-0.4348, 0.9005] },
      from: 0.3, to: 12.6, saStyle: { size: 512, saturation: 1.15 } },
    { name: 'B2 (General Pinto)', model: 'models/blender/tanda/m_b2/model.glb', chunk: 'L6_9_e0_0',
      line: { a: [-185.78, 4.91], c: [-175.12, 9.92], out: [0.4255, -0.9049] },
      from: -0.6, to: 9.8, saStyle: false },
    { name: 'B3 (San Martín)', model: 'models/blender/tanda/m_b3/model.glb', chunk: 'L6_21_e0_0',
      line: { a: [-224.94, 130.87], c: [-232.3, 127.32], out: [-0.4348, 0.9005] },
      from: -0.6, to: 7.6, saStyle: false },
    { name: 'C3 (Belgrano)', model: 'models/blender/tanda/m_c3/model.glb', chunk: 'w1580995254_e0_0',
      line: { a: [307.97, 56.36], c: [316.11, 60.14], out: [0.4212, -0.907] },
      from: -0.6, to: 9.57, saStyle: false },
    // palacete francés de Pinto (tools/tanda/unicos.py). En el mapa ahí hay una torre sin frente propio:
    // va como fachada sobre la línea de edificación (oculta lo que quede detrás)
    { name: 'Palacete (Pinto)', model: 'models/blender/tanda/u_palacete/model.glb', chunk: 'palacete',
      line: { a: [11.63, 102.1], c: [24.15, 108.34], out: [0.4462, -0.8949] }, from: 0, to: 14.0, height: 13.6 },
    // tanda 3 (tools/tanda/tanda3.py): torres que en el mapa están corridas hacia atrás (sin frente propio):
    // van sobre la línea de edificación con su alto real. hide = ids de esas torres del mapa (si no, se ven dobles)
    // P02-P03: el lote es de la torre vieja del Plaza Hotel (oculta), así que la oficina va como fachada
    { name: 'Oficina de hormigón (P02)', model: 'models/blender/tanda/p02_oficina_hormigon/model.glb', chunk: 'P02',
      line: { a: [-145.36, 23.81], c: [-118.91, 37.0], out: [0.4462, -0.8949] }, from: 4.3, to: 23.7, height: 10.5, depth: 10 },
    { name: 'Plaza Hotel (P04)', model: 'models/blender/tanda/a1_plaza_hotel/model.glb', chunk: 'P04',
      line: { a: [-118.91, 37.0], c: [-105.69, 43.59], out: [0.4462, -0.8949] }, from: 1.45, to: 14.75, height: 37.45, depth: 12,
      hide: ['g339144d6fd4a44'] },
    { name: 'Torre blanca (C07)', model: 'models/blender/tanda/a2_torre_blanca/model.glb', chunk: 'C07',
      line: { a: [-114.48, -69.49], c: [-120.64, -56.7], out: [0.9009, 0.434] }, from: 7.6, to: 18.6, height: 30.2, depth: 12 },
      // (las dos torres de 13 pisos que quedan detrás son las gemelas de C08-C09, no ésta: no se ocultan)
    // frentes que faltaban (tanda 3): basamento de las torres gemelas y los dos vecinos del Plaza Hotel
    { name: 'Basamento torres gemelas (C08-C09)', model: 'models/blender/tanda/a5_basamento_torres/model.glb', chunk: 'C08',
      line: { a: [-120.64, -56.7], c: [-132.97, -31.11], out: [0.9009, 0.434] }, from: 4.4, to: 26.6, height: 4.4, depth: 6 },
    { name: 'Casa blanca (P03)', model: 'models/blender/tanda/a6_casa_blanca_postigos/model.glb', chunk: 'P03',
      line: { a: [-132.14, 30.41], c: [-118.91, 37.0], out: [0.4462, -0.8949] }, from: 9.0, to: 16.2, height: 7.6, depth: 8 },
    { name: 'Edificio beige con balcones (P05)', model: 'models/blender/tanda/a7_beige_balcones/model.glb', chunk: 'P05',
      line: { a: [-105.69, 43.59], c: [-92.46, 50.19], out: [0.4462, -0.8949] }, from: 0, to: 12.3, height: 18.9, depth: 10 },
    // huecos de la vuelta que quedaban al lado de edificios especiales (Dior, palacete, Banco Nación)
    { name: 'Estacionamiento y bar (P12)', model: 'models/blender/tanda/a8_estacionamiento_bar/model.glb', chunk: 'P12',
      line: { a: [-13.11, 89.75], c: [0.11, 96.35], out: [0.4462, -0.8949] }, from: 1.0, to: 11.0, height: 3.6, depth: 6 },
    { name: 'Local al lado del Dior (R)', model: 'models/blender/tanda/t9_golosinas/model.glb', chunk: 'R-dior',
      line: { a: [76.99, 136.76], c: [158.76, -34.43], out: [-0.9023, -0.431] }, from: 65.0, to: 71.0, height: 7.8, depth: 7 },
    { name: 'Café entre el palacete y el Banco Nación (P)', model: 'models/blender/tanda/p08_cafe_oliva/model.glb', chunk: 'P-banco',
      line: { a: [-158.59, 17.22], c: [79.46, 135.91], out: [0.4462, -0.8949] }, from: 204.5, to: 210.0, height: 8.3, depth: 7 },
    { name: 'Torre de ladrillo (C10)', model: 'models/blender/tanda/a3_torre_ladrillo/model.glb', chunk: 'C10',
      line: { a: [-132.97, -31.11], c: [-139.13, -18.32], out: [0.9009, 0.434] }, from: 6.5, to: 14.5, height: 25.4, depth: 11 },
  ],

  // Modelos 3D propios ubicados por coordenadas (no dependen de un edificio de OSM).
  // at: esquina del edificio (la esquina frente-derecha del modelo va acá)
  // facing: rumbo hacia donde mira el frente (° desde el norte, horario)
  // footprint: [ancho, fondo] en m (tapa los edificios generados que caen debajo)
  placedModels: [
    { name: 'Casa de la Cultura', model: 'models/blender/tanda/m_cultura/model.glb', // tanda4.py (antes Meshy, 40.000 triángulos)
      at: { lat: -37.328803, lon: -59.135140 }, facing: 244, footprint: [13.3, 16.3], anchor: [0, 0] },
    // únicos de la vuelta a la plaza hechos en Blender (tools/tanda/unicos.py), escala exacta.
    // at = cruce de las dos líneas de edificación de la esquina (m del mapa); facing = rumbo del frente principal.
    // Texturas pintadas por código: se reemplazan cuando estén las imágenes de frente y costado.
    { name: 'Banco Nación (Pinto y Rodríguez)', model: 'models/blender/tanda/u_banco_nacion/model.glb',
      at: { x: 63.29, y: 127.85 }, facing: 153.5, footprint: [37.7, 30], anchor: [0, 0] },
    { name: 'Shopping (Pinto y Rodríguez, en obra)', model: 'models/blender/tanda/u_shopping/model.glb',
      at: { x: 77.79, y: 135.08 }, facing: 244.5, footprint: [35, 47], anchor: [0, 0] },
    { name: 'Hotel antiguo (Chacabuco y Pinto)', model: 'models/blender/tanda/u_hotel/model.glb',
      at: { x: -149.67, y: 3.56 }, facing: 64.3, footprint: [24.5, 34.5], anchor: [0, 0] }, // sobre Chacabuco 24,5 m (C11 en obra con malla)
  ],

  // ---------------------------------------------------------------------------
  // FACHADAS CON FOTOS (fase 3) — se eligen en http://localhost:5173/review.html
  // y se empaquetan con `npm run sv-pack`
  // ---------------------------------------------------------------------------
  facades: {
    // 'kit'       = estilo San Andreas: módulos repetibles sacados de fotos de Tandil (npm run kit-build)
    // 'photos'    = la foto real de Street View de cada tramo (npm run sv-pack)
    // 'procedural'= ventanas dibujadas por código
    // 'pintado'   = mosaicos pintados estilo SA (mismo pintor que el edificio moldeable)
    mode: 'pintado',
    kit: {
      shopChance: 0.3,          // probabilidad de local en planta baja (calles comunes)
      shopChanceCommercial: 0.7,// en calles comerciales
      shopChancePlaza: 0.75,    // frente a la plaza
      commercialStreets: ['General Pinto', 'General Rodríguez', '9 de Julio', 'San Martín', 'Yrigoyen', 'Mitre'],
      plazaDistance: 30,        // m: qué tan cerca de la plaza cuenta como "frente a la plaza"
      towerFrom: 6,             // desde cuántos pisos usa módulos de torre moderna
      colorMatchTop: 4,        // elige al azar entre los N módulos de color más parecido a la pared real
      parapetChance: 0.8,       // pretil/remate arriba en edificios de hasta 4 pisos
      parapetHeight: 1.1,
      corniceDepth: 0.25,       // cuánto sobresale la cornisa
      marqueeChance: 0.35,      // marquesina sobre la planta baja
      awningChance: 0.45,       // toldo en los locales
      awningDepth: 1.4,
      awningColors: [0xb8352b, 0x2f5d8a, 0x3b7a45, 0xd9a23a, 0x7a3b6b, 0xe8e2d2, 0x9b5a2e],
      tankChance: 0.7,          // tanque de agua en el techo
      antennaChance: 0.35,
    },
    usePhotoColors: true,     // las fachadas generadas toman el color de pared de las fotos
    photoColorBoost: 1.08,    // aclarar/oscurecer ese color (1 = igual)
    photoTint: 0xffffff,      // tinte sobre las fotos (ej. 0xfff2e0 = más cálido)
  },

  // ---------------------------------------------------------------------------
  // PLAZA (fase 1: base; el detalle viene en la fase 4)
  // ---------------------------------------------------------------------------
  plaza: {
    // trazado limpio de caminos (ejes rectos, ancho fijo) desde public/data/plaza-paths.json.
    // Tiene prioridad sobre el calco para el piso. Referencia con grilla: data/ortho/plaza_frame.jpg
    useLayoutPaths: true,
    showTrees: true,          // árboles de la plaza (en los canteros de pasto)
    // hilera de árboles alrededor de la plaza, sobre la tierra entre la vereda y los canteros
    // (también a los dos lados de cada camino: alongPaths). Árboles grandes y frondosos con
    // separación despareja: gaps = distancias posibles entre uno y otro (m); scale = tamaño
    ringTrees: { inset: 4, pathClear: 1.8, gaps: [6, 7, 8, 8, 9, 10], scale: [1.8, 2.2], alongPaths: true, centerClear: 13 },
    // canteros de pasto: borde (height m, sube en ramp m) + montículo hacia el medio (dome m,
    // en domeRamp m) + ondulaciones (bumps m de alto, de bumpSize m). Se camina por encima.
    grassMound: { height: 0.12, ramp: 1.2, dome: 0.35, domeRamp: 9, bumps: 0.12, bumpSize: 3.5 },
    lamps: true,              // faroles dentro de la plaza (el antiguo es el modelo de Blender de propModels.farol)
    // banco, farol antiguo y obelisco hechos en Blender (tools/blender/plaza_props.py, de las fotos);
    // borrar una línea = vuelve el generado por código
    propModels: {
      banco: 'models/blender/plaza/banco.glb',
      farol: 'models/blender/plaza/farol.glb',
      obelisco: 'models/blender/plaza/obelisco.glb',
    },
    statues: false,           // estatuas dentro de la plaza (apagadas: se ubican después)
    // estatuas hechas en Blender (tools/blender/estatuas.py) en su lugar real: at = m del mapa, face = hacia dónde
    // mira (vector en el mapa). Según el plano del usuario: 4 perros en las dos esquinas de Chacabuco y 4 leones en
    // las dos de Rodríguez, de a dos a los costados del sendero diagonal (~15 m de la esquina); los perros parados
    // en Chacabuco y Pinto (enfrente se ve la Federación Patronal), los sentados en Chacabuco y Belgrano.
    // Luchadores: 14 m del centro hacia Rodríguez. Las mujeres (mujer_cantaro, mujer_brazo, mujer_flores) están
    // hechas pero sin ubicar todavía.
    statueModelsEnabled: false,   // apagadas por ahora (los modelos hechos por código no se parecen; quedan los lugares)
    statueModels: [
      { model: 'models/blender/estatuas/perro_parado.glb', at: [-119.77, 13.12], face: [-0.992, 0.123] },
      { model: 'models/blender/estatuas/perro_parado.glb', at: [-121.0, 3.19], face: [-0.992, 0.123] },
      { model: 'models/blender/estatuas/perro_sentado.glb', at: [-66.6, -107.86], face: [-0.519, -0.855] },
      { model: 'models/blender/estatuas/perro_sentado.glb', at: [-59.41, -112.22], face: [-0.519, -0.855] },
      { model: 'models/blender/estatuas/leon_echado.glb', at: [67.67, 97.36], face: [0.507, 0.862] },
      { model: 'models/blender/estatuas/leon_parado.glb', at: [59.05, 102.43], face: [0.507, 0.862] },
      { model: 'models/blender/estatuas/leon_echado.glb', at: [120.85, -27.04], face: [0.99, -0.138] },
      { model: 'models/blender/estatuas/leon_parado.glb', at: [122.01, -18.72], face: [0.99, -0.138] },
      { model: 'models/blender/estatuas/luchadores.glb', at: [10.18, -5.56], face: [-0.895, -0.446] },
    ],
    // vereda de la plaza: desde el cordón, franja de tierra (con arbolitos en la realidad)
    // y después la vereda ancha de losas de hormigón, igual que los caminos
    edge: {
      vergeWidth: 1.6, walkWidth: 4.4,
      // caminos y vereda: losas de hormigón con juntas y bandas de adoquines cruzando
      pavement: {
        color: 0xa9a49b,      // hormigón (gris cálido; el sol lo aclara bastante)
        bandEvery: 6,         // una banda de adoquines cada tantos metros (junta entre medio)
        bandWidth: 0.5,       // ancho de la banda (m)
        bandColor: 0x6c727c,  // adoquín gris azulado
        jointWidth: 0.035,    // juntas entre losas
        jointColor: 0x8f8b84,
      },
    },
    // calco de la vista cenital de tu panorámica de drone (tools/ortho-trace.mjs):
    // suelo (pasto/tierra/senderos) y árboles en su lugar real. false = plaza generada desde OSM.
    useTrace: true,
    traceMeshResolution: 0.5, // detalle del contorno de canteros/senderos calcados (m)
    tracePathThreshold: 0.35, // más bajo = senderos calcados más anchos y continuos
    traceCrownFactor: 1.6,    // agranda el radio de copa detectado (las copas se tocan y se subestiman)
    traceTreeMaxScale: 2.0,
    traceTreeColors: true,    // usar el color real de cada copa (mezclado con la paleta)
    seed: 11,               // cambiá para otra distribución de árboles/estatuas/bancos
    pathWidth: 3.6,           // ancho de los senderos (OSM no trae ancho)
    pathColor: 0xe9e2d6,      // hormigón claro
    dirtColor: 0xb88b70,      // tierra rojiza (polvo de ladrillo)
    grassMarginPath: 2.6,     // franja de tierra entre sendero y pasto (m)
    grassMarginEdge: 5,       // franja de tierra junto al borde de la plaza
    grassResolution: 1.0,     // detalle del contorno de los canteros (m; menor = más suave pero más pesado)
    roundBedRadius: 6.5,      // cantero redondo con estatua (frente a la fuente)
    cobbleBandEvery: 14,      // bandas de adoquín cruzando los senderos
    statueCount: 14,
    statueEvery: 26,          // separación de estatuas a lo largo de los senderos
    statueKinds: ['leon', 'perro', 'mujer', 'luchadores', 'mujer', 'perro', 'leon'],
    furnitureEvery: 9,        // faroles/bancos/tachos a lo largo de los senderos
    antiqueLampShare: 0.7,    // proporción de faroles antiguos (el resto: postes modernos grises)
    alleySpacing: 9,          // árboles en hilera junto a los senderos
    pedestalColor: 0xd9a63a,  // ocre de los pedestales y bases de faroles
    bronzeColor: 0xc9a24a,    // dorado de las estatuas
    glorietaRoofColor: 0x9fc9d6,
    glorietaModel: 'models/blender/glorieta/model.glb', // tools/blender/glorieta.py (1490 triángulos; antes 'models/meshy/glorieta-2/model.obj', 60.000)
    // modelo propio ('models/meshy/glorieta/model.obj' = la anterior; borrar la línea = glorieta generada)
    glorietaModelScale: 1.0,  // ajuste fino del tamaño del modelo
    glorietaPlinth: 1.6,      // altura del basamento (para la colisión y la escalera)
    waterColor: 0x14889a,     // turquesa de la fuente
  },

  // ---------------------------------------------------------------------------
  // ÁRBOLES
  // ---------------------------------------------------------------------------
  trees: {
    style: 'cards',           // 'cards' = racimos de hojas en planos cruzados (estilo San Andreas) · 'lowpoly' = bolas facetadas
    trunkTint: 0xd8d0c4,      // tono de la corteza (cards)
    palms: 12,               // palmeras canarias en la plaza
    conifers: 8,              // cedros
    extraLeafy: 45,           // árboles sueltos además de las hileras
    leafyScale: [1.15, 1.75],  // tamaño de los árboles de copa (mín, máx)
    leafColors: [0x4f6f2c, 0x456628, 0x5e7d33, 0x3f5f27, 0x6a8034, 0x8f8a34, 0x52702e],
    palmColors: [0x5f8a3a, 0x6c943f, 0x557f35],
    coniferColors: [0x4a7046, 0x55784f, 0x41663f],
    trunkColor: 0x6b5545,
    palmTrunkColor: 0x8a7458,
  },

  // ---------------------------------------------------------------------------
  // MUGRE (estilo San Andreas): capa calculada por código sobre todos los materiales.
  // amount = fuerza general (0 = apagado) · grain = grano tipo píxel · stains = manchas y
  // chorreados · base = alto (m) de la franja sucia al pie de las paredes.
  // ---------------------------------------------------------------------------
  grime: {
    enabled: true,
    color: 0x5a4c3c,          // tono de la tierra/mugre (se multiplica)
    texelsPerMeter: 40,       // tamaño del "píxel" (40 = 2,5 cm, como texturas de 128 px)
    walls: { amount: 1.0, grain: 0.16, stains: 0.55, base: 0.9 },   // edificios y casas
    ground: { amount: 1.0, grain: 0.16, stains: 0.65, base: 0.3 },  // calles, veredas, plaza
    props: { amount: 0.8, grain: 0.12, stains: 0.35, base: 0.5 },   // autos, postes, carteles
  },

  // ---------------------------------------------------------------------------
  // AUTOS ESTACIONADOS
  // ---------------------------------------------------------------------------
  cars: {
    enabled: true,
    model: 'models/autos/auto1.glb',   // auto genérico de Meshy (tools/blender/auto_meshy.py); null = cajas
    plazaFill: 0.5,           // ocupación en las 4 cuadras de la plaza (0..1): sólo del lado de la plaza, a 45°
    plazaAngle: 45,
    plazaSpacing: 3.3,        // a 45° entran más juntos
    plazaDepth: 2.1,          // (aprox., antes de medir contra el cordón real)
    plazaCurbGap: 1.68,       // centro del auto a 45° ↔ cordón: rueda delantera casi tocándolo
    curbGap: 0.95,            // centro del auto en paralelo ↔ cordón (medio ancho + 10 cm)
    otherFill: 0.2,           // ocupación en el resto de las calles (antes 0.4: la mitad de autos)
    spacing: 5.7,             // distancia entre autos (en paralelo)
    busStopClearance: 12,     // sin autos a menos de esto de una parada de colectivo (mismo lado)
    colors: [0xeeeeee, 0xbfc3c7, 0x8c9096, 0x2b2d30, 0x9b1c1c, 0x1f3a5f, 0xf2f2f2, 0x6b6f73, 0xd8d0b8, 0x3d5a3a],
  },

  // ---------------------------------------------------------------------------
  // LUZ, CIELO, NIEBLA
  // ---------------------------------------------------------------------------
  // Hora: ~17:30 h de fines de noviembre en Tandil (sol real: ~28° de altura, rumbo ~262°, casi oeste).
  // (antes: 15 h = elevation 56, azimuth 290)
  // Referencias: 17 h ≈ elevation 35 · 18:30 h ≈ 20 (dorado) · 13 h ≈ 72 (sombras cortas).
  sun: {
    elevation: 28,            // altura del sol sobre el horizonte (°). Más bajo = más tarde, sombras más largas
    azimuth: 262,             // dirección (° desde el norte, horario). 262 ≈ oeste (al atardecer, en verano, baja hacia el oeste-sudoeste)
    intensity: 3.8,
    color: 0xfff1dc,          // blanco apenas cálido (para atardecer: 0xffd39a)
    shadowArea: 110,          // lado del área con sombras alrededor del personaje (m). Más chico = sombras más nítidas (antes 180: la del personaje salía muy tenue)
  },
  ambient: {
    skyColor: 0xbcd4f5,
    groundColor: 0x7d6a55,
    intensity: 0.6,
    envIntensity: 0.55,       // reflejos del cielo en los materiales
  },
  sky: {
    // cielo que se ve: domo pintado (degradé + nubes). Los valores de abajo (turbidity...) son
    // del cielo físico que sólo se usa para los reflejos
    zenith: 0x3f7fd0,         // azul de arriba
    horizon: 0xcfe2f0,        // celeste claro del horizonte
    clouds: 0.75,             // cantidad de nubes (0 = despejado)
    cloudSpeed: 0.004,        // viento (0 = quietas)
    turbidity: 2.2,          // más alto = cielo más lechoso
    rayleigh: 2.0,           // más alto = cielo más azul/naranja hacia el horizonte
    mieCoefficient: 0.004,
    mieDirectionalG: 0.82,
  },
  fog: {
    color: 0xd9dbd6,          // bruma clara de día (para atardecer: 0xe2c9a4)
    near: 240,
    far: 1400,
  },
  renderer: {
    exposure: 0.85,           // exposición del tone mapping ACES
  },

  // ---------------------------------------------------------------------------
  // POST-PROCESO (look "San Andreas remasterizado")
  // ---------------------------------------------------------------------------
  post: {
    enabled: true,
    bloom: { enabled: false, intensity: 0.55, threshold: 0.78, smoothing: 0.25, radius: 0.7 },
    grading: {
      warmth: 0.2,            // 0 = neutro, 1 = muy cálido (atardecer: 0.6)
      saturation: 1.12,       // 1 = igual
      contrast: 1.06,
      shadowTint: 0xbcc4dc,   // tinte de las sombras (azulado suave de día; atardecer: 0xb8b0d8)
      highlightTint: 0xfff0d8,// tinte de las luces (atardecer: 0xffe2b8)
      splitStrength: 0.12,    // cuánto se notan esos tintes (atardecer: 0.25)
    },
    vignette: { enabled: true, offset: 0.35, darkness: 0.45 },
  },

  // ---------------------------------------------------------------------------
  // CALIDAD / RENDIMIENTO
  // ---------------------------------------------------------------------------
  quality: {
    preset: 'auto',           // 'auto' (celular = low), 'high', 'low'
    high: { pixelRatio: 2, shadows: true, shadowMapSize: 4096, msaa: 4, bloom: true, treeDetail: 1 },
    low: { pixelRatio: 1, shadows: true, shadowMapSize: 1024, msaa: 0, bloom: false, treeDetail: 0 },
    dynamicResolution: true,  // baja la resolución sola si no llega a targetFps
    targetFps: 40,
    minPixelRatio: 0.75,
    showFps: false,           // también con la tecla F
  },

  // ---------------------------------------------------------------------------
  // MOBILIARIO DE CALLE
  // ---------------------------------------------------------------------------
  streetProps: {
    seed: 5,
    lampSpacing: 28,          // postes de luz a lo largo de cada vereda (m)
    lampGlow: 0.15,           // brillo de las luminarias (de día casi nada)
    cornerClearance: 7,       // no poner nada a menos de esto de la esquina
    treeSpacing: 12,          // árboles de vereda
    // calles CON árboles de vereda (relevado en la foto satelital, data/ortho/plaza_ortho.jpg: alrededor de
    // la plaza casi ninguna vereda tiene). Sólo éstas, hasta treeStreetsRadius m del centro de la plaza.
    // spacing (m), scale [mín, máx]. Para volver a árboles en todas las calles: treeStreets: null
    treeStreets: {
      'Yrigoyen': { spacing: 7, scale: [0.75, 0.95] },               // sale del medio de Pinto: arbolitos de los dos lados
      'Fuerte Independencia': { spacing: 6, scale: [1.25, 1.55] },   // entre la iglesia y la Municipalidad: árboles grandes
    },
    treeStreetsRadius: 280,
    // árboles sueltos fuera de la vereda (m del mapa, x este / y norte): palmeras del patio de la fuente,
    // detrás de la Municipalidad (el patio lo trae su modelo de Blender). kind: palm | conifer | leafy
    extraTrees: [
      { at: [45.7, -144.5], kind: 'palm', s: 1.15 }, { at: [33.7, -142.8], kind: 'palm', s: 0.95 },
      { at: [27.0, -146.2], kind: 'palm', s: 1.05 }, { at: [15.2, -160.5], kind: 'palm', s: 1.2 },
      { at: [3.8, -157.9], kind: 'palm', s: 0.9 }, { at: [-0.4, -167.4], kind: 'palm', s: 1.1 },
    ],
    treeSpacingPlaza: 9,      // vereda de la plaza (más tupida)
    treeChance: 0.55,         // probabilidad de que haya árbol en cada lugar
    treeScale: [0.75, 1.05],
    busStops: true,           // refugios en las paradas de OSM
    busStopColor: 0x2266aa,
  },

  // ---------------------------------------------------------------------------
  // CARTELES DE ESQUINA (hechos por código). Cada calle tiene una "bandera":
  // placa de nombre a un lado del caño y placa cuadrada con la flecha del otro,
  // en el mismo plano. Las dos banderas van a 90° y una más baja que la otra.
  // Numeración de cada cuadra: public/data/streets-numbers.json (editala a mano).
  // ---------------------------------------------------------------------------
  streetSigns: {
    enabled: true,
    testOnly: false,                             // true = un solo cartel de prueba (testCorner)
    radius: 450,              // carteles en las esquinas a menos de esto del centro de la plaza (m)
    onePerCrossing: true,     // uno solo por cruce, en la esquina de donde vienen los autos (false = las 4 esquinas)
    testCorner: ['Belgrano', 'General Rodríguez'],
    cornerOffset: 0.3,        // distancia del cartel al borde del cordón (m)
    // caño
    poleHeight: 2.92,         // alto total (m)
    poleRadius: 0.035,        // 7 cm de diámetro
    stripeCount: 5,           // franjas desde el piso: azul, blanco, azul, blanco, azul
    stripeHeight: 0.45,       // alto de cada franja (m)
    poleColorA: 0x1a2d5c,     // azul de las franjas (más oscuro que las placas, como en la foto)
    poleColorB: 0xeeeeea,     // blanco de las franjas
    poleTopColor: 0xbfc2c4,   // tramo de arriba de las franjas, donde van las placas (gris metálico)
    capColor: 0xf4f4f0,       // tapón de arriba
    baseSize: 0.14,           // base cuadrada (lado y alto en m)
    baseHeight: 0.02,
    baseColor: 0x9a9a96,
    // placas (con grosor real y ménsulas al caño)
    nameWidth: 0.50,          // placa del nombre (m)
    arrowWidth: 0.25,         // placa de la flecha (m)
    plateHeight: 0.27,
    plateThickness: 0.01,
    plateCorner: 0.02,        // redondeo de las esquinas de la placa (m)
    plateGapToPole: 0.035,    // separación entre el borde de la placa y el caño (la cubren las ménsulas)
    bracketColor: 0x9c9fa3,
    plateTop: 2.73,           // altura del centro de la bandera alta (m)
    plateGap: 0.25,           // cuánto más abajo va la otra bandera (m)
    plateColor: '#1c4276',    // azul de fondo (#1f4e8c pedido, un toque más oscuro porque el sol lo aclara)
    // la placa de la flecha va siempre del lado hacia donde circula el tránsito (flecha hacia
    // afuera del caño). Esto sólo decide las calles doble mano:
    nameOverSidewalk: false,  // false = nombre hacia la calle, true = sobre la vereda de la cuadra
    textColor: '#ffffff',     // letras, borde y flecha
    borderWidth: 0.006,       // borde blanco (m)
    font: 'Arial, "Helvetica Neue", Helvetica, sans-serif',
    upperCase: false,
    abbreviations: { 'General ': 'Gral. ' },     // para que entren los nombres largos
    twoWayArrow: 'double',    // calles doble mano: 'double' (↔) o 'none' (sin placa de flecha)
  },

  // ---------------------------------------------------------------------------
  // HORIZONTE (decorado lejano sin colisión)
  // ---------------------------------------------------------------------------
  horizon: {
    seed: 3,
    fillerCity: true,         // manzanas bajas alrededor de la zona jugable
    fillerRadius: 1100,
    blockPitch: 117,          // manzana + calle (m)
    fillerColors: [0xe8dfd0, 0xd9cdb8, 0xc9b49a, 0xbfa58c, 0xe2d6c6, 0xb98e72, 0xd4c8bb],
    hills: true,              // sierras de Tandil
    hillRadius: 1700,
    hillHeight: 190,
    highestDirection: 200,    // hacia dónde están las sierras más altas (° desde el norte): sur-sudoeste
    hillColor: 0x3f5a34,
    hillTopColor: 0x6f7a5e,
    hillHaze: 0.5,            // cuánto se pierden en la bruma
    hillHazeColor: 0x9fb0b8,  // color de la bruma lejana (azulado = perspectiva aérea)
  },

  // ---------------------------------------------------------------------------
  // PERSONAJE
  // ---------------------------------------------------------------------------
  player: {
    // personaje propio: el cuerpo del modelo de Meshy con esqueleto Mixamo ("Man in T Pose") adaptado a la
    // silueta de la hoja y con su textura proyectada (tools/personaje/prep.py + tools/blender/personaje_base.py
    // con PJ_BASE = "mx", y personaje_idle.py para la animación de quieto). Animaciones: Idle, Walking, Running.
    // Versión anterior (cuerpo de casual.glb, 24 animaciones): 'models/personaje/model.glb' con
    // animations: { idle: 'Idle', walk: 'Walk', run: 'Run' }. El original: 'models/casual.glb'
    // v3 (actual): el mismo cuerpo de Meshy simplificado a 2189 triángulos, con sus texturas de tela
    // recoloreadas (piel, musculosa gris oscuro, jean negro) y tu cara y pelo (tools/blender/personaje_mix.py).
    // La v2 con tu skin proyectada entera: 'models/personaje/model_mx.glb' (mismas animaciones)
    // v4: la v3 con la cara original repintada en la textura (barba, cejas, pelo más bajo), sin la
    // cara proyectada: personaje_mix.py con MIX_FACE = "pintada" -> 'models/personaje/model_cara.glb'
    // v5 (actual): TU personaje hecho por Meshy desde la hoja (frente + espalda) con su esqueleto y
    // caminar/correr; tools/blender/personaje_meshy.py + personaje_idle.py (IDLE_ARM = 82)
    model: 'models/personaje/model_meshy.glb',
    height: 1.75,
    radius: 0.32,             // radio de la cápsula de colisión
    // sombra redonda bajo los pies (estilo San Andreas). size = diámetro (m), opacity = qué tan oscura
    blobShadow: { enabled: false, size: 1.15, opacity: 0.85, stretch: 0.8, hard: 0.4 }, // (apagada: se usa la sombra real del sol) // hard = hasta dónde es oscura pareja (0..1 del radio); más alto = borde más duro
    // estilo GTA: por defecto trota; Shift = esprint; C (o Alt) = caminar despacio
    walkSpeed: 1.7,           // m/s caminando (C)
    jogSpeed: 4.8,            // m/s trotando (lo normal)
    runSpeed: 8.2,            // m/s esprintando (Shift o joystick a fondo)
    acceleration: 11,         // qué tan rápido arranca/frena
    turnSpeed: 14,            // qué tan rápido gira hacia donde camina
    stepHeight: 0.35,         // escalón máximo que sube solo (el cordón mide 0.16)
    walkAnimScale: 1.0,       // velocidad de la animación de caminar (si "patina", tocá esto)
    runAnimSpeed: 4.4,        // m/s a los que la animación de correr va a velocidad normal
    runAnimScale: 1.0,        // ajuste fino (si los pies "patinan", subilo o bajalo)
    animations: { idle: 'Idle', walk: 'Walking', run: 'Running' },
    spawn: [0, 0.2, 0],       // centro de la plaza (x este, y, z sur)
    spawnHeading: 0,
  },

  // ---------------------------------------------------------------------------
  // CÁMARA DE SEGUIMIENTO (estilo GTA)
  // ---------------------------------------------------------------------------
  cameraFollow: {
    distance: 5.5,            // distancia inicial
    minDistance: 1.8,         // zoom con la rueda / pellizco
    maxDistance: 14,
    targetHeight: 1.5,        // a qué altura del personaje mira
    shoulderOffset: 0.0,      // >0 corre el personaje a la izquierda del encuadre
    pitch: 0.28,              // inclinación inicial (radianes, + = desde arriba)
    minPitch: -0.35,
    maxPitch: 1.2,
    sensitivity: 0.0025,      // mouse
    invertY: false,
    pointerLock: true,        // clic en la pantalla captura el mouse (Esc lo suelta)
    // si no se puede capturar (vista embebida): se mira moviendo el mouse, cursor oculto, y
    // cerca del borde (edgeMargin = 10 % de la pantalla) la cámara sigue girando a edgeSpeed
    edgeMargin: 0.1, edgeSpeed: 16,
    autoCenter: true,         // se acomoda detrás cuando caminás sin mover el mouse
    autoCenterDelay: 1.5,     // segundos sin mover el mouse
    autoCenterSpeed: 1.6,
    followStiffness: 12,      // suavizado del seguimiento
    collision: true,          // no atraviesa paredes
    startYaw: 0,
  },
  touch: {
    joystickRadius: 55,       // px
    runThreshold: 0.85,       // empujar el joystick más de esto = correr
    lookSensitivity: 1.6,     // arrastre de cámara con el dedo
  },

  // ---------------------------------------------------------------------------
  // CÁMARA LIBRE (tecla V: vista de inspección de la fase 1)
  // ---------------------------------------------------------------------------
  camera: {
    fov: 55,
    start: [-140, 120, 170],  // posición inicial (x este, y altura, z sur)
    target: [0, 0, 0],        // centro de la plaza
  },

  // ---------------------------------------------------------------------------
  // TERRENO CON RELIEVE (prueba: terreno.html — Parque Independencia, Lago del Fuerte, Calvario, Movediza)
  // datos: tools/terreno/fetch_terreno.py (altura) y build_rasgos.py (agua, calles, caminos)
  // ---------------------------------------------------------------------------
  terrain: {
    exaggeration: 1.0,        // multiplica la altura (1 = real; 1.3 = lomas más marcadas)
    // achique del mapa: todo x uniform (las manzanas quedan cuadradas, como en el juego a escala real pero más chicas)
    // y franjas enteras de ciudad repetida que se SACAN (cuts), como doblar el mapa, para acercar los lugares sin
    // deformar las cuadras. cuts por lado de la cuadrícula (u = a lo largo de Pinto, v = de Chacabuco; Neg = sur/oeste):
    // [desde, hasta] en m reales desde la plaza. El centro (centerHalf x centerHalfV m reales) queda plano.
    // Sur: 2 cuadras entre el centro y la Plaza Moreno · Oeste: 5 cuadras hacia el Calvario · Norte: 9 hacia la estación.
    warp: { uniform: 0.7, heightScale: 0.85, cutScale: 0.04, centerHalf: 320, centerHalfV: 300, blend: 200,
      // los cortes deforman las calles que los cruzan (la cuadrícula de Tandil no es perfecta): apagados.
      // Se pueden ver en terreno.html?cortes=1
      cuts: {}, cutsTest: { vNeg: [[330, 530]], uNeg: [[400, 900]], vPos: [[400, 1300]] } },
    chunk: 32,                // celdas por bloque (32 x 4 m = 128 m)
    // detalle por distancia: [hasta cuántos m, cada cuántas celdas un punto]; más allá del último no se dibuja
    lod: [[220, 1], [480, 2], [900, 4], [1600, 8]],
    colliderDist: 140,        // bloques con choque (m alrededor del personaje)
    roadDist: 450,            // hasta dónde se dibujan calles y senderos (m)
    buildsPerFrame: 4,        // bloques que se arman por actualización (más = carga más rápido, más tirones)
    textureSize: 6,           // m que cubre una repetición de la textura de pasto
    dryFrom: 40,              // desde cuántos m sobre la plaza el pasto se vuelve más seco
    rockSlope: 0.45,          // pendiente desde la que asoma la roca
    colors: { grass: 0x9fb06a, dry: 0xc2b27c, rock: 0x8d8a82, dirt: 0xa0805c },
    waterColor: 0x3f7f9a, roadColor: 0x5c5a58, pathColor: 0xb59a74,
  },

  // ---------------------------------------------------------------------------
  // TEXTURAS (tamaño en metros que cubre una repetición)
  // ---------------------------------------------------------------------------
  textures: {
    asphalt: 6,
    cobble: 2.5,
    sidewalk: 1.6,
    vereda: 1.0,              // vainillas: 1 m = 5 x 5 baldosas de 20 cm (no cambiar)
    path: 2.5,
    grass: 4,
    dirt: 5,
    concrete: 2,
  },

  // ---------------------------------------------------------------------------
  // PRESETS DE LOOK (sólo los valores que cambian; el resto queda como arriba)
  // ---------------------------------------------------------------------------
  looks: {
    sa: {
      // cielo turquesa plano, casi blanco en el horizonte, nubes en pinceladas horizontales
      sky: { zenith: 0x00b2ff, horizon: 0x9eeef2, clouds: 0.55, cloudStyle: 'franjas', cloudSpeed: 0.0015 },
      // la distancia se funde con el horizonte: arranca cerca y lava todo lo lejano
      fog: { color: 0xb8e6e8, near: 90, far: 850 },
      // luz plana: menos sol y mucho relleno. El entorno (envIntensity) es la luz de relleno más fuerte:
      // con todo mate (grime.matte) sólo da luz difusa pareja, no brillos
      // las sombras de SA son oscuras y marcadas: sol fuerte y relleno moderado
      // shadowSoftness: borde de las sombras difuso como en SA (0 = nítido)
      sun: { intensity: 3.2, color: 0xffdcb0, shadowSoftness: 3.5 },  // color: más cálido de tarde (a las 15 h era 0xffe9c8)  // shadowSoftness antes 6 (la sombra del personaje casi no se veía)
      ambient: { skyColor: 0xd4ecf2, groundColor: 0x8a7a62, intensity: 1.0, envIntensity: 0.55 },
      renderer: { exposure: 0.9 },
      post: {
        grading: { warmth: 0.1, saturation: 0.94, contrast: 1.04, shadowTint: 0xbec8d0, highlightTint: 0xfff4e0, splitStrength: 0.08,
          olive: 0.6 },        // verdes hacia oliva amarillento (pasto y árboles menos "lima")
        vignette: { darkness: 0.22 },
      },
      // pie de las paredes oscurecido (como la luz precalculada de SA) y materiales mate
      grime: { matte: true, walls: { ao: [3.5, 0.38] }, props: { ao: [1.2, 0.2] } },
      camera: { fov: 63 },
      // copas más claras y amarillentas (en SA el follaje es claro y "de cartón", no verde botella)
      trees: { leafColors: [0x7d8e3e, 0x6f8438, 0x8c9846, 0x687c36, 0x969c48, 0xa69c4c, 0x78893c] },
    },
  },
};

// aplica el preset (en Node no hay `location`: se usa el de arriba)
{
  const q = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('look') : null;
  const name = q || cfg.look;
  const merge = (a, b) => { for (const [k, v] of Object.entries(b)) { if (v && typeof v === 'object' && !Array.isArray(v) && a[k] && typeof a[k] === 'object') merge(a[k], v); else a[k] = v; } };
  if (name && name !== 'base' && cfg.looks[name]) merge(cfg, cfg.looks[name]);
  cfg.lookActive = name && cfg.looks[name] ? name : 'base';
}
export default cfg;
