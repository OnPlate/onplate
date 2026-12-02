#!/usr/bin/env node
/* Encode a JPEG to an OPIM seed. Uses PIL through python for JPEG decode only. */
"use strict";
const { execFileSync } = require("child_process");
const fs = require("fs");
const path = require("path");
const root = path.join(__dirname, "..");
eval(fs.readFileSync(path.join(root, "web/imprint-codec.js"), "utf8"));

const image = process.argv[2];
if (!image) {
  console.error("usage: node script/imprint-encode.js PHOTO.jpg");
  process.exit(1);
}
const py = `
from PIL import Image
import sys
im = Image.open(sys.argv[1]).convert("RGB")
w, h = im.size
s = min(w, h)
im = im.crop(((w - s) // 2, (h - s) // 2, (w - s) // 2 + s, (h - s) // 2 + s))
im = im.resize((512, 512), Image.Resampling.LANCZOS)
sys.stdout.buffer.write(im.width.to_bytes(4,"big") + im.height.to_bytes(4,"big") + im.tobytes())
`;
const raw = execFileSync("python3", ["-c", py, path.resolve(image)]);
const w = raw.readUInt32BE(0);
const h = raw.readUInt32BE(4);
const rgb = new Uint8Array(raw.subarray(8));
const seed = globalThis.OnPlateImprint.encode(rgb, w, h);
const back = globalThis.OnPlateImprint.decode(seed);
process.stdout.write(Buffer.from(seed));
process.stderr.write("seed " + seed.length + " bytes from " + w + "x" + h + " -> " + back.width + "x" + back.height + "\n");
