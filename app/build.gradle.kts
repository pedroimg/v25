plugins { id("com.android.application") }
android {
    namespace = "br.com.playerxtream"
    compileSdk = 35
    defaultConfig {
        applicationId = "br.com.playerxtream"
        minSdk = 23
        targetSdk = 34
        versionCode = 36
        versionName = "25"
    }
    val signingFile = providers.environmentVariable("MOLLY_KEYSTORE_PATH").orNull
    if (!signingFile.isNullOrBlank()) {
        val mollySigning = signingConfigs.create("molly") {
            storeFile = file(signingFile)
            storePassword = providers.environmentVariable("MOLLY_STORE_PASSWORD").get()
            keyAlias = providers.environmentVariable("MOLLY_KEY_ALIAS").get()
            keyPassword = providers.environmentVariable("MOLLY_KEY_PASSWORD").get()
        }
        buildTypes.getByName("release").signingConfig = mollySigning
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}
dependencies {
    implementation("androidx.media3:media3-datasource-okhttp:1.5.1")
    implementation("com.squareup.okhttp3:okhttp-dnsoverhttps:4.12.0")
    implementation("androidx.webkit:webkit:1.12.1")
    implementation("androidx.media3:media3-exoplayer:1.5.1")
    implementation("androidx.media3:media3-exoplayer-hls:1.5.1")
    implementation("androidx.media3:media3-exoplayer-dash:1.5.1")
    implementation("androidx.media3:media3-ui:1.5.1")
    implementation("androidx.media3:media3-session:1.5.1")
}
