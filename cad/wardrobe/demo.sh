#!/bin/bash
# Immagini dimostrative in <cartella>: insieme e dettaglio delle scarpe
cd "$(dirname "$0")"; B="/c/Program Files/Blender Foundation/Blender 5.3/blender.exe"
"$B" -b --factory-startup -P blender_demo.py -- "$1/d1.png" male,short,hoodie_regular,pants_regular,shoes_low,0,#9a8f80,#2f4166 male,medium,crew_oversize,pants_wide,shoes_low,35,#b9c2a8,#4b5038 male,short,hoodie_oversize,pants_slim,shoes_boot,180,#33363c,#22252b female,long,hoodie_regular,pants_regular,shoes_low,0,#c9a3a8,#2f4166 female,long,crew_slim,pants_slim,shoes_low,-35,#e2ddd2,#1f2228 2>&1 | grep -iE "error|line" &
FOCUS=0.09,0.75 W=1100 "$B" -b --factory-startup -P blender_demo.py -- "$1/d2.png" male,short,-,pants_regular,shoes_low,40,#9a8f80,#2f4166 2>&1 | grep -iE "error|line" &
wait
