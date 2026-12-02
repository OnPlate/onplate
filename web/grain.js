/* OPG2 additive 2D Gaussian grains. Same renderer as grainlib.py. */
(function (root) {
  var HEADER = 32;
  var GRAIN = 8;
  var XQ_MAX = 4095;
  var SX_LEVELS = 31;
  var TH_LEVELS = 64;
  var SIGMA_CUT = 9.0;
  var PI = Math.PI;

  function u16(b, o) {
    return b[o] | (b[o + 1] << 8);
  }

  function dequantPos(q, span) {
    return ((q + 0.5) / (XQ_MAX + 1)) * span;
  }

  function dequantScale(q, smin, smax) {
    if (q <= 0) return smin;
    if (q >= SX_LEVELS) return smax;
    return smin * Math.pow(smax / smin, q / SX_LEVELS);
  }

  function dequantTheta(q) {
    return ((q % TH_LEVELS) / TH_LEVELS) * PI;
  }

  function dequantChan(q, amp) {
    var a = q / 127.0;
    var s = a < 0 ? -1 : 1;
    return s * a * a * amp;
  }

  function unpackGrain(b, off) {
    var u24 = b[off] | (b[off + 1] << 8) | (b[off + 2] << 16);
    var geo = b[off + 3] | (b[off + 4] << 8);
    return {
      xq: u24 & 4095,
      yq: (u24 >> 12) & 4095,
      sxq: geo & 31,
      syq: (geo >> 5) & 31,
      thq: (geo >> 10) & 63,
      qr: b[off + 5] - 128,
      qg: b[off + 6] - 128,
      qb: b[off + 7] - 128
    };
  }

  function decodeRGB(bytes) {
    var b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    if (b.length < HEADER || b[0] !== 0x4f || b[1] !== 0x50 || b[2] !== 0x47 || b[3] !== 0x32) {
      throw new Error("not an OPG2 grain pack");
    }
    if (b[4] !== 1 || b[5] !== GRAIN) throw new Error("unsupported OPG2 version");
    var w = u16(b, 6);
    var h = u16(b, 8);
    var n = u16(b, 10);
    var bgR = b[12] / 255;
    var bgG = b[13] / 255;
    var bgB = b[14] / 255;
    var ampQ = u16(b, 16);
    var smin = u16(b, 18) / 256;
    var smax = u16(b, 20) / 16;
    var amp = ampQ ? ampQ / 4096 : 1;
    if (b.length < HEADER + n * GRAIN) throw new Error("truncated OPG2 pack");

    var N = w * h;
    var R = new Float64Array(N);
    var Gch = new Float64Array(N);
    var Bch = new Float64Array(N);
    var i;
    for (i = 0; i < N; i++) {
      R[i] = bgR;
      Gch[i] = bgG;
      Bch[i] = bgB;
    }

    var gi, g, mx, my, sx, sy, th, ct, st, cr, cg, cb;
    var rx, ry, x0, x1, y0, y1, x, y, dx, dy, u, v, q, ker, idx;
    for (gi = 0; gi < n; gi++) {
      g = unpackGrain(b, HEADER + gi * GRAIN);
      mx = dequantPos(g.xq, w);
      my = dequantPos(g.yq, h);
      sx = dequantScale(g.sxq, smin, smax);
      sy = dequantScale(g.syq, smin, smax);
      th = dequantTheta(g.thq);
      ct = Math.cos(th);
      st = Math.sin(th);
      cr = dequantChan(g.qr, amp);
      cg = dequantChan(g.qg, amp);
      cb = dequantChan(g.qb, amp);
      rx = 3 * Math.sqrt((sx * ct) * (sx * ct) + (sy * st) * (sy * st));
      ry = 3 * Math.sqrt((sx * st) * (sx * st) + (sy * ct) * (sy * ct));
      x0 = Math.max(0, Math.floor(mx - rx));
      x1 = Math.min(w, Math.ceil(mx + rx + 1e-12));
      y0 = Math.max(0, Math.floor(my - ry));
      y1 = Math.min(h, Math.ceil(my + ry + 1e-12));
      if (x0 >= x1 || y0 >= y1) continue;
      for (y = y0; y < y1; y++) {
        dy = y + 0.5 - my;
        for (x = x0; x < x1; x++) {
          dx = x + 0.5 - mx;
          u = dx * ct + dy * st;
          v = -dx * st + dy * ct;
          q = (u / sx) * (u / sx) + (v / sy) * (v / sy);
          if (q > SIGMA_CUT) continue;
          ker = Math.exp(-0.5 * q);
          idx = y * w + x;
          R[idx] += ker * cr;
          Gch[idx] += ker * cg;
          Bch[idx] += ker * cb;
        }
      }
    }

    var rgb = new Uint8ClampedArray(N * 3);
    for (i = 0; i < N; i++) {
      rgb[i * 3] = Math.round(Math.min(1, Math.max(0, R[i])) * 255);
      rgb[i * 3 + 1] = Math.round(Math.min(1, Math.max(0, Gch[i])) * 255);
      rgb[i * 3 + 2] = Math.round(Math.min(1, Math.max(0, Bch[i])) * 255);
    }
    return { width: w, height: h, rgb: rgb, n: n };
  }

  function decode(bytes) {
    var d = decodeRGB(bytes);
    var n = d.width * d.height;
    var rgba = new Uint8ClampedArray(n * 4);
    var i, j;
    for (i = 0, j = 0; i < n; i++, j += 4) {
      rgba[j] = d.rgb[i * 3];
      rgba[j + 1] = d.rgb[i * 3 + 1];
      rgba[j + 2] = d.rgb[i * 3 + 2];
      rgba[j + 3] = 255;
    }
    if (typeof ImageData === "function") {
      try {
        return new ImageData(rgba, d.width, d.height);
      } catch (e) {
        /* node / older canvas */
      }
    }
    return { width: d.width, height: d.height, data: rgba, n: d.n };
  }

  var api = { decode: decode, decodeRGB: decodeRGB, HEADER: HEADER, GRAIN: GRAIN };
  if (typeof module === "object" && module.exports) module.exports = api;
  root.OnPlateGrain = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
