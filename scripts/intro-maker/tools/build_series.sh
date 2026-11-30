#!/bin/bash
# build_series.sh <P1|P2|P3> : 3부작 시안 → out/series_<P>.mp4 (720×1280, −22.3 LUFS)
set -e
S=$1
cd "$(dirname "$0")/.."
TL=$(node tools/render.js $S 30 --tl)
CUES=$(python3 -c "
import json,sys
tl=json.loads(sys.argv[1])
CHAT={'bretton':2,'degaulle':2,'nixon':2,'petro':3,'brics':2}
c=[[0.12,'pop',0.5]]
for i,sc in enumerate(tl['scenes']):
    st=sc['start']; k=sc['id']
    if i: c.append([max(0,st-0.18),'whoosh',0.3])
    if k in ('coin','petro','bitcoin','gold','now','war'): c.append([st+0.3,'coin',0.45])
    if k in ('nixon','crisis'): c.append([st+0.6,'boom',0.45])
    if k in ('next','end'): c.append([st+1.0,'ding',0.45])
    if k=='title': c.append([st+1.0,'pop',0.35])
    for j in range(CHAT.get(k,0)): c.append([st+0.15+0.75*j,'pop',0.4])
print(json.dumps(c))" "$TL")
TOTAL=$(python3 -c "import json,sys;print(json.loads(sys.argv[1])['total'])" "$TL")
python3 tools/synth.py $S $TOTAL out/music_$S.wav "$CUES"
node tools/render.js $S 30 out/video_$S.mp4
ffmpeg -y -loglevel error -i out/video_$S.mp4 -i out/music_$S.wav -map 0:v -map 1:a \
  -vf "scale=720:1280:flags=lanczos" -c:v libx264 -crf 23 -preset slow -pix_fmt yuv420p \
  -af "loudnorm=I=-22.3:TP=-2:LRA=11" -ar 44100 -c:a aac -b:a 160k -shortest -movflags +faststart out/series_$S.mp4
ls -la out/series_$S.mp4
