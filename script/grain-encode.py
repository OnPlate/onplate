#!/usr/bin/env python3
"""Encode a photograph to OPG2 Gaussian grains. Deterministic."""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

_HERE = Path(__file__).resolve().parent
if str(_HERE) not in sys.path:
    sys.path.insert(0, str(_HERE))
import grainlib as G


def encode_path(src: Path, pieces: int, out_prefix: Path, long: int | None = None) -> dict:
    orig_im = Image.open(src).convert("RGB")
    orig = np.asarray(orig_im, dtype=np.uint8)
    cap = G.cap_for_pieces(pieces)
    n = G.max_grains(cap)
    ow, oh = orig_im.size
    if long is None:
        long = G.pick_long(ow, oh, n)
    work_im = G.resize_long(orig_im, long)
    work = np.asarray(work_im, dtype=np.uint8)
    print(f"{src.name} {ow}x{oh} -> {work.shape[1]}x{work.shape[0]} pieces={pieces} grains<={n} cap={cap}")
    packed, recon = G.fit_grains(work, n)
    assert len(packed) <= cap, (len(packed), cap)
    again = G.decode_u8(packed)
    if not np.array_equal(recon, again):
        raise SystemExit("encoder renderer did not match decoder")
    out_prefix.parent.mkdir(parents=True, exist_ok=True)
    opg = Path(str(out_prefix) + ".opg2")
    png = Path(str(out_prefix) + ".png")
    jpg = Path(str(out_prefix) + ".jpg")
    opg.write_bytes(packed)
    Image.fromarray(recon).save(png)
    Image.fromarray(recon).save(jpg, quality=92, subsampling=0)
    m = G.metrics_up(orig, recon)
    row = {
        "src": str(src),
        "pieces": pieces,
        "cap": cap,
        "bytes": len(packed),
        "n_grains": (len(packed) - G.HEADER_SIZE) // G.GRAIN_SIZE,
        "w": m["w"],
        "h": m["h"],
        "psnr_up": round(m["psnr_up"], 2),
        "ssim_up": round(m["ssim_up"], 4),
        "opg2": str(opg),
    }
    Path(str(out_prefix) + ".json").write_text(json.dumps(row, indent=2) + "\n")
    print(json.dumps(row, indent=2))
    return row


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("photo")
    ap.add_argument("--pieces", type=int, required=True, choices=(1, 2, 4))
    ap.add_argument("--out", required=True, help="prefix, writes .opg2 .png .jpg")
    ap.add_argument("--long", type=int, default=0)
    args = ap.parse_args()
    encode_path(Path(args.photo), args.pieces, Path(args.out), None if args.long <= 0 else args.long)


if __name__ == "__main__":
    sys.exit(main())
