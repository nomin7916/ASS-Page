#!/bin/bash
# 글꼴 받기(Google Fonts, OFL) — 저장소에 넣지 않는다(합계 60MB). 이모지는 시스템 Noto Color Emoji를 쓴다.
cd "$(dirname "$0")" && mkdir -p fonts
for fam in "Black+Han+Sans" "Jua" "Do+Hyeon" "Noto+Serif+KR:wght@900" "Noto+Sans+KR:wght@900" "Gowun+Batang:wght@700" "Gaegu:wght@700"; do
  n=$(echo $fam | sed 's/[+:@]/_/g'); [ -f "fonts/$n.ttf" ] && continue
  url=$(curl -s -A "curl/8" "https://fonts.googleapis.com/css2?family=$fam" | grep -o "https://fonts.gstatic.com/[^)]*" | head -1)
  curl -s -o "fonts/$n.ttf" "$url" && echo "fonts/$n.ttf"
done
