#!/bin/sh
# Ablauf der NFC-Steuerung mit nachgebildetem Android
cd "$(dirname "$0")/.."; P=${1:-app/src/main/java/io/github/bahnrat/nfcqrbarcode}; rm -rf build/nfcsim; mkdir -p build/nfcsim
javac -encoding UTF-8 -d build/nfcsim $(find test/nfcsim -name '*.java') $P/TagIo.java $P/KaCard.java $P/Classic.java $P/Nfc.java && java -Dstdout.encoding=UTF-8 -cp build/nfcsim io.github.bahnrat.nfcqrbarcode.NfcSim
