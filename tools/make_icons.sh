#!/bin/sh
# 앱 아이콘 PNG 만들기 (필요: rsvg-convert, python3 + Pillow). 저장소 맨 위에서 실행: sh tools/make_icons.sh && node build.mjs
#  - src/icon.svg       모서리가 둥근 기본 아이콘 → icon-192.png, icon-512.png (PC·안드로이드 설치용)
#  - src/icon-full.svg      바탕을 끝까지 채운 아이콘 → apple-touch-icon.png (아이폰 홈 화면, 180px)
#  - src/icon-maskable.svg  그림을 가운데 80% 원 안으로 줄인 아이콘 → icon-maskable-512.png (안드로이드가 원형 등으로 잘라 쓰는 용도)
# 아이폰은 SVG 아이콘을 쓰지 못하고, 투명한 부분은 검게 칠하므로 apple-touch-icon.png는 투명 없는 PNG로 만든다.
set -e
rsvg-convert -w 192 -h 192 src/icon.svg -o src/icon-192.png
rsvg-convert -w 512 -h 512 src/icon.svg -o src/icon-512.png
rsvg-convert -w 512 -h 512 src/icon-maskable.svg -o src/icon-maskable-512.png
rsvg-convert -w 180 -h 180 src/icon-full.svg -o src/apple-touch-icon.png
python3 - <<'PY'
from PIL import Image
for f in ('src/apple-touch-icon.png', 'src/icon-maskable-512.png'):
    Image.open(f).convert('RGB').save(f, optimize=True)
for f in ('src/icon-192.png', 'src/icon-512.png'):
    Image.open(f).save(f, optimize=True)
PY
ls -l src/*.png
