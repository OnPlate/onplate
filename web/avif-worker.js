/* libavif/libaom encode worker. Loads web/avif/avif_enc.wasm once. */
import avifEnc from "./avif/avif_enc.js";

const DEFAULTS = {
  quality: 60,
  qualityAlpha: -1,
  denoiseLevel: 0,
  tileColsLog2: 0,
  tileRowsLog2: 0,
  speed: 6,
  subsample: 1,
  chromaDeltaQ: false,
  sharpness: 0,
  tune: 0,
  enableSharpYUV: false,
  bitDepth: 8,
  lossless: false
};

let ready = null;

function module() {
  if (!ready) ready = avifEnc({ noInitialRun: true });
  return ready;
}

self.onmessage = function (ev) {
  var msg = ev.data || {};
  var id = msg.id;
  module().then(function (mod) {
    var opts, out, copy;
    opts = Object.assign({}, DEFAULTS, msg.options || {});
    out = mod.encode(new Uint8Array(msg.rgba), msg.width, msg.height, opts);
    if (!out) throw new Error("encode");
    copy = out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength);
    self.postMessage({ id: id, ok: true, buffer: copy }, [copy]);
  }).catch(function (err) {
    self.postMessage({ id: id, ok: false, error: String(err && err.message || err) });
  });
};
