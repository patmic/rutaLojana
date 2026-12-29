plugins {
    id("com.android.application")
}

// La dirección no se escribe aquí: se pasa al construir, con -PrutaHost=ruta.ejemplo.com
val rutaHost = providers.gradleProperty("rutaHost").getOrElse("localhost")

// La llave de firma vive fuera del repositorio. Sin ella solo se puede armar la de prueba.
val llave = providers.environmentVariable("RUTA_LLAVE").orNull

android {
    namespace = "ec.rutalojana.app"
    compileSdk = 36

    defaultConfig {
        applicationId = "ec.rutalojana.app"
        minSdk = 24
        targetSdk = 36
        versionCode = 1
        versionName = "1.0"
        manifestPlaceholders["rutaHost"] = rutaHost
        resValue("string", "ruta_url", "https://$rutaHost/")
        resValue(
            "string",
            "asset_statements",
            """[{\"relation\":[\"delegate_permission/common.handle_all_urls\"],\"target\":{\"namespace\":\"web\",\"site\":\"https://$rutaHost\"}}]""",
        )
    }

    buildFeatures {
        resValues = true
    }

    signingConfigs {
        if (llave != null) {
            create("tienda") {
                storeFile = file(llave)
                storePassword = System.getenv("RUTA_LLAVE_CLAVE")
                keyAlias = "ruta"
                keyPassword = System.getenv("RUTA_LLAVE_CLAVE")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            signingConfig = signingConfigs.findByName("tienda")
        }
    }
}

dependencies {
    implementation("com.google.androidbrowserhelper:androidbrowserhelper:2.8.0")
}
