#!/bin/sh
# Baut die APK ohne Gradle. Ubuntu-Pakete: libandroid-23-java aapt apksigner zipalign dalvik-exchange, dazu ein JDK
set -e
cd "$(dirname "$0")"; J=/usr/share/java/com.android.android-23.jar; O=build/apk; rm -rf $O; mkdir -p $O/cls $O/gen
aapt package -f -M AndroidManifest.xml -S res -A assets -I $J -J $O/gen -0 arsc -0 wasm -F $O/u.apk
javac -encoding UTF-8 -Xlint:-options --release 8 -cp $J -d $O/cls src/io/github/bahnrat/nfcqrbarcode/*.java
dalvik-exchange --dex --min-sdk-version=26 --output=$O/classes.dex $O/cls
(cd $O && zip -q u.apk classes.dex)
zipalign -f 4 $O/u.apk $O/a.apk
[ -f signatur/nfcqrbarcode.jks ] || { mkdir -p signatur; PW=$(head -c 18 /dev/urandom | base64 | tr '+/' 'ab'); echo "$PW" > signatur/kennwort.txt
 keytool -genkeypair -keystore signatur/nfcqrbarcode.jks -storepass "$PW" -keypass "$PW" -alias nfcqrbarcode -keyalg RSA -keysize 3072 -validity 12000 -dname "CN=NFC QR Barcode"; }
apksigner sign --min-sdk-version 26 --ks signatur/nfcqrbarcode.jks --ks-pass file:signatur/kennwort.txt --out build/NFC-QR-Barcode.apk $O/a.apk
apksigner verify -v --min-sdk-version 26 build/NFC-QR-Barcode.apk | head -5
