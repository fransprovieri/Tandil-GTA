// Prueba automática del juego (ciudad.html?prueba=PUERTO, la abre tools/mapa/probar_juego.py en un navegador sin
// ventana): recorre las cámaras fijas de public/data/ciudad/camaras.json y en cada una espera que se asiente, mide
// los fps (3 s), cuenta triángulos y draws y saca una foto. Manda todo a http://127.0.0.1:PUERTO/guardar (fotos y
// resultado.json, con los errores de la página y el tiempo de carga).
import * as THREE from 'three';

export async function correrPrueba(c, puerto, tCarga, archivoCamaras = 'data/ciudad/camaras.json') {
  const base = `http://127.0.0.1:${puerto}/guardar?nombre=`;
  const espera = (ms) => new Promise((r) => setTimeout(r, ms));
  const cuadros = (n) => new Promise((r) => { let k = 0; const f = () => (++k >= n ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); });
  const { camaras } = await (await fetch(archivoCamaras)).json();
  const P = c.data.red.paso, alt = c.suelo.altura;
  const resultados = [];
  for (const cam of camaras) {
    const k = cam.m ? 1 : P, [x, z] = [cam.p[0] * k, cam.p[1] * k];
    if (cam.tipo === 'foto') {   // como una foto de Street View: cámara a 2,5 m, rumbo y fov dados, imagen cuadrada de 640
      if (c.mode === 'play') c.toggleView();
      const cm = new c.camera.constructor(cam.fov ?? 90, 1, 0.3, 4000), y = alt(x, z) + (cam.alto ?? 2.5), a = (cam.rumbo ?? 0) * Math.PI / 180;
      cm.position.set(x, y, -z); cm.lookAt(x + Math.sin(a) * 10, y, -z - Math.cos(a) * 10); cm.updateMatrixWorld();
      const R = c.renderer, pr = R.getPixelRatio(); R.setPixelRatio(1); R.setSize(640, 640, false);
      await cuadros(3); c.look ? c.look.foto(cm) : R.render(c.scene, cm);
      const b = await new Promise((r) => R.domElement.toBlob(r, 'image/jpeg', 0.85));
      R.setPixelRatio(pr); R.setSize(innerWidth, innerHeight, false);
      try { await fetch(base + `${cam.nombre}.jpg`, { method: 'POST', body: b }); } catch (e) { /* sigue */ }
      resultados.push({ nombre: cam.nombre, foto: true }); continue;
    }
    if (cam.tipo === 'jugador') {
      if (c.mode !== 'play') c.toggleView();
      c.player.teleport(x, alt(x, z) + 0.3, -z);
      c.rig.yaw = -(cam.rumbo ?? 0) * Math.PI / 180;   // la cámara queda detrás del personaje, mirando al rumbo
      c.rig.reset();
    } else {
      if (c.mode === 'play') c.toggleView();
      const [mx, mz] = [cam.mira[0] * k, cam.mira[1] * k];
      c.camera.position.set(x, alt(x, z) + (cam.alto ?? 50), -z);
      c.orbit.target.set(mx, alt(mx, mz) + (cam.alto_mira ?? 0), -mz); c.orbit.update();
    }
    await cuadros(20); await espera(1200);
    // fps: 3 s de cuadros reales
    const t0 = performance.now(); let n = 0, peor = 0, ult = t0;
    await new Promise((r) => { const f = (t) => { n++; peor = Math.max(peor, t - ult); ult = t; if (t - t0 < 3000) requestAnimationFrame(f); else r(); }; requestAnimationFrame(f); });
    const fps = n / ((performance.now() - t0) / 1000);
    const info = c.renderer.info.render;
    const reg = { nombre: cam.nombre, fps: +fps.toFixed(1), peor_cuadro_ms: +peor.toFixed(0), triangulos: info.triangles, draws: info.calls };
    // foto: se dibuja y se copia en el mismo momento (el canvas no guarda el cuadro)
    c.renderer.info.reset(); c.look ? c.look.dibujar(0.016) : c.renderer.render(c.scene, c.camera);
    const blob = await new Promise((r) => c.renderer.domElement.toBlob(r, 'image/jpeg', 0.82));
    try { await fetch(base + `cam_${cam.nombre}.jpg`, { method: 'POST', body: blob }); } catch (e) { reg.error_foto = String(e); }
    resultados.push(reg);
  }
  const res = { tiempo_carga_s: +(tCarga / 1000).toFixed(1), tiempos_ms: window.__tiempos, errores: window.__errores ?? [], camaras: resultados,
    gpu: (() => { const gl = c.renderer.getContext(), d = gl.getExtension('WEBGL_debug_renderer_info'); return d ? gl.getParameter(d.UNMASKED_RENDERER_WEBGL) : '?'; })(),
    pantalla: [c.renderer.domElement.width, c.renderer.domElement.height] };
  await fetch(base + 'resultado.json', { method: 'POST', body: JSON.stringify(res, null, 1) });
  return res;
}
