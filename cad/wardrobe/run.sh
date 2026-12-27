#!/bin/bash
# Ricostruisce tutto: modelli CAD, file del sito
cd "$(dirname "$0")" && cad run src/wardrobe.py "$@" 2>&1 | grep -iE "error|line|Traceback"
"/c/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b --factory-startup -P blender_export.py 2>&1 | grep -E "BUILT|SHOE|Error|error|line"
