#!/bin/sh
# Zint (gepatcht) nach WebAssembly
set -e
cd "$(dirname "$0")"
SRC=$(ls zint/*.c | grep -v dllversion)
emcc -O2 -DZINT_NO_PNG -DNDEBUG -Izint wrap.c $SRC -o ../app/src/main/assets/zint.js \
 -sMODULARIZE=1 -sEXPORT_NAME=ZintModule -sALLOW_MEMORY_GROWTH=1 -sTOTAL_STACK=8MB -sINITIAL_MEMORY=32MB -sENVIRONMENT=web,node \
 -sEXPORTED_FUNCTIONS=_malloc,_free -sEXPORTED_RUNTIME_METHODS=UTF8ToString,HEAPU8 -sFILESYSTEM=0
