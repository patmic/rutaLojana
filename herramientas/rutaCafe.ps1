<#
.SYNOPSIS
  Crea la "Ruta de café" en el mapa de Ruta Lojana con las cafeterías de la lista de abajo.
.DESCRIPTION
  1. Respalda la base de datos fuera del repositorio.
  2. Crea las cafeterías que todavía no existen. Un negocio que ya existe no se cambia.
  3. Pone la ruta "cafe" primera en el selector, sin tocar las otras rutas.
  Las cafeterías nuevas solo muestran su ficha: sin pedidos, reservas ni premios, porque
  todavía no se han sumado a Ruta Lojana.
  El orden de la lista es el orden en que se camina. No escribas teléfonos: el repositorio es público.
.EXAMPLE
  powershell -ExecutionPolicy Bypass -File herramientas\rutaCafe.ps1
#>
param([string]$Url = 'http://localhost:4100', [string]$Entorno)

$ErrorActionPreference = 'Stop'

# Una línea por cafetería. Solo datos tomados de la fuente, nunca inventados.
#   @{ id = 'mi-cafe'; nombre = 'Mi Café'; direccion = 'Calle y número'; lat = -3.99; lng = -79.20
#      horario = @{ '1' = @(, @('08:00', '20:00')) }; fuente = 'de dónde salió' }
# En horario, 1 es lunes y 7 domingo; si no se conoce, se omite. Si la cafetería ya está
# en la app, basta con su id.
$cafeterias = @(
)

if (-not $cafeterias) {
  Write-Host "`nTodavía no hay cafeterías en la lista de este archivo: no se cambia nada.`n" -ForegroundColor Yellow
  exit 1
}

$raiz = Split-Path $PSScriptRoot -Parent
$proyecto = Join-Path $raiz 'localidad-ecosystem'
if (-not $Entorno) { $Entorno = Join-Path $proyecto '.env' }
function Get-Valor([string]$Nombre) {
  $linea = @([IO.File]::ReadAllLines($Entorno) | Where-Object { $_ -match "^\s*$Nombre\s*=" })[-1]
  if ($linea) { return ($linea -replace '^[^=]*=', '' -replace '\s+#.*$', '').Trim().Trim('"', "'") }
  return ''
}
$compose = @('compose', '--project-directory', $proyecto, '--env-file', $Entorno, '--profile', 'all')

