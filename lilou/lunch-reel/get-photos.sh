#!/usr/bin/env bash
# Haalt de LILOU-foto's (fotografie: Annemijn Nagtzaam) op uit de Metricool-planner.
# De foto's staan niet in deze openbare repo; ze zijn nodig voor reel-opening.html.
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p foto
B=https://static.metricool.com/planner/202611/8398837-file-
while read name id; do curl -fsS "$B$id.jpeg" -o "foto/$name.jpeg"; done <<'LIST'
gevel-raam 5144799032220333066
lunchzaal 12807686563004485557
gerecht-1 3560397517826023682
gerecht-2 457318808102520951
opmaken 14432232607829442169
zaal-lippen 6069801626217553295
brigade 9105048847933464905
tafel 10636232589096872589
champagne 10980304504809713195
tafel-kaars 9306793659635582273
glazen 7703880589520768314
chef-zw 3908222389258650197
glas-licht 16230122903296631551
LIST
echo "Foto's opgehaald in foto/"
echo "Let op: foto/bites.jpeg komt uit de Instagram-post van 3 oktober (carrousel met bites); die zet je er zelf bij."
