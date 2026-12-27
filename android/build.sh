#!/bin/bash
# 안드로이드 앱 빌드. 필요한 것: aapt, dalvik-exchange, zipalign, apksigner(모두 apt), JDK, android.jar(API 34)
# ANDROID_JAR=... KEYSTORE=... KEYPASS=... android/build.sh  서명 키는 저장소에 넣지 않는다
set -euo pipefail; cd "$(dirname "$0")"; O=$(mktemp -d); trap 'rm -rf "$O"' EXIT; mkdir "$O/gen" "$O/cls"
aapt package -f -m -J "$O/gen" -M AndroidManifest.xml -S res -I "$ANDROID_JAR" -F "$O/a.apk"
mkdir -p "$O/r"; f=$(find "$O/gen" -name R.java); sed 's/^package .*/package trip;/' "$f" > "$O/r/R.java"
javac -nowarn -Xlint:-options --release 8 -encoding utf-8 -classpath "$ANDROID_JAR" -d "$O/cls" "$O/r/R.java" src/trip/*.java
dalvik-exchange --dex --min-sdk-version=28 --output="$O/classes.dex" "$O/cls"
(cd "$O" && aapt add a.apk classes.dex >/dev/null); zipalign -f 4 "$O/a.apk" "$O/b.apk"
apksigner sign --ks "$KEYSTORE" --ks-pass env:KEYPASS --out ../shikoku-trip.apk "$O/b.apk"; rm -f ../shikoku-trip.apk.idsig; apksigner verify --print-certs ../shikoku-trip.apk; ls -l ../shikoku-trip.apk
