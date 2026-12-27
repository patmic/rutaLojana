#!/usr/bin/env python3
"""Guard of the Webs sites: limits, traffic, take-downs and backups. Runs on the server as root, from /opt/webs-guardia.

  aplicar            rebuild the nginx and Caddy files from sitios.json and the current state
  tick               every minute (systemd): count traffic, enforce quotas, refresh the panel
  baja|alta <slug>   take a site down or bring it back, at once
  respaldo           copy the order databases and the visit notes (also runs daily inside tick)
  enlace             print the private link of the board
"""
import datetime as dt, gzip, hashlib, json, os, re, secrets, shutil, socket, sqlite3, subprocess, sys, time
from pathlib import Path

B = Path('/opt/webs-guardia')
CFG = json.loads((B / 'sitios.json').read_text('utf-8'))
SITIOS = {s['slug']: s for s in CFG['sitios']}
BASE, CENTRO, IP, PROV = CFG['dominio'], CFG['centro'], CFG['ip'], CFG['provisional']
TABLERO = f'tablero.{CENTRO}'
CADDY_FILE = Path('/opt/sites.d/centro.caddy')
CADDY, GUARD, APP = 'caddy', 'webs-guardia', 'webs-app-1'
GB = 1024 ** 3
LOJA = dt.timezone(dt.timedelta(hours=-5))
BOT = re.compile(r'bot|crawl|spider|slurp|curl|wget|python|headless|preview|facebookexternal|whatsapp|scan|http-client|go-http|guardia', re.I)


def sh(*a, check=True, **k):
    return subprocess.run(a, check=check, capture_output=True, **k)


def host(s):
    return f"{s['slug']}.{CENTRO if s['grupo'] == 'centro' else BASE}"


def escribir(p, texto, modo=0o644):
    """Replaces the content in place: these files are bind-mounted and read by the containers."""
    p.parent.mkdir(parents=True, exist_ok=True)
    if p.exists() and p.read_text('utf-8') == texto:
        return False
    p.write_text(texto, 'utf-8'); p.chmod(modo)
    return True


def leer(p, vacio):
    try: return json.loads(p.read_text('utf-8'))
    except (FileNotFoundError, ValueError): return vacio


def estado(): return leer(B / 'datos/estado.json', {})


def guardar_estado(e):
    tmp = B / 'datos/estado.tmp'; tmp.write_text(json.dumps(e, indent=1, ensure_ascii=False), 'utf-8'); tmp.replace(B / 'datos/estado.json')


def clave():
    p = B / 'datos/clave'
    if not p.exists():
        p.parent.mkdir(exist_ok=True); p.write_text(secrets.token_urlsafe(24)); p.chmod(0o600)
    return p.read_text().strip()


def bitacora():
    """The notes of the walk: a folder of the nginx worker (uid 101), the only one that writes there. Made once and not touched again as root."""
    d = B / 'bitacora'
    if d.exists(): return
    d.mkdir(mode=0o700); f = d / 'bitacora.json'; f.write_text('{}'); f.chmod(0o600)
    for p in (f, d): os.chown(p, 101, 101)


def registro():
    """The access log must stay writable by root's group: after a rotation nginx gives the file to its worker, and its master, which runs
    without the power to bypass permissions, could not open it again. Without this a restart leaves every site down."""
    log = B / 'logs/acceso.log'; log.touch()
    if log.stat().st_mode & 0o777 != 0o664: log.chmod(0o664)


def pedidos():
    """The private order page of each business, asked to the app, which owns the keys. While the app does not answer the last list stays."""
    p = B / 'nginx/pedidos.map'
    if p.exists() and time.time() - p.stat().st_mtime < 290: return False
    try: enlaces = sh('docker', 'exec', APP, 'node', 'staff-links.mjs', timeout=20).stdout.decode().split()
    except (subprocess.SubprocessError, OSError) as err: print('order pages not read:', type(err).__name__, file=sys.stderr); return False
    validos = [m for x in enlaces if (m := re.fullmatch(rf'https://([a-z0-9-]+)\.{re.escape(BASE)}/\1/mesero/[\w-]{{16,64}}/', x))]
    cambio = bool(validos) and escribir(p, ''.join(f'/pedidos/{m[1]}/ "{m[0]}";\n' for m in validos), 0o600)
    if p.exists(): os.utime(p)
    return cambio


