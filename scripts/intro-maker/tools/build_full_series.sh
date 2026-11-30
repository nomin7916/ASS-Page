#!/bin/bash
# build_full_series.sh <S1|S2|S3> : 3부작 전체본 → out/nominfi-intro-money-p<N>.mp4 (1080×1920 · CRF 26 · −22.3 LUFS · faststart)
set -e
S=$1
N=${S#S}
cd "$(dirname "$0")/.."
TL=$(node tools/render.js $S 30 --tl)
CUES=$(python3 -c "
import json,sys
tl=json.loads(sys.argv[1])
CHAT={'bretton':2,'degaulle':2,'nixon':2,'petro':3,'brics':2,'genesis':1,'pizza':2}
c=[[0.12,'pop',0.5]]
for i,sc in enumerate(tl['scenes']):
    st=sc['start']; k=sc['id']
    if i: c.append([max(0,st-0.18),'whoosh',0.3])
    if k in ('coin','petro','bitcoin','gold','now','war','etf','pound'): c.append([st+0.3,'coin',0.45])
    if k in ('nixon','crisis'): c.append([st+0.6,'boom',0.45])
    if k=='barter': c.append([st+2.1,'boom',0.4])
    if k=='bei': c.append([st+0.4,'ding',0.5])
    if k=='goldfact': c+=[[st+1.75,'pop',0.35],[st+2.35,'coin',0.4]]
    if k=='loop': c+=[[st+0.1+0.25*j,'pop',0.3] for j in range(4)]
    if k in ('next','end'): c.append([st+1.0,'ding',0.45])
    if k=='title': c.append([st+1.0,'pop',0.35])
    for j in range(CHAT.get(k,0)): c.append([st+0.15+0.75*j,'pop',0.4])
print(json.dumps(c))" "$TL")
TOTAL=$(python3 -c "import json,sys;print(json.loads(sys.argv[1])['total'])" "$TL")
python3 tools/synth.py $S $TOTAL out/music_$S.wav "$CUES"
node tools/render.js $S 30 out/video_$S.mp4
ffmpeg -y -loglevel error -i out/video_$S.mp4 -i out/music_$S.wav -map 0:v -map 1:a \
  -c:v libx264 -crf ${CRF:-26} -preset slow -profile:v high -pix_fmt yuv420p -g 60 \
  -af "loudnorm=I=-22.3:TP=-2:LRA=11" -ar 44100 -c:a aac -b:a 160k -shortest -movflags +faststart out/nominfi-intro-money-p$N.mp4
ls -la out/nominfi-intro-money-p$N.mp4
