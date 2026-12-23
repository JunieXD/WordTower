#!/bin/bash
# Packs LuizMelo's sprites (CC0) into one sheet each: a row per animation, frames cut to what is
# drawn. Needs ImageMagick and the packs from luizmelo.itch.io unpacked in data/assets.
#   scripts/pack-sprites.sh
set -euo pipefail
cd "$(dirname "$0")/.."
monsters=$(find data/assets -type d -name Goblin -path '*1948590*' | head -1 | xargs -I{} dirname {})
knight=$(find data/assets -type d -name Sprites -path '*Hero*' | head -1)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

# pack <name> <frame> <window: WxH+X+Y> <columns> <strip>...
pack() {
  local name=$1 frame=$2 window=$3 columns=$4
  shift 4
  local width=${window%%x*} rows=() strip n row=0
  local height=${window#*x}
  height=${height%%+*}
  for strip in "$@"; do
    n=$(($(magick identify -format %w "$strip") / ${frame%x*}))
    magick "$strip" -crop "$frame" +repage -crop "$window" +repage +append \
      -background none -extent "$((columns * width))x$height" "$tmp/$name-$row.png"
    rows+=("$tmp/$name-$row.png")
    echo "$name 第 $row 行 $n 帧"
    row=$((row + 1))
  done
  magick "${rows[@]}" -append -define webp:lossless=true -define webp:method=6 "app/assets/$name.webp"
}

pack knight 180x180 100x76+56+40 11 "$knight"/{Idle,Run,Attack1,"Take Hit",Death}.png
pack goblin 150x150 120x62+30+42 8 "$monsters/Goblin"/{Idle,Run,Attack,"Take Hit",Death}.png
pack mushroom 150x150 120x62+30+42 8 "$monsters/Mushroom"/{Idle,Run,Attack,"Take Hit",Death}.png
pack skeleton 150x150 120x62+30+42 8 "$monsters/Skeleton"/{Idle,Walk,Attack,"Take Hit",Death}.png
pack eye 150x150 120x62+30+42 8 "$monsters/Flying eye"/{Flight,Flight,Attack,"Take Hit",Death}.png
