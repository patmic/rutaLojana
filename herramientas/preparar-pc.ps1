<#
.SYNOPSIS
  Revisa si esta PC puede trabajar en Ruta Lojana y ayuda a instalar lo que falta.
.DESCRIPTION
  Primero muestra qué hay y qué falta. Después pregunta, uno por uno, antes de instalar.
  No toca contraseñas, no crea el archivo .env y no cambia el código.
.EXAMPLE
  powershell -ExecutionPolicy Bypass -File herramientas\preparar-pc.ps1 -SoloRevisar
#>
param([switch]$SoloRevisar)

$ErrorActionPreference = 'Stop'

function Get-Version([string]$Programa, [string[]]$Argumentos) {
  if (-not (Get-Command $Programa -ErrorAction SilentlyContinue)) { return $null }
  $previo = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try { $texto = (& $Programa @Argumentos 2>&1 | Out-String) } catch { return $null } finally { $ErrorActionPreference = $previo }
  if ($texto -match '(\d+)\.(\d+)(\.(\d+))?') { return [version]$Matches[0] }
  return $null
}

# Las versiones salen de localidad-ecosystem/README.md y de la guía de Gentle AI.
$pnpm = 'pnpm@12.31.0'
$gentle = 'github.com/gentleman-programming/gentle-ai/v5/cmd/gentle-ai@v5.2.0'
$piezas = @(
  @{ Nombre = 'Git'; Programa = 'git'; Args = @('--version'); Minimo = '2.30'; Para = 'traer y subir cambios'
     Orden = 'winget install --id Git.Git -e' }
  @{ Nombre = 'GitHub CLI'; Programa = 'gh'; Args = @('--version'); Minimo = '2.0'; Para = 'abrir pull requests'
     Orden = 'winget install --id GitHub.cli -e' }
  @{ Nombre = 'Node'; Programa = 'node'; Args = @('--version'); Minimo = '22.12'; Para = 'las pantallas'
     Orden = 'winget install --id OpenJS.NodeJS.LTS -e' }
  @{ Nombre = 'pnpm'; Programa = 'pnpm'; Args = @('--version'); Minimo = '12.31'; Para = 'instalar las piezas de las pantallas'
     Orden = "npm install -g $pnpm" }
  @{ Nombre = 'Docker Desktop'; Programa = 'docker'; Args = @('--version'); Minimo = '24.0'; Para = 'levantar todo el proyecto'
     Orden = 'winget install --id Docker.DockerDesktop -e' }
  @{ Nombre = 'Go'; Programa = 'go'; Args = @('version'); Minimo = '1.25.10'; Para = 'los servicios y Gentle AI'
     Orden = 'winget install --id GoLang.Go -e' }
  @{ Nombre = 'Gentle AI'; Programa = 'gentle-ai'; Args = @('version'); Minimo = '5.0'; Para = 'que las dos IA trabajen con el mismo método'
     Orden = "go install $gentle" }
)

Write-Host "`nRuta Lojana: revisión de esta PC`n"
$faltan = @()
foreach ($p in $piezas) {
  $v = Get-Version $p.Programa $p.Args
  if ($null -eq $v) { Write-Host ("  FALTA    {0,-15} {1}" -f $p.Nombre, $p.Para) -ForegroundColor Yellow; $faltan += $p }
  elseif ($v -lt [version]$p.Minimo) {
    Write-Host ("  ANTIGUO  {0,-15} tienes {1}, hace falta {2} o superior" -f $p.Nombre, $v, $p.Minimo) -ForegroundColor Yellow
    $faltan += $p
  }
  else { Write-Host ("  BIEN     {0,-15} {1}" -f $p.Nombre, $v) -ForegroundColor Green }
}

if (-not $faltan) { Write-Host "`nNo falta nada. Sigue en docs\equipo\instalar.md, paso 3.`n"; exit 0 }
if ($SoloRevisar) { Write-Host "`nNo se instaló nada. Quita -SoloRevisar para instalar.`n"; exit 0 }

Write-Host "`nSe pregunta antes de cada instalación.`n"
foreach ($p in $faltan) {
  Write-Host "$($p.Nombre): $($p.Orden)"
  if ((Read-Host '  ¿Instalar? (s/n)') -notmatch '^[sS]') { Write-Host '  Se deja como está.'; continue }
  $partes = $p.Orden -split ' '
  if (-not (Get-Command $partes[0] -ErrorAction SilentlyContinue)) {
    Write-Host "  No se encuentra '$($partes[0])'. Cierra esta ventana, abre otra y vuelve a correr el script." -ForegroundColor Yellow
    continue
  }
  & $partes[0] @($partes[1..($partes.Count - 1)])
  if ($LASTEXITCODE -ne 0) { Write-Host "  No se pudo instalar $($p.Nombre) (código $LASTEXITCODE)." -ForegroundColor Red }
}
Write-Host "`nCierra esta ventana, abre otra y corre el script de nuevo para confirmar.`n"
