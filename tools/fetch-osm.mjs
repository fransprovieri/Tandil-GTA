// Baja de OpenStreetMap (Overpass API) todo lo que hay en la zona y lo guarda crudo.
// Uso:  node tools/fetch-osm.mjs
// Salida: data/osm-raw.json  (después se procesa con tools/build-map.mjs)
import { writeFileSync, mkdirSync } from 'node:fs';

// Recuadro: plaza Independencia + una cuadra hacia cada lado y un poco más.
// [sur, oeste, norte, este]
export const BBOX = [-37.3328, -59.1421, -37.3245, -59.1316];

const query = `
[out:json][timeout:90];
(
  way(${BBOX.join(',')});
  node(${BBOX.join(',')})[~"."~"."];
  relation(${BBOX.join(',')})[type=multipolygon];
);
out body;
>;
out skel qt;
`;

const ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];

for (const url of ENDPOINTS) {
  try {
    console.log('Consultando', url);
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'tandil-plaza-viewer/0.1' },
      body: 'data=' + encodeURIComponent(query),
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const json = await res.json();
    mkdirSync('data', { recursive: true });
    writeFileSync('data/osm-raw.json', JSON.stringify(json));
    console.log('OK:', json.elements.length, 'elementos -> data/osm-raw.json');
    process.exit(0);
  } catch (e) {
    console.warn('Falló', url, e.message);
  }
}
process.exit(1);
