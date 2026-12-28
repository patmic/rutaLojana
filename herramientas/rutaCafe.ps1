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
  @{ id = 'soul-coffee-house'; nombre = 'Soul Coffee House'; direccion = 'Roma y París'
     lat = -3.9912983; lng = -79.1978975; fuente = 'KmCero'
     horario = @{ '1' = @(, @('16:00', '21:00')); '2' = @(@('09:00', '12:00'), @('16:00', '21:00')); '3' = @(@('09:00', '12:00'), @('16:00', '21:00')); '4' = @(@('09:00', '12:00'), @('16:00', '21:00')); '5' = @(@('09:00', '12:00'), @('16:00', '21:00')); '6' = @(@('09:00', '12:00'), @('16:00', '21:00')) } }
  @{ id = 'tamal-lojano'; nombre = 'Cafetería El Tamal Lojano'; direccion = '18 de Noviembre e Imbabura'
     lat = -3.9945731; lng = -79.204208; fuente = 'KmCero'
     horario = @{ '1' = @(, @('08:00', '20:30')); '2' = @(, @('08:00', '20:30')); '3' = @(, @('08:00', '20:30')); '4' = @(, @('08:00', '20:30')); '5' = @(, @('08:00', '20:30')); '6' = @(@('08:00', '12:00'), @('15:30', '20:00')); '7' = @(, @('08:00', '12:00')) } }
  @{ id = 'cafe-indera'; nombre = 'Café Indera'; direccion = '18 de Noviembre entre 10 de Agosto y Eguiguren'
     lat = -3.9970075; lng = -79.2040043; fuente = 'KmCero'
     horario = @{ '1' = @(, @('08:00', '20:00')); '2' = @(, @('08:00', '20:00')); '3' = @(, @('08:00', '20:00')); '4' = @(, @('08:00', '20:00')); '5' = @(, @('08:00', '20:00')); '6' = @(, @('08:00', '20:00')); '7' = @(, @('08:00', '13:30')) } }
  @{ id = 'emporio-lojano'; nombre = 'Emporio Lojano'; direccion = '10 de Agosto entre Sucre y Bolívar'
     lat = -3.9972254; lng = -79.2025968; fuente = 'KmCero'
     horario = @{ '1' = @(, @('09:00', '21:00')); '2' = @(, @('09:00', '21:00')); '3' = @(, @('09:00', '22:00')); '4' = @(, @('09:00', '22:00')); '5' = @(, @('09:00', '23:00')); '6' = @(, @('09:00', '21:00')); '7' = @(, @('11:00', '17:00')) } }
  @{ id = 'ginas-cafe'; nombre = 'Gina''s Café De La Casa'; direccion = 'Simón Bolívar y 10 de Agosto'
     lat = -3.997004; lng = -79.2021267; fuente = 'KmCero'
     horario = @{ '1' = @(, @('08:00', '21:30')); '2' = @(, @('08:00', '18:00')); '3' = @(, @('08:00', '21:30')); '4' = @(, @('08:00', '21:30')); '5' = @(, @('08:00', '21:30')); '6' = @(, @('08:00', '21:30')); '7' = @(, @('10:00', '19:00')) } }
  @{ id = 'insignia-bistro'; nombre = 'Insignia Bistro Lounge'; direccion = 'Bernardo Valdivieso entre Colón y Eguiguren'
     lat = -3.9957752; lng = -79.2013299; fuente = 'KmCero'
     horario = @{ '1' = @(, @('07:00', '22:00')); '2' = @(, @('07:00', '22:00')); '3' = @(, @('07:00', '22:00')); '4' = @(, @('07:00', '22:00')); '5' = @(, @('07:00', '22:00')); '6' = @(, @('07:00', '22:00')); '7' = @(, @('07:00', '22:00')) } }
  @{ id = 'cake-shop-loja'; nombre = 'Cake Shop Loja'; direccion = 'Bolívar y Miguel Riofrío, CC La Casona'
     lat = -3.9993602; lng = -79.2020416; fuente = 'KmCero'
     horario = @{ '1' = @(, @('10:00', '20:00')); '2' = @(, @('10:00', '20:00')); '3' = @(, @('10:00', '20:00')); '4' = @(, @('10:00', '20:00')); '5' = @(, @('10:00', '20:00')); '6' = @(, @('10:00', '20:00')) } }
  @{ id = 'hortencia-coffee'; nombre = 'Hortencia Coffee Essence'; direccion = 'Azuay 156-23 entre Sucre y Bolívar'
     lat = -4.0004065; lng = -79.2025024; fuente = 'KmCero'
     horario = @{ '1' = @(, @('16:00', '21:00')); '2' = @(@('08:00', '12:00'), @('16:00', '21:00')); '3' = @(@('08:00', '12:00'), @('16:00', '21:00')); '4' = @(@('08:00', '12:00'), @('16:00', '21:00')); '5' = @(@('08:00', '12:00'), @('16:00', '21:00')); '6' = @(@('08:00', '12:00'), @('16:00', '21:00')) } }
  @{ id = 'kaweh-coffee'; nombre = 'Kaweh Coffee Shop'; direccion = 'Alonso de Mercadillo y Bolívar'
     lat = -4.0013035; lng = -79.201474; fuente = 'KmCero'
     horario = @{ '1' = @(@('10:00', '12:00'), @('16:00', '21:00')); '2' = @(@('10:00', '12:00'), @('16:00', '21:00')); '3' = @(@('10:00', '12:00'), @('16:00', '21:00')); '4' = @(@('10:00', '12:00'), @('16:00', '21:00')); '5' = @(@('10:00', '12:00'), @('16:00', '21:00')); '6' = @(, @('15:00', '21:00')) } }
  @{ id = 'cumanda-coffee'; nombre = 'Cumandá Special Coffee'; direccion = 'Bernardo Valdivieso 209-33 entre Mercadillo y Azuay'
     lat = -4.0007897; lng = -79.2009858; fuente = 'App Ruta del Café y KmCero'
     horario = @{ '1' = @(@('09:30', '13:00'), @('15:30', '20:00')); '2' = @(@('09:30', '13:00'), @('15:30', '20:00')); '3' = @(@('09:30', '13:00'), @('15:30', '20:00')); '4' = @(@('09:00', '13:00'), @('15:30', '20:00')); '5' = @(@('09:30', '13:00'), @('15:30', '20:00')); '6' = @(@('10:30', '13:00'), @('16:00', '20:00')) } }
  @{ id = 'cronopios-cafe'; nombre = 'Cronopios Café'; direccion = 'Bernardo Valdivieso y Azuay'
     lat = -4.0003898; lng = -79.2006097; fuente = 'App Ruta del Café y KmCero'
     horario = @{ '1' = @(, @('16:00', '21:00')); '2' = @(@('09:00', '12:00'), @('16:00', '21:00')); '3' = @(@('09:00', '12:00'), @('16:00', '21:00')); '4' = @(@('09:00', '12:00'), @('16:00', '21:00')); '5' = @(@('09:00', '12:00'), @('16:00', '21:00')); '6' = @(, @('04:00', '21:00')) } }
  @{ id = 'bareque-cafe-arte'; nombre = 'Bareque Café Arte'; direccion = 'Azuay 162-46 y Juan José Peña'
     lat = -4.0000502; lng = -79.1993061; fuente = 'KmCero'
     horario = @{ '1' = @(, @('15:00', '22:00')); '2' = @(, @('15:00', '22:00')); '3' = @(, @('15:00', '22:00')); '4' = @(, @('15:00', '22:00')); '5' = @(, @('15:00', '23:30')); '6' = @(, @('15:00', '23:30')) } }
  @{ id = 'lojanias'; nombre = 'Lojanías'; direccion = 'Bernardo Valdivieso y Catacocha'
     lat = -4.0033579; lng = -79.2008673; fuente = 'KmCero'
     horario = @{ '1' = @(, @('08:30', '20:00')); '2' = @(, @('08:30', '20:00')); '3' = @(, @('08:30', '20:00')); '4' = @(, @('08:30', '20:00')); '5' = @(, @('08:30', '20:00')); '6' = @(, @('08:30', '20:00')) } }
  @{ id = 'el-cafe-de-la-casa'; nombre = 'El Café de la Casa'; direccion = 'Sucre 14-84 y Cariamanga'
     lat = -4.0045508; lng = -79.2025197; fuente = 'KmCero'
     horario = @{ '1' = @(, @('07:00', '21:00')); '2' = @(, @('07:00', '21:00')); '3' = @(, @('07:00', '21:00')); '4' = @(, @('07:00', '21:00')); '5' = @(, @('07:00', '21:00')); '6' = @(, @('07:00', '20:00')); '7' = @(, @('08:00', '12:00')) } }
  @{ id = 'plaza-lourdes-cafe'; nombre = 'Plaza Lourdes Specialty Coffee Shop'; direccion = 'XQWW+XG3'
     lat = -4.0027266; lng = -79.2036849; fuente = 'KmCero'
     horario = @{ '1' = @(, @('16:00', '21:00')); '2' = @(, @('16:00', '21:00')); '3' = @(, @('16:00', '21:00')); '4' = @(, @('16:00', '21:00')); '5' = @(, @('16:00', '22:00')); '6' = @(, @('16:00', '22:00')) } }
  @{ id = 'kaffee-combi'; nombre = 'Kaffee Combi'; direccion = 'Uruguay y Nicaragua'
     lat = -4.0059548; lng = -79.2088156; fuente = 'KmCero'
     horario = @{ '1' = @(, @('16:00', '21:00')); '2' = @(, @('16:00', '21:00')); '3' = @(, @('16:00', '21:00')); '4' = @(, @('16:00', '21:00')); '5' = @(, @('16:00', '21:00')) } }
  @{ id = 'kanta-munani'; nombre = 'Kanta Munani Coffee Roasters'; direccion = 'Gustavo Serrano y Alberto Zambrano'
     lat = -4.0178867; lng = -79.2177444; fuente = 'KmCero'
     horario = @{ '1' = @(, @('09:00', '20:00')); '2' = @(, @('09:00', '20:00')); '3' = @(, @('09:00', '20:00')); '4' = @(, @('09:00', '20:00')); '5' = @(, @('09:00', '20:00')); '6' = @(, @('09:00', '23:59')) } }
)

