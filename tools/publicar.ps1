# Publica el juego en GitHub Pages: https://fransprovieri.github.io/Tandil-GTA/
# Arma la versión final (dist/) y la sube como único commit a la rama gh-pages (se reemplaza cada vez,
# así el repo no acumula copias viejas de los modelos).
# Uso:  powershell -File tools\publicar.ps1
$ErrorActionPreference = 'Stop'
$env:Path = 'C:\Program Files\Git\cmd;' + $env:Path
Set-Location (Split-Path $PSScriptRoot -Parent)
npm run build
if ($LASTEXITCODE -ne 0) { throw 'fallo el build' }
$url = git remote get-url origin
Push-Location dist
try {
  New-Item -ItemType File -Force .nojekyll | Out-Null       # que GitHub sirva los archivos tal cual
  if (Test-Path .git) { Remove-Item -Recurse -Force .git }
  git init -q -b gh-pages
  git add -A
  git -c user.name='fransprovieri' -c user.email='246107158+fransprovieri@users.noreply.github.com' commit -q -m ('Publicacion ' +(Get-Date -Format 'yyyy-MM-dd HH:mm'))
  git push -f $url gh-pages
  if ($LASTEXITCODE -ne 0) { throw 'fallo el push' }
} finally {
  if (Test-Path .git) { Remove-Item -Recurse -Force .git }
  Pop-Location
}
Write-Host 'Listo: https://fransprovieri.github.io/Tandil-GTA/ (tarda 1-2 minutos en actualizarse)'