# --- Respaldo ----------------------------------------------------------------
$carpeta = Join-Path (Split-Path $raiz -Parent) ('webAppRutaLojana-respaldos\' + (Get-Date -Format 'yyyy-MM-dd-HHmmss'))
New-Item -ItemType Directory -Force $carpeta | Out-Null
docker @compose exec -T postgres sh -c 'pg_dump -U $POSTGRES_USER -d $POSTGRES_DB -f /tmp/antes-ruta-cafe.sql'
if ($LASTEXITCODE -ne 0) { throw 'No se pudo respaldar la base: no se cambia nada.' }
docker @compose cp postgres:/tmp/antes-ruta-cafe.sql "$carpeta\base.sql"
if ($LASTEXITCODE -ne 0) { throw 'No se pudo copiar el respaldo: no se cambia nada.' }
Write-Host "Respaldo en $carpeta"

# --- API ---------------------------------------------------------------------
$cabeceras = @{}
function Invoke-Api([string]$Metodo, [string]$Ruta, $Cuerpo, [string]$Negocio) {
  $p = @{ Method = $Metodo; Uri = "$Url$Ruta"; Headers = $cabeceras.Clone(); UseBasicParsing = $true }
  if ($Negocio) { $p.Headers['X-Tenant-ID'] = $Negocio }
  if ($Cuerpo) {
    $p.Body = [Text.Encoding]::UTF8.GetBytes(($Cuerpo | ConvertTo-Json -Depth 8 -Compress))
    $p.ContentType = 'application/json'
  }
  $r = Invoke-WebRequest @p
  # Se lee como UTF-8: Windows PowerShell rompe los acentos si el servidor no lo dice.
  if ($r.RawContentStream.Length) { return ([Text.Encoding]::UTF8.GetString($r.RawContentStream.ToArray()) | ConvertFrom-Json) }
}
$sesion = Invoke-Api POST '/api/auth/login' @{ email = (Get-Valor 'SUPERADMIN_EMAIL'); password = (Get-Valor 'SUPERADMIN_PASSWORD') }
$cabeceras['Authorization'] = "Bearer $($sesion.access_token)"

# Las rutas se cambian todas juntas y la lectura pública no trae negocios suspendidos:
# si falta alguna parada, se detiene antes de borrarla.
$rutas = @(Invoke-Api GET '/api/public/routes' | ForEach-Object { $_ })
$enBase = [int](docker @compose exec -T postgres sh -c 'psql -U $POSTGRES_USER -d $POSTGRES_DB -Atc \"SELECT count(*) FROM tenancy.route_stops\"')
$visibles = ($rutas | ForEach-Object { @($_.stops).Count } | Measure-Object -Sum).Sum
if ($enBase -ne [int]$visibles) { throw 'Hay un negocio suspendido dentro de una ruta. Reactívalo o quítalo de la ruta antes de seguir.' }

# --- Cafeterías ---------------------------------------------------------------
$negocios = @{}
Invoke-Api GET '/api/tenants' | ForEach-Object { $_ } | ForEach-Object { $negocios[$_.tenant_id] = $_ }
$nuevas = 0
foreach ($c in $cafeterias) {
  if ($negocios.ContainsKey($c.id)) { Write-Host "Ya existe, no se cambia: $($c.id)"; continue }
  if (-not ($c.nombre -and $c.lat -and $c.lng)) { throw "A $($c.id) le falta nombre o ubicación." }
  $correo = "admin@$($c.id).test"
  Invoke-Api POST '/api/tenants' @{
    tenant_id = $c.id; template_id = 'template-cafeteria'; display_name = $c.nombre
    contact_name = 'Por confirmar'; contact_email = $correo; address = "$($c.direccion)"
    latitude = $c.lat; longitude = $c.lng; category = 'Cafetería'
    admin_email = $correo; admin_password = [guid]::NewGuid().ToString('N')
  } | Out-Null
  foreach ($m in 'catalog', 'promos', 'reservations', 'orders', 'loyalty') {
    Invoke-Api PUT "/api/tenants/$($c.id)/modules/$m" @{ enabled = $false } | Out-Null
  }
  if ($c.horario) { Invoke-Api PUT "/api/tenants/$($c.id)/hours" @{ opening_hours = $c.horario } | Out-Null }
  $negocios[$c.id] = [pscustomobject]@{ latitude = $c.lat; longitude = $c.lng }
  $nuevas++
  Write-Host "Creada: $($c.nombre)"
}

# --- Ruta, con el camino a pie por las calles ---------------------------------
$paradas = @()
$anterior = $null
foreach ($c in $cafeterias) {
  $n = $negocios[$c.id]
  if (-not $n -or $null -eq $n.latitude) { throw "$($c.id) no tiene ubicación." }
  $punto = [string]::Format([Globalization.CultureInfo]::InvariantCulture, '{0},{1}', $n.longitude, $n.latitude)
  $camino = @(); $metros = 0
  if ($anterior) {
    $r = Invoke-RestMethod "https://routing.openstreetmap.de/routed-foot/route/v1/foot/$anterior;$punto`?overview=full&geometries=geojson" -TimeoutSec 30
    $camino = $r.routes[0].geometry.coordinates
    $metros = [int][Math]::Round($r.routes[0].distance)
    Start-Sleep -Seconds 1
  }
  $paradas += @{ tenant_id = $c.id; meters = $metros; path = @($camino) }
  $anterior = $punto
}
$otras = @($rutas | Where-Object { $_.route_id -ne 'cafe' })
$todas = @(@{ route_id = 'cafe'; name = 'Ruta de café'; stops = @($paradas) }) + $otras
Invoke-Api PUT '/api/routes' @{ routes = $todas } | Out-Null

Write-Host "`nLista: $($paradas.Count) paradas en la Ruta de café, $nuevas cafeterías nuevas. $Url" -ForegroundColor Green
