#!/bin/bash
# Gera o Comelanca.apk sem Gradle (aapt2 + javac + d8/dx + apksigner).
# Funciona no GitHub Actions (SDK do runner em $ANDROID_HOME) e no Ubuntu com os pacotes android-sdk.
#
# Variáveis:
#   VERSION_CODE / VERSION_NAME  versão do app
#   KEYSTORE                     caminho da chave de assinatura (padrão: android/comelanca.keystore)
#   KEYSTORE_PASS                senha da chave (padrão: comelanca)
#   ALLOW_NEW_KEY=1              cria uma chave nova se não existir (o app NÃO instala por cima da versão antiga)
set -euo pipefail
cd "$(dirname "$0")"

SDK=${ANDROID_HOME:-${ANDROID_SDK_ROOT:-/usr/lib/android-sdk}}
BT=$(ls -d "$SDK"/build-tools/* | sort -V | tail -1)
JAR=$(ls -d "$SDK"/platforms/android-*/android.jar | sort -V | tail -1)
VERSION_CODE=${VERSION_CODE:-1}; VERSION_NAME=${VERSION_NAME:-1.0}
KEYSTORE=${KEYSTORE:-comelanca.keystore}; KEYSTORE_PASS=${KEYSTORE_PASS:-comelanca}
echo "SDK: $BT · $JAR · versão $VERSION_NAME ($VERSION_CODE)"

if [ ! -f "$KEYSTORE" ]; then
  if [ "${ALLOW_NEW_KEY:-}" != "1" ]; then
    echo "ERRO: chave de assinatura não encontrada ($KEYSTORE)." >&2
    echo "Sem a chave original, o novo APK não instala por cima do app atual. Use ALLOW_NEW_KEY=1 só se aceitar reinstalar." >&2
    exit 1
  fi
  keytool -genkeypair -keystore "$KEYSTORE" -storepass "$KEYSTORE_PASS" -keypass "$KEYSTORE_PASS" \
    -alias comelanca -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Comelanca, O=Familia, C=BR" >/dev/null 2>&1
fi

rm -rf build && mkdir -p build/{res,gen,obj,dex,apk/assets}
cp -r ../www build/apk/assets/www
"$BT/aapt2" compile --dir res -o build/res/res.zip
"$BT/aapt2" link -I "$JAR" --manifest AndroidManifest.xml --min-sdk-version 23 --target-sdk-version 34 \
  --version-code "$VERSION_CODE" --version-name "$VERSION_NAME" --replace-version -A build/apk/assets \
  --java build/gen -o build/unsigned.apk build/res/res.zip
javac -nowarn -source 8 -target 8 -bootclasspath "$JAR" -cp "$JAR" -d build/obj $(find src build/gen -name '*.java') 2>&1 | grep -v "bootstrap\|warning\|obsolete" || true
if [ -x "$BT/d8" ]; then
  "$BT/d8" --min-api 23 --lib "$JAR" --output build/dex $(find build/obj -name '*.class')
else
  "$BT/dx" --dex --min-sdk-version=23 --output=build/dex/classes.dex build/obj
fi
(cd build/dex && zip -q ../unsigned.apk classes.dex)
"$BT/zipalign" -f -p 4 build/unsigned.apk build/aligned.apk
"$BT/apksigner" sign --ks "$KEYSTORE" --ks-pass "pass:$KEYSTORE_PASS" --key-pass "pass:$KEYSTORE_PASS" --out ../Comelanca.apk build/aligned.apk
"$BT/apksigner" verify --print-certs ../Comelanca.apk | head -2
ls -la ../Comelanca.apk
