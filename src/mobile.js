// Celular: jugar en horizontal.
//  - Al primer toque se pide pantalla completa y se traba la orientación en horizontal (Android/Chrome lo
//    permite; el navegador exige que sea después de un toque).
//  - Si igual queda vertical (iPhone/Safari no deja trabarla), aparece un cartel "Girá el celular".
//  - Instalado como app (Agregar a pantalla de inicio) abre directo en horizontal (manifest.webmanifest).
const isPhone = matchMedia('(pointer: coarse)').matches || (navigator.maxTouchPoints > 0 && matchMedia('(hover: none)').matches);

export function setupMobile() {
  if (!isPhone) return;
  const el = document.getElementById('rotate');
  const portrait = () => innerHeight > innerWidth;
  const update = () => { if (el) el.style.display = portrait() ? 'flex' : 'none'; };
  addEventListener('resize', update);
  screen.orientation?.addEventListener?.('change', update);
  update();

  let tried = false;
  const goLandscape = async () => {
    if (tried) return; tried = true;
    try {
      const d = document.documentElement;
      if (!document.fullscreenElement && d.requestFullscreen) await d.requestFullscreen({ navigationUI: 'hide' });
      await screen.orientation?.lock?.('landscape');
    } catch { /* iPhone u otro navegador que no deja: queda el cartel */ }
    setTimeout(update, 300);
  };
  // el primer toque en cualquier lado (también sobre el cartel)
  addEventListener('pointerdown', goLandscape, { capture: true });
  addEventListener('touchend', goLandscape, { capture: true });
  el?.addEventListener('click', () => { tried = false; goLandscape(); });
}
