#!/usr/bin/env python3
"""Build side-by-side reconstructions: original, OPIM v1, OPIM v2, JPEG of the same byte budget."""
from __future__ import annotations

import subprocess
import sys
from io import BytesIO
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "web" / "imprint-examples"
PHOTOS = [
    ROOT / "art" / "chaise.jpg",
    ROOT / "testing images" / "hautefort-landscape.jpg",
    ROOT / "testing images" / "paulista-building.jpg",
]


def load_square(path: Path, side: int) -> Image.Image:
    im = Image.open(path).convert("RGB")
    w, h = im.size
    s = min(w, h)
    im = im.crop(((w - s) // 2, (h - s) // 2, (w - s) // 2 + s, (h - s) // 2 + s))
    return im.resize((side, side), Image.Resampling.LANCZOS)


def node_seed_png(photo: Path, version: str, png: Path, side: int) -> tuple[int, int, int]:
    js = r"""
const {execFileSync}=require("child_process");
const fs=require("fs");
const path=process.argv[2];
const ver=process.argv[3];
const out=process.argv[4];
const side=Number(process.argv[5]);
eval(fs.readFileSync("web/imprint-codec.js","utf8"));
const py=`from PIL import Image
import sys
im=Image.open(sys.argv[1]).convert("RGB")
w,h=im.size
s=min(w,h)
im=im.crop(((w-s)//2,(h-s)//2,(w-s)//2+s,(h-s)//2+s)).resize((int(sys.argv[2]),)*2, Image.Resampling.LANCZOS)
sys.stdout.buffer.write(im.width.to_bytes(4,"big")+im.height.to_bytes(4,"big")+im.tobytes())`;
const raw=execFileSync("python3",["-c",py,path,"256"],{maxBuffer:8*1024*1024});
const w=raw.readUInt32BE(0), h=raw.readUInt32BE(4);
const rgb=new Uint8Array(raw.subarray(8));
const I=globalThis.OnPlateImprint;
const seed = ver==="v1" ? I.encodeV1(rgb,w,h) : I.encodeV2(rgb,w,h);
const pic=I.decode(seed, side);
fs.writeFileSync(out+".opim", Buffer.from(seed));
const hdr=Buffer.alloc(8);
hdr.writeUInt32BE(pic.width,0); hdr.writeUInt32BE(pic.height,4);
fs.writeFileSync(out+".rgb", Buffer.concat([hdr, Buffer.from(pic.rgb)]));
process.stdout.write(String(seed.length)+" "+seed[4]+" "+(pic.native||0)+" "+(seed[6]||0));
"""
    tmp = "/tmp/onplate-imprint-ex.js"
    Path(tmp).write_text(js)
    out = str(png.with_suffix(""))
    text = subprocess.check_output(
        ["node", tmp, str(photo), version, out, str(side)],
        cwd=ROOT,
        text=True,
    ).strip()
    n, ver, native, q = text.split()
    raw = Path(out + ".rgb").read_bytes()
    w = int.from_bytes(raw[0:4], "big")
    h = int.from_bytes(raw[4:8], "big")
    im = Image.frombytes("RGB", (w, h), raw[8:])
    im.save(png)
    return int(n), int(native), int(q)


def jpeg_budget(im: Image.Image, budget: int) -> tuple[Image.Image, int, int]:
    best = None
    for q in range(1, 96):
        buf = BytesIO()
        im.save(buf, format="JPEG", quality=q, optimize=True, subsampling=2)
        n = buf.tell()
        if n <= budget:
            best = (n, q, buf.getvalue())
        else:
            if best is None:
                best = (n, q, buf.getvalue())
            break
    n, q, data = best
    rec = Image.open(BytesIO(data)).convert("RGB")
    if rec.size != im.size:
        rec = rec.resize(im.size, Image.Resampling.BICUBIC)
    return rec, n, q


def caption(im: Image.Image, text: str) -> Image.Image:
    bar = Image.new("RGB", (im.width, im.height + 28), (245, 240, 232))
    bar.paste(im, (0, 28))
    d = ImageDraw.Draw(bar)
    d.text((8, 6), text, fill=(28, 42, 37))
    return bar


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    rows = []
    for photo in PHOTOS:
        name = photo.stem
        orig = load_square(photo, 256)
        v1_png = OUT / f"{name}-v1.png"
        v2_png = OUT / f"{name}-v2.png"
        n1, native1, q1 = node_seed_png(photo, "v1", v1_png, 256)
        n2, native2, q2 = node_seed_png(photo, "v2", v2_png, 256)
        v1 = Image.open(v1_png).convert("RGB").resize((256, 256), Image.Resampling.NEAREST)
        v2 = Image.open(v2_png).convert("RGB")
        jpg128, jn128, jq128 = jpeg_budget(load_square(photo, 128), n2)
        jpg128 = jpg128.resize((256, 256), Image.Resampling.BICUBIC)
        jpg256, jn256, jq256 = jpeg_budget(orig, n2)
        tiles = [
            caption(orig, f"{name} original 256"),
            caption(v1, f"OPIM v1 64→256  {n1} B"),
            caption(v2, f"OPIM v2 native {native2} q{q2}  {n2} B"),
            caption(jpg256, f"JPEG 256 same budget  {jn256} B q{jq256}"),
            caption(jpg128, f"JPEG 128→256 same budget  {jn128} B q{jq128}"),
        ]
        sheet = Image.new("RGB", (256 * 5, tiles[0].height), (245, 240, 232))
        for i, t in enumerate(tiles):
            sheet.paste(t, (i * 256, 0))
        dest = OUT / f"compare-{name}.jpg"
        sheet.save(dest, quality=90)
        rows.append((name, n1, n2, native2, q2, jn256, jq256, jn128, jq128, dest))
        print(name, "v1", n1, "v2", n2, "native", native2, "q", q2, "jpeg256", jn256, "jpeg128", jn128)
    print("wrote", OUT)


if __name__ == "__main__":
    main()
