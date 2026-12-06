import { defineConfig } from 'vite';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

// Mini API sólo para el servidor de desarrollo: guarda lo que elegís en las
// páginas de revisión (review.html y kit.html) en archivos JSON.
const ENDPOINTS = {
  '/api/sv-selection': 'streetview/selection.json',
  '/api/kit-veto': 'streetview/kit-veto.json',
  '/api/mapa-layout': 'data/mapa/layout.json',   // editor.html: el diseño del mapa
  '/api/constructor': 'data/mapa/constructor.json', // constructor.html
  '/api/red': 'data/mapa/red_editado.json',          // red.html
};
function streetviewSelection() {
  return {
    name: 'streetview-selection',
    configureServer(server) {
      // depuración: guarda una captura del canvas (POST con data URL jpeg) en streetview/debug-shot.jpg
      server.middlewares.use('/api/debug-shot', (req, res) => {
        let body = '';
        req.on('data', (c) => (body += c));
        req.on('end', () => {
          const b64 = body.replace(/^data:image\/\w+;base64,/, '');
          const name = (new URL(req.url, 'http://x').searchParams.get('name') || 'shot').replace(/[^\w-]/g, '');
          writeFileSync(`streetview/debug-${name}.jpg`, Buffer.from(b64, 'base64'));
          res.end('{"ok":true}');
        });
      });
      for (const [route, SEL] of Object.entries(ENDPOINTS)) server.middlewares.use(route, (req, res) => {
        if (req.method === 'GET') {
          res.setHeader('Content-Type', 'application/json');
          res.end(existsSync(SEL) ? readFileSync(SEL) : '{}');
          return;
        }
        if (req.method === 'POST') {
          let body = '';
          req.on('data', (c) => (body += c));
          req.on('end', () => {
            try {
              const data = JSON.parse(body);
              writeFileSync(SEL, JSON.stringify(data, null, 1));
              res.end('{"ok":true}');
            } catch (e) { res.statusCode = 400; res.end(JSON.stringify({ error: e.message })); }
          });
          return;
        }
        res.statusCode = 405; res.end();
      });
    },
  };
}

export default defineConfig({
  plugins: [streetviewSelection()],
  // rutas relativas: el sitio publicado vive en fransprovieri.github.io/Tandil-GTA/ (GitHub Pages)
  base: './',
  // sólo se ignora la carpeta data/ de la raíz (datos crudos); public/data sí se sirve
  server: { watch: { ignored: ['**/streetview/**', '**/Imagenes referencia/**', '**/Modelos 3D meshy/**', resolve('data').replace(/\\/g, '/') + '/**'] } },
  build: { target: 'es2022', rollupOptions: { input: { main: resolve('index.html'), review: resolve('review.html'), kit: resolve('kit.html'), models: resolve('models.html'), terreno: resolve('terreno.html'), editor: resolve('editor.html'), constructor: resolve('constructor.html'), red: resolve('red.html'), ciudad: resolve('ciudad.html') } } },
});
