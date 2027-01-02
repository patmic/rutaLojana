<#
.SYNOPSIS
  Abre Ruta Lojana en esta PC, en http://localhost:4100, con los negocios de ejemplo y las rutas del mapa.
.DESCRIPTION
  Solo necesita Docker Desktop encendido. Completa las claves que falten en
  webCore\.env sin cambiar las que ya están, arranca todo y carga lo que falte: seis
  negocios ficticios, los de la bitácora y las cuatro rutas.
  Se puede repetir: un negocio completo no se toca. La primera vez, las visitas y búsquedas de los
  seis ficticios se reemplazan por un mes de actividad inventada.
.EXAMPLE
  powershell -ExecutionPolicy Bypass -File herramientas\ver-en-mi-pc.ps1
#>
param([string]$Entorno, [switch]$SinNavegador)

# Docker escribe su avance como si fuera un error: se revisa el código de salida.
$ErrorActionPreference = 'Continue'
$raiz = Split-Path $PSScriptRoot -Parent
# La carpeta de la app se llamaba localidad-ecosystem: el .env, que Git no mueve, se trae a la nueva.
$envViejo = Join-Path $raiz 'localidad-ecosystem\.env'
$envNuevo = Join-Path $raiz 'webCore\.env'
if ((Test-Path $envViejo) -and -not (Test-Path $envNuevo)) { Move-Item $envViejo $envNuevo }
Set-Location (Join-Path $raiz 'webCore')
if (-not $Entorno) { $Entorno = Join-Path (Get-Location) '.env' }

