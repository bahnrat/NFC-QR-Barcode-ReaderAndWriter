#!/bin/sh
# Baut die APK ohne Gradle. Ubuntu-Pakete: libandroid-23-java aapt apksigner zipalign dalvik-exchange, dazu ein JDK
set -e
cd "$(dirname "$0")"; J=/usr/share/java/com.android.android-23.jar; O=build/apk; rm -rf $O; mkdir -p $O/cls $O/gen; M=app/src/main
# Kennung und Version stehen nur in app/build.gradle
val() { sed -n "s/^ *$1 = '\{0,1\}\([^']*\)'\{0,1\}\$/\1/p" app/build.gradle | head -1; }
ID=$(val applicationId)
sed -e "s|<manifest |<manifest package=\"$ID\" android:versionCode=\"$(val versionCode)\" android:versionName=\"$(val versionName)\" |" \
 -e "s|<uses-permission android:name=\"android.permission.NFC\"/>|<uses-sdk android:minSdkVersion=\"$(val minSdk)\" android:targetSdkVersion=\"$(val targetSdk)\"/>&|" \
 -e "s|\${appLabel}|NFC QR Barcode|" -e "s|\${applicationId}|$ID|" -e "s|android:name=\"\.|android:name=\"$(val namespace).|" $M/AndroidManifest.xml > $O/AndroidManifest.xml
aapt package -f -M $O/AndroidManifest.xml -S $M/res -A $M/assets -I $J -J $O/gen -0 arsc -0 wasm -F $O/u.apk
javac -encoding UTF-8 -Xlint:-options --release 8 -cp $J -d $O/cls $M/java/io/github/bahnrat/nfcqrbarcode/*.java
dalvik-exchange --dex --min-sdk-version=26 --output=$O/classes.dex $O/cls
(cd $O && zip -q u.apk classes.dex)
zipalign -f 4 $O/u.apk $O/a.apk
[ -f signatur/nfcqrbarcode.jks ] || { mkdir -p signatur; PW=$(head -c 18 /dev/urandom | base64 | tr '+/' 'ab'); echo "$PW" > signatur/kennwort.txt
 keytool -genkeypair -keystore signatur/nfcqrbarcode.jks -storepass "$PW" -keypass "$PW" -alias nfcqrbarcode -keyalg RSA -keysize 3072 -validity 12000 -dname "CN=NFC QR Barcode"; }
apksigner sign --min-sdk-version 26 --ks signatur/nfcqrbarcode.jks --ks-pass file:signatur/kennwort.txt --out build/NFC-QR-Barcode.apk $O/a.apk
apksigner verify -v --min-sdk-version 26 build/NFC-QR-Barcode.apk | head -5
# Jede im Manifest genannte Klasse muss es geben, sonst stürzt die App beim Start ab
for c in $(aapt dump xmltree build/NFC-QR-Barcode.apk AndroidManifest.xml | awk '/E: (activity|provider|service|receiver)/{f=1} f&&/android:name/{split($0,q,"\"");print q[2];f=0}'); do
 case $c in .*) c=$ID$c;; esac; [ -f "$O/cls/$(echo $c | tr . /).class" ] && echo "Klasse vorhanden: $c" || { echo "FEHLT: $c"; exit 1; }; done