def nginx_archivos():
    e = estado(); k = clave(); bitacora(); registro()
    corte = ''.join(f'{g} {v["corte"]};\n' for g, v in sorted(e.items()) if v.get('corte') in ('baja', 'pausa'))
    sitios = ''.join(f'{host(s)} {s["slug"]};\n' for s in CFG['sitios'])
    platas = ' '.join(host(s) for s in CFG['sitios'] if s['grupo'] == 'plataforma')
    n = B / 'nginx'
    return any([
        pedidos(),
        escribir(n / 'corte.map', corte),
        escribir(n / 'sitios.map', sitios),
        escribir(n / 'clave.map', f'"{k}" 1;\n', 0o600),
        escribir(n / 'entrar.conf', f'location = /entrar/{k} {{ access_log off; add_header Set-Cookie "guardia={k}; Path=/; Max-Age=15552000; HttpOnly; Secure; SameSite=Lax"; add_header Cache-Control no-store; add_header Referrer-Policy no-referrer; return 302 /; }}\n', 0o600),
        escribir(n / 'nombres.conf', f'server_name {platas};\n'),
        escribir(n / 'tablero.conf', f'server_name {TABLERO} {PROV};\n'),
    ])


def recargar_nginx():
    """A reload answers "done" even when nginx refuses it and stays with the old rules. Then a restart, about one second, applies them."""
    sh('docker', 'exec', GUARD, 'nginx', '-t'); desde = str(int(time.time()))
    sh('docker', 'exec', GUARD, 'nginx', '-s', 'reload'); time.sleep(1.5)
    if b'[emerg]' in sh('docker', 'logs', '--since', desde, GUARD).stderr:
        print('nginx refused the reload: restarting it', file=sys.stderr); sh('docker', 'restart', GUARD)


def dns_listo():
    """The wildcard record exists once two of its names reach this machine."""
    try: return all(socket.gethostbyname(f'{x}.{CENTRO}') == IP for x in ('tablero', CFG['sitios'][0]['slug'] if CFG['sitios'][0]['grupo'] == 'centro' else 'prueba'))
    except OSError: return False


def caddy():
    """Publishes our hosts in the shared proxy. A file that does not validate is put back as it was."""
    con_dns = dns_listo()
    texto = (B / 'caddy.plantilla').read_text('utf-8')
    nombres = [PROV] + ([TABLERO] + [host(s) for s in CFG['sitios'] if s['grupo'] == 'centro'] if con_dns else [])
    texto += f'\n{", ".join(nombres)} {{\n\timport webs_centro\n}}\n'
    antes = CADDY_FILE.read_text('utf-8') if CADDY_FILE.exists() else None
    if antes == texto: return con_dns
    CADDY_FILE.write_text(texto, 'utf-8')
    conf = ('--config', '/etc/caddy/Caddyfile', '--adapter', 'caddyfile')
    try:
        sh('docker', 'exec', CADDY, 'caddy', 'validate', *conf); sh('docker', 'exec', CADDY, 'caddy', 'reload', *conf)
    except subprocess.CalledProcessError as err:
        CADDY_FILE.write_text(antes, 'utf-8') if antes is not None else CADDY_FILE.unlink()
        sys.exit(f'Caddy refused the file, nothing changed: {err.stderr.decode()[-600:]}')
    return con_dns


def base():
    d = sqlite3.connect(B / 'datos/trafico.sqlite')
    d.executescript('''CREATE TABLE IF NOT EXISTS dia (fecha TEXT, sitio TEXT, visitas INT DEFAULT 0, personas INT DEFAULT 0, peticiones INT DEFAULT 0,
      bytes INT DEFAULT 0, frenadas INT DEFAULT 0, errores INT DEFAULT 0, PRIMARY KEY (fecha, sitio));
      CREATE TABLE IF NOT EXISTS visto (fecha TEXT, sitio TEXT, h TEXT, PRIMARY KEY (fecha, sitio, h));
      CREATE TABLE IF NOT EXISTS nota (k TEXT PRIMARY KEY, v TEXT);''')
    return d


def nota(d, k, v=None):
    if v is None:
        r = d.execute('SELECT v FROM nota WHERE k=?', (k,)).fetchone(); return r and r[0]
    d.execute('INSERT OR REPLACE INTO nota VALUES (?,?)', (k, str(v)))


