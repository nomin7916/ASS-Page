#!/bin/bash
# build_full.sh : A안 전체본 → out/nominfi-intro-money-v1.mp4 (1080×1920, −22.3 LUFS, faststart)
set -e
cd "$(dirname "$0")/.."
TL=$(node tools/render.js AF 30 --tl)
CUES=$(python3 -c "
import json,sys
tl=json.loads(sys.argv[1]); st={x['id']:x['start'] for x in tl['scenes']}
c=[[0.12,'pop',0.5]]
for sc in tl['scenes'][1:]:
    c.append([max(0,sc['start']-0.18),'whoosh',0.3])
c+=[[st['barter']+2.1,'boom',0.45],[st['bei']+0.4,'ding',0.5],[st['inflation']+0.7,'whoosh',0.25],[st['coin']+0.3,'coin',0.55],
    [st['paper']+0.3,'pop',0.35],[st['gold']+0.45,'ding',0.4],[st['goldfact']+1.75,'pop',0.35],[st['goldfact']+2.35,'coin',0.4],
    [st['bretton']+0.25,'coin',0.5],[st['nixon']+0.2,'boom',0.4],[st['now']+0.15,'ding',0.35],[st['end']+1.35,'coin',0.5]]
print(json.dumps(c))" "$TL")
TOTAL=$(python3 -c "import json,sys;print(json.loads(sys.argv[1])['total'])" "$TL")
python3 tools/synth.py AF $TOTAL out/music_AF.wav "$CUES"
node tools/render.js AF 30 out/video_AF.mp4
ffmpeg -y -loglevel error -i out/video_AF.mp4 -i out/music_AF.wav -map 0:v -map 1:a \
  -c:v libx264 -crf ${CRF:-26} -preset slow -profile:v high -pix_fmt yuv420p -g 60 \
  -af "loudnorm=I=-22.3:TP=-2:LRA=11" -ar 44100 -c:a aac -b:a 160k -shortest -movflags +faststart out/nominfi-intro-money-v1.mp4
ls -la out/nominfi-intro-money-v1.mp4
