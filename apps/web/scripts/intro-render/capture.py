"""Capture intro frames from the bundled scene.  python3 capture.py <out_dir> <css_w> <css_h> <pixel_ratio> <frames>"""
import asyncio, base64, os, sys
from playwright.async_api import async_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
REVEAL_T = 19.35  # timeline time where the page reveal starts

async def main(out, w, h, pr, frames):
    os.makedirs(out, exist_ok=True)
    async with async_playwright() as p:
        b = await p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
        pg = await b.new_page(viewport={"width": w, "height": h}, device_scale_factor=1)
        await pg.goto("file://" + os.path.join(HERE, ".out", "index.html"))
        await pg.evaluate(f"window.__startIntro({pr})")
        # Composite the transparent WebGL canvas onto the same studio gradient the site uses.
        await pg.evaluate("""() => {
          window.__frame = (t) => {
            window.__intro.renderAt(t);
            const src = document.querySelector('#stage canvas');
            const c = document.createElement('canvas'); c.width = src.width; c.height = src.height;
            const x = c.getContext('2d');
            const g = x.createRadialGradient(c.width/2, c.height*0.44, 0, c.width/2, c.height*0.44, Math.hypot(c.width, c.height)/2);
            g.addColorStop(0, '#ffffff'); g.addColorStop(0.7, '#f5f7fa'); g.addColorStop(1, '#e9eef6');
            x.fillStyle = g; x.fillRect(0, 0, c.width, c.height); x.drawImage(src, 0, 0);
            return c.toDataURL('image/png');
          };
        }""")
        for i in range(frames):
            t = REVEAL_T * i / (frames - 1)
            data = await pg.evaluate("t => window.__frame(t)", t)
            with open(os.path.join(out, f"f{i:04d}.png"), "wb") as fh:
                fh.write(base64.b64decode(data.split(",", 1)[1]))
        await b.close()

asyncio.run(main(sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), float(sys.argv[4]), int(sys.argv[5])))
