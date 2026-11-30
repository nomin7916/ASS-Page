#!/bin/bash
# build_draft.sh <style> : video frames + music with cues -> out/draft_<style>.mp4 (720x1280)
set -e
S=$1
cd "$(dirname "$0")/.."
TL=$(node tools/render.js $S 30 --tl)
CUES=$(python3 -c "
import json,sys
tl=json.loads(sys.argv[1]); S=sys.argv[2]
c=[[0.12,'pop',0.5]]
for sc in tl['scenes'][1:]:
    c.append([max(0,sc['start']-0.18),'whoosh',0.35 if S!='C' else 0.2])
st={x['id']:x['start'] for x in tl['scenes']}
c+= [[st['bei']+0.4,'boom' if S=='B' else 'ding',0.5],[st['coin']+0.3,'coin',0.55],[st['gold']+0.45,'ding',0.4],[st['dollar']+0.25,'coin',0.5],[st['end']+0.1,'pop',0.45]]
if S=='B':
    c += [[st['shell']+0.6,'pop',0.4],[st['coin']+0.6,'pop',0.35],[st['gold']+0.6,'pop',0.35]]
print(json.dumps(c))
" "$TL" $S)
TOTAL=$(python3 -c "import json,sys;print(json.loads(sys.argv[1])['total'])" "$TL")
python3 tools/synth.py $S $TOTAL out/music_$S.wav "$CUES"
node tools/render.js $S 30 out/video_$S.mp4
ffmpeg -y -loglevel error -i out/video_$S.mp4 -i out/music_$S.wav -map 0:v -map 1:a \
  -vf "scale=720:1280:flags=lanczos" -c:v libx264 -crf 21 -preset slow -pix_fmt yuv420p \
  -af "loudnorm=I=-22.3:TP=-2:LRA=11" -ar 44100 -c:a aac -b:a 160k -shortest -movflags +faststart out/draft_$S.mp4
ls -la out/draft_$S.mp4
