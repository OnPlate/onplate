#!/usr/bin/env node
/* Reconstruct a PNG from an OPIM seed (native size for v2, 64×64 for v1). Decode is pure JS. PNG write uses PIL. */
"use strict";
const { execFileSync } = require("child_process");
const fs = require("fs");
const path = require("path");
const os = require("os");
const root = path.join(__dirname, "..");
eval(fs.readFileSync(path.join(root, "web/imprint-codec.js"), "utf8"));

const seedPath = process.argv[2];
const outPath = process.argv[3];
if (!seedPath || !outPath) {
  console.error("usage: node script/imprint-decode.js SEED.opim OUT.png");
  process.exit(1);
}
const seed = new Uint8Array(fs.readFileSync(seedPath));
const pic = globalThis.OnPlateImprint.decode(seed);
const tmp = path.join(os.tmpdir(), "onplate-imprint-" + process.pid + ".rgb");
fs.writeFileSync(tmp, Buffer.from(pic.rgb));
try {
  execFileSync("python3", ["-c", `
from PIL import Image
import sys
im = Image.frombytes("RGB", (int(sys.argv[1]), int(sys.argv[2])), open(sys.argv[3], "rb").read())
im.save(sys.argv[4])
`, String(pic.width), String(pic.height), tmp, path.resolve(outPath)]);
} finally {
  try { fs.unlinkSync(tmp); } catch (e) {}
}
process.stderr.write(pic.width + "x" + pic.height + (pic.native ? " native " + pic.native : "") + (pic.q ? " q" + pic.q : "") + " from " + seed.length + " seed bytes -> " + outPath + "\n");