def contar(d):
    """Reads what the log gained since the last run. People are counted with a hash whose salt changes every day and is then lost."""
    log = B / 'logs/acceso.log'
    if not log.exists(): return
    pos = int(nota(d, 'pos') or 0); ino = str(log.stat().st_ino)
    if nota(d, 'ino') != ino or log.stat().st_size < pos: pos = 0
    hoy = dt.datetime.now(LOJA).date().isoformat()
    if nota(d, 'sal_dia') != hoy: nota(d, 'sal_dia', hoy); nota(d, 'sal', secrets.token_hex(16)); d.execute('DELETE FROM visto WHERE fecha<?', (hoy,))
    sal = nota(d, 'sal'); suma = {}; vistos = set()
    with log.open('rb') as f:
        f.seek(pos)
        while (linea := f.readline()).endswith(b'\n'):
            pos = f.tell()
            try: r = json.loads(linea)
            except ValueError: continue
            s = r['s']
            if s not in SITIOS or 'guardia' in r['ua']: continue
            fecha = dt.datetime.fromtimestamp(float(r['t']), LOJA).date().isoformat()
            x = suma.setdefault((fecha, s), [0] * 6); st = int(r['st'])
            x[2] += 1; x[3] += int(r['b']); x[4] += st == 429; x[5] += st >= 500 and st != 503
            if r['m'] == 'GET' and st in (200, 304) and r['ct'].startswith('text/html') | (st == 304 and r['u'].endswith('/')) and not BOT.search(r['ua'] or 'bot'):
                x[0] += 1
                if fecha == hoy: vistos.add((fecha, s, hashlib.sha256(f"{sal}{r['ip']}{r['ua']}".encode()).hexdigest()[:20]))
    for (fecha, s), x in suma.items():
        d.execute('INSERT OR IGNORE INTO dia (fecha, sitio) VALUES (?,?)', (fecha, s))
        d.execute('UPDATE dia SET visitas=visitas+?, peticiones=peticiones+?, bytes=bytes+?, frenadas=frenadas+?, errores=errores+? WHERE fecha=? AND sitio=?', (x[0], x[2], x[3], x[4], x[5], fecha, s))
    for v in vistos:
        if d.execute('INSERT OR IGNORE INTO visto VALUES (?,?,?)', v).rowcount: d.execute('UPDATE dia SET personas=personas+1 WHERE fecha=? AND sitio=?', v[:2])
    nota(d, 'pos', pos); nota(d, 'ino', ino); d.commit()


def rotar(d):
    """A new log every day or every 50 MB; the visitors' addresses are gone after 7 days."""
    log = B / 'logs/acceso.log'; hoy = dt.datetime.now(LOJA).date().isoformat()
    if log.exists() and (nota(d, 'log_dia') not in (None, hoy) or log.stat().st_size > 50 << 20):
        log.rename(B / f'logs/acceso-{int(time.time())}.log'); registro(); sh('docker', 'exec', GUARD, 'nginx', '-s', 'reopen')
        nota(d, 'pos', 0)
    nota(d, 'log_dia', hoy); d.commit()
    for f in (B / 'logs').glob('acceso-*.log'):
        if time.time() - f.stat().st_mtime > 7 * 86400: f.unlink()


def cuotas(d):
    """A site over its daily transfer rests until midnight (Loja). A site taken down by hand is never touched here."""
    hoy = dt.datetime.now(LOJA).date().isoformat(); e = estado(); antes = json.dumps(e, sort_keys=True)
    uso = dict(d.execute('SELECT sitio, bytes FROM dia WHERE fecha=?', (hoy,))); total = sum(uso.values())
    for s, v in list(e.items()):
        if v.get('corte') == 'pausa' and v.get('dia') != hoy: del e[s]
    for s, b in uso.items():
        tope = SITIOS[s].get('gb_dia', CFG['gb_dia'])
        if s not in e and (b > tope * GB or (total > CFG['gb_dia_total'] * GB and b > GB)):
            e[s] = {'corte': 'pausa', 'dia': hoy, 'desde': dt.datetime.now(LOJA).isoformat(timespec='minutes'), 'motivo': f'Pasó de {b / GB:.1f} GB en el día'}
    if json.dumps(e, sort_keys=True) != antes: guardar_estado(e)


