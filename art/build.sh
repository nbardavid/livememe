#!/bin/sh
# ./build.sh pigeon|brigitte|warrox|bigo|crotte: renders every frame and packs them into app/<name>.webp,
# 8 columns of 384 px cells, clips in the order below (KINDS in app/src/pest.ts reads the
# same layout). Two to three minutes on a Mac.
set -e
cd "$(dirname "$0")"
case "$1" in
  pigeon) clips="walk idle fly dead feather"; jobs="walk,idle fly,dead,feather" ;;
  brigitte) clips="walk stop run smoke dead butt condom rolled"; jobs="walk,stop,run smoke,dead,butt,condom,rolled" ;;
  warrox) clips="drive eat flee open dead jar splat lid foil"; jobs="drive,eat,dead flee,open,jar,splat,lid,foil" ;;
  bigo) clips="walk stop smoke dazed drag light lady dead joint shoe belly fall shrug"; jobs="walk,stop,smoke,shrug dazed,drag,light,lady,dead,joint,shoe,belly,fall" ;;
  crotte) clips="walk stop run eat cover hoodrun hood storm dead bagel"; jobs="walk,stop,run,eat,hood cover,hoodrun,storm,dead,bagel" ;;
  *) echo "usage: $0 pigeon|brigitte|warrox|bigo|crotte"; exit 1 ;;
esac
out=$(mktemp -d)
# Two Blenders at once; more run out of GPU memory.
for j in $jobs; do blender -b -P "$1.py" -- "$out" "$j" 384 > "$out/log-$j" 2>&1 & done
wait
set -- "$1" $(for c in $clips; do ls "$out/${c}"_*.png; done)
name=$1; shift
frames=$#
# Homebrew ImageMagick can require a default font even for a montage without labels.
font=/System/Library/Fonts/Supplemental/Arial.ttf
if [ -f "$font" ]; then set -- -font "$font" "$@"; fi
magick montage "$@" -background none -geometry 384x384+0+0 -tile 8x "$out/sheet.png"
magick "$out/sheet.png" -quality 88 -define webp:method=6 "../app/$name.webp"
echo "$name: $frames frames"
rm -r "$out"
