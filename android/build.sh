#!/bin/bash
# Builds AIMissHuyen.apk without Gradle. Needs ANDROID_HOME with platforms;android-34 and build-tools;34.0.0
set -e
cd "$(dirname "$0")"
BT=$ANDROID_HOME/build-tools/34.0.0; JAR=$ANDROID_HOME/platforms/android-34/android.jar
rm -rf build && mkdir -p build/res build/classes build/assets
cp ../web/index.html build/assets/
$BT/aapt2 compile --dir res -o build/res.zip
$BT/aapt2 link -I $JAR --manifest AndroidManifest.xml -A build/assets -o build/base.apk build/res.zip --java build/gen --auto-add-overlay
javac --release 8 -nowarn -cp $JAR -d build/classes build/gen/vn/phong/aimisshuyen/R.java src/vn/phong/aimisshuyen/*.java
$BT/d8 --min-api 24 --lib $JAR --output build $(find build/classes -name '*.class')
cd build && zip -qj base.apk classes.dex && cd ..
$BT/zipalign -f 4 build/base.apk build/aligned.apk
[ -f release.keystore ] || keytool -genkeypair -keystore release.keystore -alias aimisshuyen -keyalg RSA -keysize 2048 -validity 10000 -storepass aimisshuyen -keypass aimisshuyen -dname "CN=AI Miss Huyen" >/dev/null 2>&1
$BT/apksigner sign --ks release.keystore --ks-pass pass:aimisshuyen --out AIMissHuyen.apk build/aligned.apk
$BT/apksigner verify AIMissHuyen.apk && echo "APK OK: $(pwd)/AIMissHuyen.apk"
