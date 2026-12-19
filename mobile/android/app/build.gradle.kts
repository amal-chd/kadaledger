import java.util.Properties

plugins {
    id("com.android.application")
    // The Flutter Gradle Plugin must be applied after the Android and Kotlin Gradle plugins.
    id("dev.flutter.flutter-gradle-plugin")
}

val releaseProperties = Properties().apply {
    val config = rootProject.file("key.properties")
    if (config.isFile) config.inputStream().use { load(it) }
}
val uploadSigning = mapOf(
    "storeFile" to (System.getenv("KADA_UPLOAD_KEYSTORE") ?: releaseProperties.getProperty("storeFile")),
    "storePassword" to (System.getenv("KADA_UPLOAD_STORE_PASSWORD") ?: releaseProperties.getProperty("storePassword")),
    "keyAlias" to (System.getenv("KADA_UPLOAD_KEY_ALIAS") ?: releaseProperties.getProperty("keyAlias")),
    "keyPassword" to (System.getenv("KADA_UPLOAD_KEY_PASSWORD") ?: releaseProperties.getProperty("keyPassword")),
)
val hasUploadSigning = uploadSigning.values.all { !it.isNullOrBlank() }

android {
    namespace = "in.thekada.kada_ledger"
    compileSdk = maxOf(37, flutter.compileSdkVersion)
    ndkVersion = flutter.ndkVersion

    compileOptions {
        // flutter_local_notifications schedules with java.time on older Android.
        isCoreLibraryDesugaringEnabled = true
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    defaultConfig {
        applicationId = "com.thekadaledger.app"
        // You can update the following values to match your application needs.
        // For more information, see: https://flutter.dev/to/review-gradle-config.
        minSdk = maxOf(24, flutter.minSdkVersion)
        targetSdk = 36
        versionCode = flutter.versionCode
        versionName = flutter.versionName
    }

    signingConfigs {
        if (hasUploadSigning) {
            create("upload") {
                storeFile = rootProject.file(uploadSigning.getValue("storeFile")!!)
                storePassword = uploadSigning.getValue("storePassword")
                keyAlias = uploadSigning.getValue("keyAlias")
                keyPassword = uploadSigning.getValue("keyPassword")
            }
        }
    }

    buildTypes {
        release {
            signingConfig = signingConfigs.findByName("upload")
        }
    }
}

kotlin {
    compilerOptions {
        jvmTarget = org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17
    }
}

flutter {
    source = "../.."
}

dependencies {
    coreLibraryDesugaring("com.android.tools:desugar_jdk_libs:2.1.4")
}