def sondeo(d):
    """Every 5 minutes each site is opened through the real proxy."""
    if time.time() - float(nota(d, 'sondeo') or 0) < 290: return leer(B / 'datos/sondeo.json', {})
    r = {}; con_dns = CADDY_FILE.exists() and TABLERO in CADDY_FILE.read_text('utf-8')
    for s in CFG['sitios']:
        h, ruta = (host(s), '/') if s['grupo'] == 'plataforma' or con_dns else (PROV, f"/{s['slug']}/")
        c = sh('curl', '-s', '-o', '/dev/null', '-m', '8', '-A', 'guardia', '-w', '%{http_code} %{time_total}', '--resolve', f'{h}:443:127.0.0.1', f'https://{h}{ruta}', check=False).stdout.decode().split()
        r[s['slug']] = {'codigo': int(c[0]), 'seg': float(c[1])} if len(c) == 2 else {'codigo': 0, 'seg': 0}
    (B / 'datos/sondeo.json').write_text(json.dumps(r)); nota(d, 'sondeo', time.time()); d.commit()
    return r


def respaldo():
    """A consistent copy of every SQLite file of the order app, checked before it counts. 14 days are kept."""
    dest = B / 'respaldos'; dest.mkdir(exist_ok=True); dest.chmod(0o700); sello = dt.datetime.now(LOJA).strftime('%Y%m%d-%H%M'); hechos = []
    js = "const fs=require('fs');console.log(fs.readdirSync('/data').filter(f=>f.endsWith('.sqlite')).join('\\n'))"
    for f in sh('docker', 'exec', APP, 'node', '-e', js).stdout.decode().split():
        copia = f'/tmp/respaldo-{f}'
        js = f"const{{DatabaseSync:D}}=require('node:sqlite');const fs=require('fs');fs.rmSync('{copia}',{{force:true}});const d=new D('/data/{f}',{{readOnly:true}});d.exec(\"VACUUM INTO '{copia}'\")"
        sh('docker', 'exec', APP, 'node', '-e', js); datos = sh('docker', 'exec', APP, 'cat', copia).stdout; sh('docker', 'exec', APP, 'rm', '-f', copia)
        tmp = dest / 'prueba.sqlite'; tmp.write_bytes(datos); c = sqlite3.connect(tmp)
        ok = c.execute('PRAGMA integrity_check').fetchone()[0] == 'ok'; c.close(); tmp.unlink()
        if not ok: sys.exit(f'Backup of {f} is damaged')
        p = dest / f'{f[:-7]}-{sello}.sqlite.gz'; p.write_bytes(gzip.compress(datos)); p.chmod(0o600); hechos.append(p.name)
    try:
        with os.fdopen(os.open(B / 'bitacora/bitacora.json', os.O_RDONLY | os.O_NOFOLLOW), 'rb') as f: notas = f.read(1 << 20)
        p = dest / f'bitacora-{sello}.json.gz'; p.write_bytes(gzip.compress(notas)); p.chmod(0o600); hechos.append(p.name)
    except OSError as err: print('notes not copied:', err, file=sys.stderr)
    for p in dest.glob('*.gz'):
        if time.time() - p.stat().st_mtime > 14 * 86400: p.unlink()
    return hechos


