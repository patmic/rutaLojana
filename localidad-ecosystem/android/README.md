# App de Android

Abre Ruta Lojana a pantalla completa, con su ícono y su portada. Por dentro usa el Chrome del teléfono, así que muestra
siempre lo que está publicado: solo hay que volver a construirla si cambian el ícono, el nombre o la dirección.

Funciona desde Android 7.

## Construir una de prueba

Hace falta Android Studio. En PowerShell, dentro de esta carpeta:

```powershell
$env:JAVA_HOME = "C:\Program Files\Android\Android Studio\jbr"
.\gradlew assembleDebug -PrutaHost=ruta.ejemplo.com
```

Queda en `app/build/outputs/apk/debug/`. La dirección es la del servidor, sin `https://`.

## Construir la de la tienda

Se firma con una llave propia. **Quien pierda esa llave no puede actualizar la app**, así que se guarda fuera del
repositorio y con copia. `RUTA_LLAVE` es la ruta del archivo y `RUTA_LLAVE_CLAVE`, su clave; el alias es `ruta`.

```powershell
.\gradlew bundleRelease -PrutaHost=ruta.ejemplo.com
```

## Quitar la barra del navegador

Android la muestra hasta comprobar que la app y la página son del mismo dueño. Se logra publicando en
`/.well-known/assetlinks.json` la huella de la llave (`keytool -list -v -keystore <archivo>`):

```json
[
  {
    "relation": ["delegate_permission/common.handle_all_urls"],
    "target": {
      "namespace": "android_app",
      "package_name": "ec.rutalojana.app",
      "sha256_cert_fingerprints": ["<huella SHA-256>"]
    }
  }
]
```

El archivo va en `apps/portal/public/.well-known/`. Si Google Play firma la app, la huella es la que muestra Play Console.
