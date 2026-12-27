#!/bin/bash
# Capelli: modelli CAD, file del sito e (con una cartella come argomento) immagini di prova
cd "$(dirname "$0")"; B="/c/Program Files/Blender Foundation/Blender 5.3/blender.exe"
cad run src/hair.py 2>&1 | grep -iE "error|line|Traceback"
"$B" -b --factory-startup -P blender_hair.py 2>&1 | grep -E "BUILT|Error|line"
[ -z "$1" ] && exit
h(){ FOCUS=$1,$2 UP=0.12 W=1500 GAP=0.42 "$B" -b --factory-startup -P blender_demo.py -- "$SP/$3" "${@:4}" 2>&1 | grep -iE "error|line"; }
SP="$1"; C="#e2ddd2,#2f4166"
h 1.58 1.95 h1.png male,short,crew_regular,pants_regular,-,25,$C male,medium,crew_regular,pants_regular,-,25,$C male,curly,crew_regular,pants_regular,-,25,$C male,buzz,crew_regular,pants_regular,-,25,$C male,short,hoodie_regular,pants_regular,-,150,$C &
h 1.45 1.95 h2.png female,long,crew_slim,pants_regular,-,0,$C female,long,crew_slim,pants_regular,-,130,$C female,medium,crew_slim,pants_regular,-,30,$C female,bun,crew_slim,pants_regular,-,60,$C female,curly,crew_regular,pants_regular,-,0,$C & wait