function Stop-Con([string]$Mensaje) { Write-Host "`n$Mensaje`n" -ForegroundColor Red; exit 1 }
function New-Clave { ([guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N')) }
function Get-Valor([string]$Nombre) {
  $linea = @([IO.File]::ReadAllLines($Entorno) | Where-Object { $_ -match "^\s*$Nombre\s*=" })[-1]
  if ($linea) { return ($linea -replace '^[^=]*=', '' -replace '\s+#.*$', '').Trim().Trim('"', "'") }
  return ''
}
function Add-Valor([string]$Nombre, [string]$Valor) {
  [IO.File]::AppendAllText($Entorno, "`n$Nombre=$Valor`n")
}
function Test-Libre([int]$Puerto) {
  $escucha = New-Object Net.Sockets.TcpListener ([Net.IPAddress]::Loopback, $Puerto)
  $escucha.ExclusiveAddressUse = $true
  try { $escucha.Start(); $escucha.Stop(); return $true } catch { return $false }
}

docker info *> $null
if ($LASTEXITCODE -ne 0) { Stop-Con 'Docker no responde. Abre Docker Desktop, espera a que diga "Engine running" y repite.' }

# --- Claves -----------------------------------------------------------------
if (-not (Test-Path $Entorno)) {
  [IO.File]::WriteAllText($Entorno, "# Creado por herramientas/ver-en-mi-pc.ps1. No lo subas a git.`n")
  # Una base de una descarga anterior tiene otra clave: se empieza una aparte y aquella se conserva.
  docker volume inspect localidad-ecosystem_postgres-data *> $null
  if ($LASTEXITCODE -eq 0) {
    Add-Valor 'COMPOSE_PROJECT_NAME' 'ruta-lojana'
    $viejos = @(docker ps -q --filter 'label=com.docker.compose.project=localidad-ecosystem')
    if ($viejos) { Write-Host 'Detengo la versión anterior. Sus datos se conservan.'; docker stop $viejos | Out-Null }
  }
}
# Sin nombre de proyecto, Compose usaba el de la carpeta antigua: se fija para seguir con esos datos.
if (-not (Get-Valor 'COMPOSE_PROJECT_NAME')) {
  docker volume inspect localidad-ecosystem_postgres-data *> $null
  if ($LASTEXITCODE -eq 0) { Add-Valor 'COMPOSE_PROJECT_NAME' 'localidad-ecosystem' }
}
$claves = @('JWT_SECRET', 'POSTGRES_PASSWORD', 'GRAFANA_ADMIN_PASSWORD', 'SUPERADMIN_PASSWORD', 'DEMO_ADMIN_PASSWORD')
$claves += 'TENANT_AUTH', 'CATALOG', 'PROMOS', 'RESERVATIONS', 'ORDERS', 'OBSERVABILITY', 'LOYALTY', 'MEDIA' | ForEach-Object { "DB_PASSWORD_$_" }
if (-not (Get-Valor 'SUPERADMIN_EMAIL')) { Add-Valor 'SUPERADMIN_EMAIL' 'admin@ruta-lojana.test' }
foreach ($c in $claves) { if (-not (Get-Valor $c)) { Add-Valor $c (New-Clave) } }

$compose = @('compose', '--env-file', $Entorno, '--profile', 'all')

# --- Puertos: si otro programa usa uno, se toma el siguiente libre ------------
$puertos = [ordered]@{
  EDGE_PORT = 4100; MAILPIT_PORT = 8025; POSTGRES_PORT = 5432; API_GATEWAY_PORT = 8180
  SHELL_HOST_PORT = 4000; MFE_CATALOG_PORT = 4001; MFE_PROMOS_PORT = 4002; MFE_RESERVATIONS_PORT = 4003
  MFE_ORDERS_PORT = 4004; PORTAL_PORT = 4005; MFE_LOYALTY_PORT = 4006; ADMIN_ONBOARDING_PORT = 4010
  TENANT_AUTH_PORT = 8001; CATALOG_PORT = 8002; PROMOS_PORT = 8003
  RESERVATIONS_PORT = 8004; OBSERVABILITY_PORT = 8005; ORDERS_PORT = 8006; LOYALTY_PORT = 8007
  MEDIA_PORT = 8008; PROMETHEUS_PORT = 9090; LOKI_PORT = 3100; GRAFANA_PORT = 3030
}
if (-not @(docker @compose ps -q 2>$null)) {
  foreach ($n in @($puertos.Keys)) {
    $actual = Get-Valor $n
    $puerto = if ($actual) { [int]$actual } else { $puertos[$n] }
    if (Test-Libre $puerto) { continue }
    $otro = $puerto + 10000
    while (-not (Test-Libre $otro)) { $otro++ }
    Write-Host "El puerto $puerto está ocupado: uso $otro."
    Add-Valor $n $otro
  }
}

# --- Arranque: de a dos, para no agotar la memoria al compilar ----------------
Write-Host "`nPreparo la app. La primera vez tarda varios minutos; no cierres esta ventana.`n"
$servicios = @(docker @compose config --services)
if ($LASTEXITCODE -ne 0) { Stop-Con 'Falta algo en el archivo .env. El detalle está arriba.' }
for ($i = 0; $i -lt $servicios.Count; $i += 2) {
  $par = $servicios[$i..([Math]::Min($i + 1, $servicios.Count - 1))]
  docker @compose build @par
  if ($LASTEXITCODE -ne 0) { Stop-Con "No se pudo compilar: $($par -join ', '). El detalle está arriba." }
}
docker @compose up -d
if ($LASTEXITCODE -ne 0) { Stop-Con 'No se pudo arrancar. El detalle está arriba.' }

$puerto = Get-Valor 'EDGE_PORT'; if (-not $puerto) { $puerto = 4100 }
$correos = Get-Valor 'MAILPIT_PORT'; if (-not $correos) { $correos = 8025 }
$url = "http://localhost:$puerto"
$sitios = $null
foreach ($n in 1..60) {
  try { $sitios = (Invoke-WebRequest "$url/api/public/sites" -TimeoutSec 5 -UseBasicParsing).Content; break } catch { Start-Sleep 3 }
}
if ($null -eq $sitios) { docker @compose ps -a; Stop-Con 'Algo no arrancó. Mira en la tabla cuál no dice "healthy".' }

# --- Negocios y rutas: solo lo que falte, sin instalar Node -------------------
function Import-Negocios([string]$Carpeta, [string]$Archivos) {
  $env:RUTA_CORREO = Get-Valor 'SUPERADMIN_EMAIL'
  $env:RUTA_CLAVE = Get-Valor 'SUPERADMIN_PASSWORD'
  $env:CLAVE_NEGOCIO = Get-Valor 'DEMO_ADMIN_PASSWORD'
  $edge = "$(docker @compose ps -q edge)".Trim()
  docker run --rm --network "container:$edge" -e RUTA_URL=http://localhost -e RUTA_CORREO -e RUTA_CLAVE -e CLAVE_NEGOCIO `
    -v "${raiz}/herramientas:/h:ro" -v "${Carpeta}:/datos:ro" node:22-alpine node /h/importar-negocio.mjs --sin-pisar $Archivos | Out-Host
  $bien = $LASTEXITCODE -eq 0
  Remove-Item Env:RUTA_CORREO, Env:RUTA_CLAVE, Env:CLAVE_NEGOCIO
  return $bien
}

if ($sitios -notmatch 'cafe-neblina') {
  Write-Host "`nCargo los seis negocios de ejemplo."
  if (Import-Negocios "$raiz/herramientas/demo" '/datos/*.json') {
    docker @compose cp ../herramientas/demo/actividad.sql postgres:/tmp/actividad.sql
    docker @compose cp ../herramientas/demo/calificaciones.sql postgres:/tmp/calificaciones.sql
    docker @compose exec -T postgres sh -c 'psql -q -U $POSTGRES_USER -d $POSTGRES_DB -f /tmp/actividad.sql -f /tmp/calificaciones.sql' | Out-Null
    if ($LASTEXITCODE -ne 0) { Write-Host 'Los negocios están, pero no se cargó la actividad de ejemplo.' -ForegroundColor Yellow }
  }
  else { Write-Host 'La app funciona, pero no se cargaron los ejemplos. El detalle está arriba.' -ForegroundColor Yellow }
}

# Sin rutas, el mapa no muestra el menú de Norte, Miradores, Sur y Centro.
$rutas = (Invoke-WebRequest "$url/api/public/routes" -TimeoutSec 30 -UseBasicParsing).Content
if ($rutas -notmatch 'route_id') {
  Write-Host "`nCargo los negocios de la bitácora y las cuatro rutas."
  docker run --rm -v "${raiz}/webs:/r/webs" -v "${raiz}/herramientas:/r/herramientas:ro" -w /r/webs/centro `
    node:22-alpine node --experimental-strip-types --no-warnings scripts/ruta-lojana.mjs
  if ($LASTEXITCODE -ne 0 -or -not (Import-Negocios "$raiz/webs/ruta-lojana-datos" '/datos/*.json')) {
    Write-Host 'La app funciona, pero no se cargaron las rutas. El detalle está arriba.' -ForegroundColor Yellow
  }
}

Write-Host "`nLista: $url" -ForegroundColor Green
Write-Host "  Panel    $url/admin"
Write-Host "  Correos  http://localhost:$correos  (aquí llegan los correos para aceptar una cuenta de cliente)"
Write-Host "  Cuenta del panel: SUPERADMIN_EMAIL y SUPERADMIN_PASSWORD, en $Entorno"
Write-Host "  Para apagarla: Docker Desktop > Containers > Stop`n"
if (-not $SinNavegador) { Start-Process $url }
