#!/bin/bash
# Packs LuizMelo's sprites (CC0) into one sheet each: a row per animation, frames cut to what is
# drawn. Needs ImageMagick and the packs from luizmelo.itch.io unpacked in data/assets, each in a
# folder named as its page.
#   scripts/pack-sprites.sh
set -euo pipefail
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

# The folder of a pack that ends in this.
packed() { find "data/assets/$1" -type d -path "*$2" | sort | head -1; }

# pack <name> <frame> <window: WxH+X+Y> <strip>...: idle, walk, attack, hurt, die.
pack() {
  local name=$1 frame=$2 window=$3 columns=0 rows=() counts=() strip n row=0
  shift 3
  local width=${window%%x*} height=${window#*x}
  height=${height%%+*}
  for strip in "$@"; do
    n=$(($(magick identify -format %w "$strip") / ${frame%x*}))
    counts+=("$n")
    columns=$((n > columns ? n : columns))
  done
  for strip in "$@"; do
    magick "$strip" -crop "$frame" +repage -crop "$window" +repage +append \
      -background none -extent "$((columns * width))x$height" "$tmp/$name-$row.png"
    rows+=("$tmp/$name-$row.png")
    row=$((row + 1))
  done
  magick "${rows[@]}" -append -define webp:lossless=true -define webp:method=6 "app/assets/$name.webp"
  echo "$name $width x $height, $columns columns, frames ${counts[*]}"
}

s=$(packed hero-knight /Sprites)
pack knight 180x180 100x76+56+40 "$s"/{Idle,Run,Attack1,"Take Hit",Death}.png
s=$(packed martial-hero /Sprites)
pack samurai 200x200 123x69+66+53 "$s"/{Idle,Run,Attack1,"Take Hit",Death}.png
s=$(packed huntress-2 /Character)
pack ranger 100x100 66x45+33+22 "$s"/{Idle,Run,Attack,"Get Hit",Death}.png
magick "$(packed huntress-2 /Arrow)/Static.png" -trim +repage -define webp:lossless=true app/assets/arrow.webp
s=$(packed evil-wizard /Sprites)
pack mage 150x150 94x69+46+33 "$s"/{Idle,Move,Attack,"Take Hit",Death}.png
s=$(packed medieval-king-pack-2 /Sprites)
pack king 160x111 110x68+41+37 "$s"/{Idle,Run,Attack1,"Take Hit",Death}.png
s=$(packed martial-hero-3 /Sprite)
pack berserker 126x126 125x80+0+2 "$s"/{Idle,Run,Attack1,"Take Hit",Death}.png

s=$(dirname "$(packed monsters-creatures-fantasy/1948590 /Goblin)")
pack goblin 150x150 120x62+30+42 "$s/Goblin"/{Idle,Run,Attack,"Take Hit",Death}.png
pack mushroom 150x150 120x62+30+42 "$s/Mushroom"/{Idle,Run,Attack,"Take Hit",Death}.png
pack skeleton 150x150 120x62+30+42 "$s/Skeleton"/{Idle,Walk,Attack,"Take Hit",Death}.png
pack eye 150x150 120x62+30+42 "$s/Flying eye"/{Flight,Flight,Attack,"Take Hit",Death}.png
s=$(dirname "$(packed monsters-creatures-fantasy-2 /Rat)")
pack slime 156x156 111x35+44+52 "$s/Slime"/{idle,walk,attack,hurt,death}.png
pack rat 70x70 59x22+3+23 "$s/Rat"/{idle,run,attack_bite,hurt,rat-death}.png
pack bat 87x87 72x55+14+16 "$s/Bat"/{fly,fly,attack,hurt,death}.png
pack mimic 146x146 69x44+47+39 "$s/Mimic"/{idle_transformed,walk,attack_1,hurt,death}.png
s=$(packed fire-worm /Worm)
pack worm 90x90 77x54+13+4 "$s"/{Idle,Walk,Attack,"Get Hit",Death}.png

s=$(packed martial-hero-2 /Sprites)
pack mask 200x200 112x66+71+63 "$s"/{Idle,Run,Attack1,"Take hit",Death}.png
s=$(packed evil-wizard-3 /Sprites)
pack necromancer 140x140 88x66+49+31 "$s"/{Idle,Walk,Attack,"Get hit",Death}.png
s=$(packed evil-wizard-2 /Sprites)
pack shadow 250x250 162x141+74+26 "$s"/{Idle,Run,Attack1,"Take hit",Death}.png
