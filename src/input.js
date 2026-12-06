// Entrada: teclado + mouse (escritorio) y joystick/arrastre/pellizco (celular).
// Expone: move {x, y} (-1..1, y = adelante), run (bool), y acumula look/zoom para la cámara.

export function createInput(canvas, cfg) {
  const T = cfg.touch;
  const keys = new Set();
  const state = {
    move: { x: 0, y: 0 },
    run: false,
    lookDX: 0, lookDY: 0, // píxeles acumulados desde el último frame
    zoom: 0,              // pasos de zoom acumulados (+ = alejar)
    lastLookTime: -1e9,
    isTouch: matchMedia('(pointer: coarse)').matches,
    onToggleView: null,
    freeView: false,      // vista libre (V): el mouse no se captura, lo usan los controles de órbita
  };
  state.keys = keys;

  // ---------- teclado ----------
  addEventListener('keydown', (e) => {
    keys.add(e.code);
    if (e.code === 'KeyV' && state.onToggleView) state.onToggleView();
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => keys.clear());

  // ---------- mouse ----------
  // Cámara como videojuego: un clic captura el mouse (Esc lo suelta) y se mira moviéndolo.
  // Si el entorno no deja capturarlo (vista embebida), igual se mira moviendo el mouse
  // sobre el juego, sin apretar nada (freeLook); arrastrar también sigue andando.
  let dragging = false, lockFailed = false, over = false;
  document.addEventListener('pointerlockerror', () => { lockFailed = true; });
  canvas.addEventListener('click', () => {
    if (!state.isTouch && !state.freeView && cfg.cameraFollow.pointerLock && document.pointerLockElement !== canvas) {
      try { const p = canvas.requestPointerLock?.(); p?.catch?.(() => { lockFailed = true; }); } catch { lockFailed = true; }
    }
  });
  canvas.addEventListener('mouseenter', () => (over = true));
  canvas.addEventListener('mouseleave', () => { over = false; edgeX = 0; });
  // sin captura: el cursor se esconde mientras se juega y, si llega cerca del borde, la cámara
  // sigue girando sola (así nunca se "traba" contra el costado de la pantalla)
  let edgeX = 0, edgeY = 0;
  const freeMode = () => !state.freeView && cfg.cameraFollow.freeLook !== false && over && !state.isTouch && document.pointerLockElement !== canvas && (lockFailed || cfg.cameraFollow.freeLook === true);
  addEventListener('mousemove', (e) => {
    const r = canvas.getBoundingClientRect(), m = cfg.cameraFollow.edgeMargin ?? 0.1;
    const fx = (e.clientX - r.left) / r.width, fy = (e.clientY - r.top) / r.height;
    edgeX = fx < m ? -(m - fx) / m : fx > 1 - m ? (fx - (1 - m)) / m : 0;
    edgeY = fy < m * 0.8 ? -(m * 0.8 - fy) / (m * 0.8) : fy > 1 - m * 0.8 ? (fy - (1 - m * 0.8)) / (m * 0.8) : 0;
    canvas.style.cursor = freeMode() ? 'none' : '';
  });
  canvas.addEventListener('mousedown', (e) => { if (e.button === 0) dragging = true; });
  addEventListener('mouseup', () => (dragging = false));
  addEventListener('mousemove', (e) => {
    const free = !state.freeView && cfg.cameraFollow.freeLook !== false && over && !state.isTouch && (lockFailed || cfg.cameraFollow.freeLook === true);
    if (!state.freeView && (document.pointerLockElement === canvas || dragging || free)) {   // (en la vista libre el mouse es de la órbita)
      state.lookDX += e.movementX; state.lookDY += e.movementY;
      state.lastLookTime = performance.now();
    }
  });
  canvas.addEventListener('wheel', (e) => { state.zoom += Math.sign(e.deltaY); e.preventDefault(); }, { passive: false });

  // ---------- táctil ----------
  const ui = document.getElementById('touch');
  const base = document.getElementById('stick-base'), knob = document.getElementById('stick-knob');
  let stick = null; // {id, x0, y0}
  const cams = new Map(); // id -> {x, y}
  let pinchDist = 0;
  const R = T.joystickRadius;

  function setStick(dx, dy) {
    const d = Math.hypot(dx, dy), k = d > R ? R / d : 1;
    dx *= k; dy *= k;
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    const m = Math.min(1, d / R);
    state.move.x = (dx / R);
    state.move.y = -(dy / R);
    state.touchRun = m > T.runThreshold;
  }
  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch') return;
    e.preventDefault();
    if (!state.isTouch) { state.isTouch = true; state.onTouchStart?.(); }
    ui.style.display = 'block';
    try { canvas.setPointerCapture(e.pointerId); } catch { /* puntero sintético */ }
    if (!stick && e.clientX < innerWidth * 0.45) {
      stick = { id: e.pointerId, x0: e.clientX, y0: e.clientY };
      base.style.display = 'block'; base.classList.remove('home');
      base.style.left = e.clientX - R + 'px'; base.style.top = e.clientY - R + 'px';
      setStick(0, 0);
    } else {
      cams.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (cams.size === 2) { const [a, b] = [...cams.values()]; pinchDist = Math.hypot(a.x - b.x, a.y - b.y); }
    }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'touch') return;
    if (stick && e.pointerId === stick.id) { setStick(e.clientX - stick.x0, e.clientY - stick.y0); return; }
    const c = cams.get(e.pointerId);
    if (!c) return;
    if (cams.size === 1) {
      state.lookDX += (e.clientX - c.x) * T.lookSensitivity;
      state.lookDY += (e.clientY - c.y) * T.lookSensitivity;
      state.lastLookTime = performance.now();
    }
    c.x = e.clientX; c.y = e.clientY;
    if (cams.size === 2) {
      const [a, b] = [...cams.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
      state.zoom += (pinchDist - d) / 40; pinchDist = d;
    }
  });
  // en el celular el joystick queda siempre a la vista abajo a la izquierda (semitransparente); al tocar en la
  // mitad izquierda de la pantalla se mueve debajo del dedo y al soltar vuelve a su lugar
  const home = () => {
    base.style.display = state.isTouch ? 'block' : 'none';
    base.style.left = (T.joystickMargin ?? 28) + 'px';
    base.style.top = innerHeight - 2 * R - (T.joystickMargin ?? 28) - (T.joystickBottom ?? 20) + 'px';
    base.classList.add('home');
    knob.style.transform = 'translate(0px, 0px)';
  };
  const end = (e) => {
    if (e.pointerType !== 'touch') return;
    if (stick && e.pointerId === stick.id) { stick = null; state.move.x = state.move.y = 0; state.touchRun = false; home(); }
    cams.delete(e.pointerId);
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  // pantallas táctiles (aunque tengan mouse): mostrar el joystick desde el principio
  if (!state.isTouch && (navigator.maxTouchPoints > 0 && matchMedia('(hover: none)').matches)) state.isTouch = true;
  if (state.isTouch) ui.style.display = 'block';
  home();
  addEventListener('resize', () => { if (!stick) home(); });

  // ---------- por frame ----------
  state.update = () => {
    if (!stick) {
      const k = (c) => keys.has(c);
      const x = (k('KeyD') || k('ArrowRight') ? 1 : 0) - (k('KeyA') || k('ArrowLeft') ? 1 : 0);
      const y = (k('KeyW') || k('ArrowUp') ? 1 : 0) - (k('KeyS') || k('ArrowDown') ? 1 : 0);
      const l = Math.hypot(x, y) || 1;
      state.move.x = x / l; state.move.y = y / l;
      state.run = k('ShiftLeft') || k('ShiftRight');   // esprint
      state.walk = k('KeyC') || k('AltLeft');           // caminar despacio
      // girar la cámara con Q / E (por si el mouse no se puede capturar)
      if (!state.freeView) state.lookDX += ((k('KeyE') ? 1 : 0) - (k('KeyQ') ? 1 : 0)) * 14;
      // giro continuo con el mouse cerca del borde de los costados (modo sin captura). Arriba y abajo no: la
      // inclinación tiene tope, y con el cursor escondido pegado al borde la cámara quedaba trabada mirando al piso
      if (freeMode()) state.lookDX += edgeX * (cfg.cameraFollow.edgeSpeed ?? 16);
    } else state.run = !!state.touchRun;
  };
  // al volver a jugar (después de la vista libre o de aparecer): sin giros pendientes
  state.resetLook = () => { state.lookDX = state.lookDY = state.zoom = 0; edgeX = edgeY = 0; };
  state.consumeLook = () => { const r = [state.lookDX, state.lookDY, state.zoom]; state.lookDX = state.lookDY = state.zoom = 0; return r; };
  return state;
}