def informe(d, sonda):
    hoy = dt.datetime.now(LOJA).date(); dias = [(hoy - dt.timedelta(days=i)).isoformat() for i in range(13, -1, -1)]; e = estado()
    filas = {}
    for fecha, s, *v in d.execute('SELECT fecha, sitio, visitas, personas, peticiones, bytes, frenadas, errores FROM dia WHERE fecha>=?', (dias[0],)): filas.setdefault(s, {})[fecha] = v
    cero = [0] * 6; lista = []
    for s in CFG['sitios']:
        f = filas.get(s['slug'], {}); q = sonda.get(s['slug'], {}); c = e.get(s['slug'], {})
        lista.append({'slug': s['slug'], 'nombre': s['nombre'], 'grupo': s['grupo'], 'host': host(s), 'publicada': s['publicada'], 'corte': c.get('corte'), 'motivo': c.get('motivo'),
                      'codigo': q.get('codigo'), 'seg': q.get('seg'), 'hoy': f.get(dias[-1], cero), 'siete': [sum(x) for x in zip(*(f.get(g, cero) for g in dias[-7:]))], 'visitas': [f.get(g, cero)[0] for g in dias]})
    mem = {l.split(':')[0]: int(l.split()[1]) for l in Path('/proc/meminfo').read_text().splitlines()}
    disco = shutil.disk_usage('/'); carga = os.getloadavg()[1] / os.cpu_count()
    sv = {'carga': round(carga * 100), 'memoria': round(100 - mem['MemAvailable'] * 100 / mem['MemTotal']), 'disco': round(disco.used * 100 / disco.total)}
    total = sum(x['hoy'][3] for x in lista) / GB
    avisos = [f"{x['nombre']}: {'en pausa' if x['corte'] == 'pausa' else 'dada de baja'}. {x['motivo'] or ''}".strip() for x in lista if x['corte']]
    avisos += [f"{x['nombre']} no responde bien (código {x['codigo']})." for x in lista if not x['corte'] and x['codigo'] not in (200, None)]
    avisos += [f'El servidor va alto de {k}: {v} %.' for k, v in sv.items() if v >= 85]
    if 'webs-app:4321' in Path('/opt/sites.d/webs.caddy').read_text('utf-8'): avisos.append('Las primeras 16 webs no pasan por el guardia: están sin límites ni conteo.')
    copias = sorted((B / 'respaldos').glob('*.sqlite.gz'), key=lambda p: p.stat().st_mtime)
    if not copias or time.time() - copias[-1].stat().st_mtime > 2 * 86400: avisos.append('No hay una copia de seguridad reciente de los pedidos.')
    out = {'hecho': int(time.time()), 'dias': dias, 'sitios': lista, 'servidor': sv, 'gb_hoy': round(total, 3), 'tope': CFG['gb_dia_total'], 'tope_sitio': CFG['gb_dia'], 'avisos': avisos,
           'copia': int(copias[-1].stat().st_mtime) if copias else None, 'dns': TABLERO in (CADDY_FILE.read_text('utf-8') if CADDY_FILE.exists() else '')}
    p = B / 'publico/estado.json'; p.parent.mkdir(exist_ok=True); tmp = p.with_suffix('.tmp'); tmp.write_text(json.dumps(out, ensure_ascii=False), 'utf-8'); tmp.chmod(0o644); tmp.replace(p)


def tick():
    d = base(); contar(d); rotar(d); cuotas(d)
    if nginx_archivos(): recargar_nginx()
    if CADDY_FILE.exists() and TABLERO not in CADDY_FILE.read_text('utf-8') and dns_listo(): caddy()
    hoy = dt.datetime.now(LOJA)
    if hoy.hour >= 3 and nota(d, 'respaldo') != hoy.date().isoformat():
        nota(d, 'respaldo', hoy.date().isoformat()); d.commit()
        try: respaldo()
        except (subprocess.CalledProcessError, SystemExit) as err: print('backup failed:', err, file=sys.stderr)
    informe(d, sondeo(d))


def main():
    orden, *resto = sys.argv[1:] or ['']
    for x in ('datos', 'logs', 'publico', 'nginx'): (B / x).mkdir(exist_ok=True)
    if orden == 'archivos': nginx_archivos()
    elif orden == 'aplicar': nginx_archivos(); recargar_nginx(); print('DNS listo' if caddy() else 'DNS pendiente: solo la dirección provisional')
    elif orden == 'tick': tick()
    elif orden in ('baja', 'alta'):
        s = resto[0] if resto else ''
        if s not in SITIOS: sys.exit(f'No existe: {s}')
        e = estado(); e.pop(s, None)
        if orden == 'baja': e[s] = {'corte': 'baja', 'desde': dt.datetime.now(LOJA).isoformat(timespec='minutes'), 'motivo': ' '.join(resto[1:])}
        guardar_estado(e)
        if nginx_archivos(): recargar_nginx()
        print(f'{s}: {orden}')
    elif orden == 'respaldo': print('\n'.join(respaldo()))
    elif orden == 'enlace': print(f'https://{TABLERO if TABLERO in CADDY_FILE.read_text("utf-8") else PROV}/entrar/{clave()}')
    else: sys.exit(__doc__)


main()
