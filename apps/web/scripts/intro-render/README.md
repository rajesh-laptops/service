# Landing intro pre-render (offline tool)

The landing-page laptop animation is **pre-rendered to video** so it plays smoothly on every
device (hardware video decoding; no WebGL, no three.js download, no lag). This folder is the
source of those videos and is never shipped to visitors.

Regenerate after changing `scene.ts`:

```bash
node scripts/intro-render/render.mjs                                   # bundle the scene
python3 scripts/intro-render/capture.py /tmp/intro-m 360 640 2 78      # phone frames 720x1280
python3 scripts/intro-render/capture.py /tmp/intro-d 1280 720 1.25 78  # desktop frames 1600x900
ffmpeg -y -framerate 30 -i /tmp/intro-m/f%04d.png -c:v libx264 -preset veryfast -crf 24 -pix_fmt yuv420p -movflags +faststart -an public/intro/laptop-mobile.mp4
ffmpeg -y -framerate 30 -i /tmp/intro-d/f%04d.png -c:v libx264 -preset veryfast -crf 24 -pix_fmt yuv420p -movflags +faststart -an public/intro/laptop-desktop.mp4
```