# Cafeterías que muestra la app Ruta del Café y que no entran en la ruta porque no se
# confirmó una ubicación en la ciudad de Loja. Al confirmarla, pásalas a la lista de arriba.
#   1823 Coffee Shop     lunes a sábado, desde 10:00   el local hallado está en Cariamanga
#   Beverly Hills Café   todos los días, 08:00-19:00   el local hallado está en Vilcabamba
#   Cafetería (nombre cortado en la captura)           lunes a sábado, 15:00-21:00 y domingo
#   Cafetería Hacienda (nombre cortado)                martes a domingo, 08:00-19:00
#   Chaguarpamba Su Café martes a domingo, 09:00-19:00 el local hallado está en Chaguarpamba
#   Chorora Specialty    lunes a sábado, 08:15-18:00
#   Corazón Negro        todos los días, 06:00-23:00   está en Catamayo, no se camina
#   Dolce Vita Gelateria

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
# Los teléfonos, si los hay, van fuera de git: privado\cafeterias-telefonos.json, {"id": "+593…"}.
$telefonos = $null
$archivo = Join-Path $raiz 'privado\cafeterias-telefonos.json'
if (Test-Path $archivo) { $telefonos = Get-Content $archivo -Raw -Encoding UTF8 | ConvertFrom-Json }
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
    latitude = $c.lat; longitude = $c.lng; category = 'Cafetería'; contact_phone = $telefonos.($c.id)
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
