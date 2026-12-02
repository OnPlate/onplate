/* OPIM v1 packed DCT and v2 Huffman 4:2:0 DCT. Deterministic. No network. */
(function (root) {
  var MAGIC = [0x4f, 0x50, 0x49, 0x4d];
  var COS = [
    [256, 256, 256, 256, 256, 256, 256, 256],
    [251, 213, 142, 50, -50, -142, -213, -251],
    [237, 98, -98, -237, -237, -98, 98, 237],
    [213, -50, -251, -142, 142, 251, 50, -213],
    [181, -181, -181, 181, 181, -181, -181, 181],
    [142, -251, 50, 213, -213, -50, 251, -142],
    [98, -237, 237, -98, -98, 237, -237, 98],
    [50, -142, 213, -251, 251, -213, 142, -50]
  ];
  var ZZ = [
    0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5,
    12, 19, 26, 33, 40, 48, 41, 34, 27, 20, 13, 6, 7, 14, 21, 28,
    35, 42, 49, 56, 57, 50, 43, 36, 29, 22, 15, 23, 30, 37, 44, 51,
    58, 59, 52, 45, 38, 31, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63
  ];
  /* ITU-T T.81 K.1 luminance quant, zigzag order later applied as u,v. */
  var QT_Y = [
    16, 11, 10, 16, 24, 40, 51, 61,
    12, 12, 14, 19, 26, 58, 60, 55,
    14, 13, 16, 24, 40, 57, 69, 56,
    14, 17, 22, 29, 51, 87, 80, 62,
    18, 22, 37, 56, 68, 109, 103, 77,
    24, 35, 55, 64, 81, 104, 113, 92,
    49, 64, 78, 87, 103, 121, 120, 101,
    72, 92, 95, 98, 112, 100, 103, 99
  ];
  var QT_C = [
    17, 18, 24, 47, 99, 99, 99, 99,
    18, 21, 26, 66, 99, 99, 99, 99,
    24, 26, 56, 99, 99, 99, 99, 99,
    47, 66, 99, 99, 99, 99, 99, 99,
    99, 99, 99, 99, 99, 99, 99, 99,
    99, 99, 99, 99, 99, 99, 99, 99,
    99, 99, 99, 99, 99, 99, 99, 99,
    99, 99, 99, 99, 99, 99, 99, 99
  ];
  /* Shared Huffman tables (ITU-T T.81 K.3). Paid once in the decoder source. */
  var DC_Y_BITS = [0, 1, 5, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0];
  var DC_Y_VAL = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
  var DC_C_BITS = [0, 3, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0];
  var DC_C_VAL = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
  var AC_Y_BITS = [0, 2, 1, 3, 3, 2, 4, 3, 5, 5, 4, 4, 0, 0, 1, 125];
  var AC_Y_VAL = [
    1, 2, 3, 0, 4, 17, 5, 18, 33, 49, 65, 6, 19, 81, 97, 7, 34, 113, 20, 50,
    129, 145, 161, 8, 35, 66, 177, 193, 21, 82, 209, 240, 36, 51, 98, 114, 130,
    9, 10, 22, 23, 24, 25, 26, 37, 38, 39, 40, 41, 42, 52, 53, 54, 55, 56, 57,
    58, 67, 68, 69, 70, 71, 72, 73, 74, 83, 84, 85, 86, 87, 88, 89, 90, 99, 100,
    101, 102, 103, 104, 105, 106, 115, 116, 117, 118, 119, 120, 121, 122, 131,
    132, 133, 134, 135, 136, 137, 138, 146, 147, 148, 149, 150, 151, 152, 153,
    154, 162, 163, 164, 165, 166, 167, 168, 169, 170, 178, 179, 180, 181, 182,
    183, 184, 185, 186, 194, 195, 196, 197, 198, 199, 200, 201, 202, 210, 211,
    212, 213, 214, 215, 216, 217, 218, 225, 226, 227, 228, 229, 230, 231, 232,
    233, 234, 241, 242, 243, 244, 245, 246, 247, 248, 249, 250
  ];
  var AC_C_BITS = [0, 2, 1, 2, 4, 4, 3, 4, 7, 5, 4, 4, 0, 1, 2, 119];
  var AC_C_VAL = [
    0, 1, 2, 3, 17, 4, 5, 33, 49, 6, 18, 65, 81, 7, 97, 113, 19, 34, 50, 129,
    8, 20, 66, 145, 161, 177, 193, 9, 35, 51, 82, 240, 21, 98, 114, 209, 10,
    22, 36, 52, 225, 37, 241, 23, 24, 25, 26, 38, 39, 40, 41, 42, 53, 54, 55,
    56, 57, 58, 67, 68, 69, 70, 71, 72, 73, 74, 83, 84, 85, 86, 87, 88, 89, 90,
    99, 100, 101, 102, 103, 104, 105, 106, 115, 116, 117, 118, 119, 120, 121,
    122, 130, 131, 132, 133, 134, 135, 136, 137, 138, 146, 147, 148, 149, 150,
    151, 152, 153, 154, 162, 163, 164, 165, 166, 167, 168, 169, 170, 178, 179,
    180, 181, 182, 183, 184, 185, 186, 194, 195, 196, 197, 198, 199, 200, 201,
    202, 210, 211, 212, 213, 214, 215, 216, 217, 218, 226, 227, 228, 229, 230,
    231, 232, 233, 234, 242, 243, 244, 245, 246, 247, 248, 249, 250
  ];

  function clamp(n, lo, hi) {
    if (n < lo) return lo;
    if (n > hi) return hi;
    return n;
  }

  function fdct(block) {
    var F = new Int32Array(64);
    var u, v, x, y, s, a;
    for (u = 0; u < 8; u++) {
      for (v = 0; v < 8; v++) {
        s = 0;
        for (x = 0; x < 8; x++) {
          for (y = 0; y < 8; y++) s += block[y * 8 + x] * COS[u][x] * COS[v][y];
        }
        a = (u === 0 ? 181 : 256) * (v === 0 ? 181 : 256);
        F[u * 8 + v] = Math.round((s * a) / (4 * 256 * 256 * 256 * 256));
      }
    }
    return F;
  }

  function idct(F) {
    var block = new Int32Array(64);
    var x, y, u, v, s, a;
    for (x = 0; x < 8; x++) {
      for (y = 0; y < 8; y++) {
        s = 0;
        for (u = 0; u < 8; u++) {
          for (v = 0; v < 8; v++) {
            a = (u === 0 ? 181 : 256) * (v === 0 ? 181 : 256);
            s += F[u * 8 + v] * a * COS[u][x] * COS[v][y];
          }
        }
        block[y * 8 + x] = Math.round(s / (4 * 256 * 256 * 256 * 256));
      }
    }
    return block;
  }

  function sample(rgb, w, h, x, y, c) {
    if (x < 0) x = 0;
    if (y < 0) y = 0;
    if (x >= w) x = w - 1;
    if (y >= h) y = h - 1;
    return rgb[(y * w + x) * 3 + c];
  }

  function yccOf(r, g, b) {
    return [
      clamp(((77 * r + 150 * g + 29 * b) >> 8), 0, 255),
      clamp(128 + (((-43 * r - 85 * g + 128 * b) >> 8)), 0, 255),
      clamp(128 + (((128 * r - 107 * g - 21 * b) >> 8)), 0, 255)
    ];
  }

  function rgbOf(y, cb, cr) {
    var u = cb - 128;
    var v = cr - 128;
    return [
      clamp(y + ((359 * v) >> 8), 0, 255),
      clamp(y - ((88 * u + 183 * v) >> 8), 0, 255),
      clamp(y + ((454 * u) >> 8), 0, 255)
    ];
  }

  function plane(rgb, w, h, side, chroma) {
    var out = new Uint8Array(side * side);
    var x, y, sx, sy, ycc;
    for (y = 0; y < side; y++) {
      sy = Math.floor((y * h) / side);
      for (x = 0; x < side; x++) {
        sx = Math.floor((x * w) / side);
        ycc = yccOf(sample(rgb, w, h, sx, sy, 0), sample(rgb, w, h, sx, sy, 1), sample(rgb, w, h, sx, sy, 2));
        out[y * side + x] = ycc[chroma];
      }
    }
    return out;
  }

  function packPlane(pix, side, acKeep, q) {
    var bx = side / 8;
    var by = side / 8;
    var out = [];
    var i, j, x, y, u, F, dc, ac, z;
    var block = new Int32Array(64);
    for (j = 0; j < by; j++) {
      for (i = 0; i < bx; i++) {
        for (y = 0; y < 8; y++) {
          for (x = 0; x < 8; x++) block[y * 8 + x] = pix[(j * 8 + y) * side + (i * 8 + x)] - 128;
        }
        F = fdct(block);
        dc = clamp(Math.round(F[0] / q), -32768, 32767);
        out.push((dc >> 8) & 255, dc & 255);
        for (u = 1; u <= acKeep; u++) {
          z = ZZ[u];
          ac = clamp(Math.round(F[z] / q), -128, 127);
          out.push(ac & 255);
        }
      }
    }
    return out;
  }

  function unpackPlane(bytes, off, side, acKeep, q) {
    var bx = side / 8;
    var by = side / 8;
    var pix = new Uint8Array(side * side);
    var i, j, x, y, u, z, dc, ac, F, block, p;
    p = off;
    for (j = 0; j < by; j++) {
      for (i = 0; i < bx; i++) {
        F = new Int32Array(64);
        dc = (bytes[p] << 8) | bytes[p + 1];
        if (dc & 0x8000) dc -= 0x10000;
        p += 2;
        F[0] = dc * q;
        for (u = 1; u <= acKeep; u++) {
          z = ZZ[u];
          ac = bytes[p++];
          if (ac & 0x80) ac -= 256;
          F[z] = ac * q;
        }
        block = idct(F);
        for (y = 0; y < 8; y++) {
          for (x = 0; x < 8; x++) {
            pix[(j * 8 + y) * side + (i * 8 + x)] = clamp(block[y * 8 + x] + 128, 0, 255);
          }
        }
      }
    }
    return { pix: pix, next: p };
  }

  function encodeV1(rgb, w, h) {
    var yP = plane(rgb, w, h, 64, 0);
    var cbP = plane(rgb, w, h, 32, 1);
    var crP = plane(rgb, w, h, 32, 2);
    var acY = 12;
    var acC = 8;
    var qY = 16;
    var qC = 20;
    var body = [];
    var i;
    for (i = 0; i < 4; i++) body.push(MAGIC[i]);
    body.push(1, 1, 8, 8, acY, qY, qC, acC, 0, 0, 0, 0);
    body = body.concat(packPlane(yP, 64, acY, qY));
    body = body.concat(packPlane(cbP, 32, acC, qC));
    body = body.concat(packPlane(crP, 32, acC, qC));
    return new Uint8Array(body);
  }

  function yccToRgb(y, cb, cr, side) {
    var rgb = new Uint8Array(side * side * 3);
    var px, py, i, rgbv, Y, U, V, cx, cy, cs;
    cs = side / 2;
    for (py = 0; py < side; py++) {
      for (px = 0; px < side; px++) {
        Y = y[py * side + px];
        cx = px >> 1;
        cy = py >> 1;
        U = cb[cy * cs + cx];
        V = cr[cy * cs + cx];
        rgbv = rgbOf(Y, U, V);
        i = (py * side + px) * 3;
        rgb[i] = rgbv[0];
        rgb[i + 1] = rgbv[1];
        rgb[i + 2] = rgbv[2];
      }
    }
    return rgb;
  }

  function decodeV1(b) {
    var acY = b[8];
    var qY = b[9];
    var qC = b[10];
    var acC = b[11];
    var y = unpackPlane(b, 16, 64, acY, qY);
    var cb = unpackPlane(b, y.next, 32, acC, qC);
    var cr = unpackPlane(b, cb.next, 32, acC, qC);
    return { width: 64, height: 64, native: 64, rgb: yccToRgb(y.pix, cb.pix, cr.pix, 64) };
  }

  function huffMake(bits, vals) {
    var enc = {};
    var inv = [];
    var code = 0;
    var k = 0;
    var len, i, n;
    for (len = 1; len <= 16; len++) {
      inv[len] = {};
      n = bits[len - 1];
      for (i = 0; i < n; i++) {
        enc[vals[k]] = { c: code, n: len };
        inv[len][code] = vals[k];
        k++;
        code++;
      }
      code <<= 1;
    }
    return { enc: enc, inv: inv };
  }

  var HUFF = {
    dcY: huffMake(DC_Y_BITS, DC_Y_VAL),
    dcC: huffMake(DC_C_BITS, DC_C_VAL),
    acY: huffMake(AC_Y_BITS, AC_Y_VAL),
    acC: huffMake(AC_C_BITS, AC_C_VAL)
  };

  function scaleQT(std, q) {
    var s, i, t, out;
    if (q < 1) q = 1;
    if (q > 100) q = 100;
    s = q < 50 ? Math.floor(5000 / q) : 200 - 2 * q;
    out = new Int32Array(64);
    for (i = 0; i < 64; i++) {
      t = Math.floor((std[i] * s + 50) / 100);
      if (t < 1) t = 1;
      if (t > 255) t = 255;
      out[i] = t;
    }
    return out;
  }

  function catBits(v) {
    var a = v < 0 ? -v : v;
    var s = 0;
    while (a) {
      s++;
      a >>= 1;
    }
    return s;
  }

  function BitWriter() {
    this.b = [];
    this.acc = 0;
    this.n = 0;
  }
  BitWriter.prototype.put = function (val, bits) {
    if (bits <= 0) return;
    this.acc = (this.acc << bits) | (val & ((1 << bits) - 1));
    this.n += bits;
    while (this.n >= 8) {
      var byte = (this.acc >> (this.n - 8)) & 255;
      this.n -= 8;
      this.acc &= this.n ? ((1 << this.n) - 1) : 0;
      this.b.push(byte);
      if (byte === 255) this.b.push(0);
    }
  };
  BitWriter.prototype.huff = function (tab, sym) {
    var e = tab.enc[sym];
    if (!e) throw new Error("huff");
    this.put(e.c, e.n);
  };
  BitWriter.prototype.amp = function (v, s) {
    var bits;
    if (s <= 0) return;
    bits = v < 0 ? v + ((1 << s) - 1) : v;
    this.put(bits, s);
  };
  BitWriter.prototype.end = function () {
    if (this.n > 0) {
      var byte = (this.acc << (8 - this.n)) & 255;
      this.b.push(byte);
      if (byte === 255) this.b.push(0);
      this.n = 0;
    }
    return new Uint8Array(this.b);
  };

  function BitReader(bytes) {
    this.b = bytes;
    this.i = 0;
    this.acc = 0;
    this.n = 0;
  }
  BitReader.prototype.pull = function () {
    if (this.i >= this.b.length) return 0;
    var v = this.b[this.i++];
    if (v === 255) {
      if (this.i < this.b.length && this.b[this.i] === 0) this.i++;
    }
    return v;
  };
  BitReader.prototype.get = function (bits) {
    var v;
    if (bits <= 0) return 0;
    while (this.n < bits) {
      this.acc = (this.acc << 8) | this.pull();
      this.n += 8;
    }
    v = (this.acc >> (this.n - bits)) & ((1 << bits) - 1);
    this.n -= bits;
    if (this.n === 0) this.acc = 0;
    else this.acc &= (1 << this.n) - 1;
    return v;
  };
  BitReader.prototype.huff = function (tab) {
    var code = 0;
    var len;
    for (len = 1; len <= 16; len++) {
      code = (code << 1) | this.get(1);
      if (tab.inv[len] && tab.inv[len][code] !== undefined) return tab.inv[len][code];
    }
    throw new Error("huff");
  };
  BitReader.prototype.amp = function (s) {
    var v;
    if (s <= 0) return 0;
    v = this.get(s);
    if (v < (1 << (s - 1))) v -= (1 << s) - 1;
    return v;
  };

  function quantBlock(pix, side, bx, by, qt) {
    var block = new Int32Array(64);
    var x, y, F, Q, k;
    for (y = 0; y < 8; y++) {
      for (x = 0; x < 8; x++) block[y * 8 + x] = pix[(by * 8 + y) * side + (bx * 8 + x)] - 128;
    }
    F = fdct(block);
    Q = new Int32Array(64);
    for (k = 0; k < 64; k++) Q[k] = clamp(Math.round(F[k] / qt[k]), -2047, 2047);
    return Q;
  }

  function writeBlock(bw, Q, prev, dcTab, acTab) {
    var dc = Q[0];
    var delta = dc - prev;
    var s = catBits(delta);
    var k, z, v, run, rs;
    bw.huff(dcTab, s);
    bw.amp(delta, s);
    run = 0;
    for (k = 1; k < 64; k++) {
      z = ZZ[k];
      v = Q[z];
      if (v === 0) {
        run++;
        continue;
      }
      while (run >= 16) {
        bw.huff(acTab, 0xf0);
        run -= 16;
      }
      s = catBits(v);
      rs = (run << 4) | s;
      bw.huff(acTab, rs);
      bw.amp(v, s);
      run = 0;
    }
    if (run > 0) bw.huff(acTab, 0);
    return dc;
  }

  function readBlock(br, prev, dcTab, acTab, qt) {
    var F = new Int32Array(64);
    var s = br.huff(dcTab);
    var dc = prev + br.amp(s);
    var k, z, v, run, rs, i;
    F[0] = dc * qt[0];
    k = 1;
    while (k < 64) {
      rs = br.huff(acTab);
      if (rs === 0) break;
      if (rs === 0xf0) {
        k += 16;
        continue;
      }
      run = rs >> 4;
      s = rs & 15;
      k += run;
      if (k >= 64) break;
      v = br.amp(s);
      z = ZZ[k];
      F[z] = v * qt[z];
      k++;
    }
    return { F: F, dc: dc };
  }

  function scan420(yP, cbP, crP, side, q) {
    var qtY = scaleQT(QT_Y, q);
    var qtC = scaleQT(QT_C, q);
    var bw = new BitWriter();
    var mcus = side / 16;
    var mx, my, by, bx, Q, prevY = 0, prevCb = 0, prevCr = 0;
    var cs = side / 2;
    for (my = 0; my < mcus; my++) {
      for (mx = 0; mx < mcus; mx++) {
        for (by = 0; by < 2; by++) {
          for (bx = 0; bx < 2; bx++) {
            Q = quantBlock(yP, side, mx * 2 + bx, my * 2 + by, qtY);
            prevY = writeBlock(bw, Q, prevY, HUFF.dcY, HUFF.acY);
          }
        }
        Q = quantBlock(cbP, cs, mx, my, qtC);
        prevCb = writeBlock(bw, Q, prevCb, HUFF.dcC, HUFF.acC);
        Q = quantBlock(crP, cs, mx, my, qtC);
        prevCr = writeBlock(bw, Q, prevCr, HUFF.dcC, HUFF.acC);
      }
    }
    return bw.end();
  }

  function unscan420(bytes, side, q) {
    var qtY = scaleQT(QT_Y, q);
    var qtC = scaleQT(QT_C, q);
    var br = new BitReader(bytes);
    var yP = new Uint8Array(side * side);
    var cs = side / 2;
    var cbP = new Uint8Array(cs * cs);
    var crP = new Uint8Array(cs * cs);
    var mcus = side / 16;
    var mx, my, by, bx, rec, block, x, y, i, j;
    var prevY = 0, prevCb = 0, prevCr = 0;
    function put(pix, ps, bx, by, F) {
      block = idct(F);
      for (y = 0; y < 8; y++) {
        for (x = 0; x < 8; x++) {
          pix[(by * 8 + y) * ps + (bx * 8 + x)] = clamp(block[y * 8 + x] + 128, 0, 255);
        }
      }
    }
    for (my = 0; my < mcus; my++) {
      for (mx = 0; mx < mcus; mx++) {
        for (by = 0; by < 2; by++) {
          for (bx = 0; bx < 2; bx++) {
            rec = readBlock(br, prevY, HUFF.dcY, HUFF.acY, qtY);
            prevY = rec.dc;
            put(yP, side, mx * 2 + bx, my * 2 + by, rec.F);
          }
        }
        rec = readBlock(br, prevCb, HUFF.dcC, HUFF.acC, qtC);
        prevCb = rec.dc;
        put(cbP, cs, mx, my, rec.F);
        rec = readBlock(br, prevCr, HUFF.dcC, HUFF.acC, qtC);
        prevCr = rec.dc;
        put(crP, cs, mx, my, rec.F);
      }
    }
    return { y: yP, cb: cbP, cr: crP };
  }

  /* One OnPlate open photo is 4 × 18,432. EIP-170 caps a single piece at 24,576. */
  var SEED_MAX = 73728;
  var TARGET_Q = 80;

  function sideCode(side) {
    if (side === 128) return 7;
    if (side === 256) return 8;
    if (side === 512) return 9;
    if (side === 1024) return 10;
    throw new Error("side");
  }

  function sideFromCode(code) {
    if (code < 7 || code > 10) throw new Error("side");
    return 1 << code;
  }

  function wrapV2(side, q, scan) {
    var out = new Uint8Array(16 + scan.length);
    var i;
    out[0] = MAGIC[0];
    out[1] = MAGIC[1];
    out[2] = MAGIC[2];
    out[3] = MAGIC[3];
    out[4] = 2;
    out[5] = sideCode(side);
    out[6] = q;
    for (i = 0; i < scan.length; i++) out[16 + i] = scan[i];
    return out;
  }

  function fitScan(yP, cbP, crP, side, maxBytes, qTarget, qMax) {
    var body, seed, lo, hi, mid, best;
    body = scan420(yP, cbP, crP, side, qTarget);
    seed = wrapV2(side, qTarget, body);
    if (seed.length <= maxBytes) return seed;
    lo = 1;
    hi = qTarget < qMax ? qTarget - 1 : qMax;
    best = null;
    while (lo <= hi) {
      mid = (lo + hi) >> 1;
      body = scan420(yP, cbP, crP, side, mid);
      if (body.length + 16 <= maxBytes) {
        best = wrapV2(side, mid, body);
        lo = mid + 1;
      } else hi = mid - 1;
    }
    return best;
  }

  function encodeV2(rgb, w, h, maxBytes) {
    var sides, si, side, yP, cbP, crP, seed;
    if (!maxBytes) maxBytes = SEED_MAX;
    if (maxBytes < 16) throw new Error("budget");
    if (maxBytes > SEED_MAX) maxBytes = SEED_MAX;
    sides = maxBytes <= 2048 ? [256, 128] : [512, 256];
    for (si = 0; si < sides.length; si++) {
      side = sides[si];
      yP = plane(rgb, w, h, side, 0);
      cbP = plane(rgb, w, h, side / 2, 1);
      crP = plane(rgb, w, h, side / 2, 2);
      seed = fitScan(yP, cbP, crP, side, maxBytes, TARGET_Q, 95);
      if (seed && seed.length >= 16 && seed.length <= maxBytes) return seed;
    }
    throw new Error("budget");
  }

  function upsample(pix, src, dst) {
    var out = new Uint8Array(dst * dst);
    var x, y, sx, sy, x0, y0, x1, y1, fx, fy, a, b;
    if (src === dst) return pix;
    for (y = 0; y < dst; y++) {
      sy = (y * (src - 1)) / (dst - 1);
      y0 = sy | 0;
      fy = sy - y0;
      y1 = y0 + 1 < src ? y0 + 1 : y0;
      for (x = 0; x < dst; x++) {
        sx = (x * (src - 1)) / (dst - 1);
        x0 = sx | 0;
        fx = sx - x0;
        x1 = x0 + 1 < src ? x0 + 1 : x0;
        a = pix[y0 * src + x0] * (1 - fx) + pix[y0 * src + x1] * fx;
        b = pix[y1 * src + x0] * (1 - fx) + pix[y1 * src + x1] * fx;
        out[y * dst + x] = clamp(Math.round(a * (1 - fy) + b * fy), 0, 255);
      }
    }
    return out;
  }

  /* Fixed integer unsharp, shared. Not a learned network. */
  function sharpen(pix, side) {
    var out = new Uint8Array(side * side);
    var x, y, i, acc, c;
    for (y = 0; y < side; y++) {
      for (x = 0; x < side; x++) {
        i = y * side + x;
        c = pix[i];
        acc = 0;
        acc += pix[(y ? y - 1 : 0) * side + x];
        acc += pix[y * side + (x ? x - 1 : 0)];
        acc += c;
        acc += pix[y * side + (x + 1 < side ? x + 1 : x)];
        acc += pix[(y + 1 < side ? y + 1 : y) * side + x];
        acc = (acc / 5) | 0;
        out[i] = clamp(c + (((c - acc) * 48) >> 8), 0, 255);
      }
    }
    return out;
  }

  function decodeV2(b, outSide) {
    var side = sideFromCode(b[5]);
    var q = b[6];
    var scan = b.subarray(16);
    var rec = unscan420(scan, side, q);
    var y, cb, cr, rgb;
    if (!outSide) outSide = side < 256 ? 256 : side;
    y = upsample(rec.y, side, outSide);
    cb = upsample(rec.cb, side / 2, outSide / 2);
    cr = upsample(rec.cr, side / 2, outSide / 2);
    if (outSide > side) y = sharpen(y, outSide);
    rgb = yccToRgb(y, cb, cr, outSide);
    return { width: outSide, height: outSide, native: side, q: q, rgb: rgb };
  }

  function encode(rgb, w, h) {
    return encodeV2(rgb, w, h);
  }

  function decode(seed, outSide) {
    var b = seed instanceof Uint8Array ? seed : new Uint8Array(seed);
    var pic, y, cb, cr, side;
    if (b.length < 16 || b[0] !== MAGIC[0] || b[1] !== MAGIC[1] || b[2] !== MAGIC[2] || b[3] !== MAGIC[3]) {
      throw new Error("opim");
    }
    if (b[4] === 1) {
      pic = decodeV1(b);
      if (outSide && outSide !== 64) {
        side = 64;
        y = upsample(pic.rgb, 64, outSide); /* wrong: rgb not plane. redo via decode native then scale rgb */
      }
      if (!outSide || outSide === 64) return pic;
      return scaleRgb(pic.rgb, 64, outSide, pic.native || 64);
    }
    if (b[4] === 2) return decodeV2(b, outSide);
    throw new Error("version");
  }

  function scaleRgb(rgb, src, dst, native) {
    var out = new Uint8Array(dst * dst * 3);
    var c, plane, up, i, x, y;
    for (c = 0; c < 3; c++) {
      plane = new Uint8Array(src * src);
      for (i = 0; i < src * src; i++) plane[i] = rgb[i * 3 + c];
      up = upsample(plane, src, dst);
      for (i = 0; i < dst * dst; i++) out[i * 3 + c] = up[i];
    }
    return { width: dst, height: dst, native: native, rgb: out };
  }

  function toPng(rgb, w, h, png) {
    if (!png || typeof png.thumbnail !== "function") return null;
    return png.thumbnail(rgb, w, h, w >= 48 ? 48 : 32);
  }

  root.OnPlateImprint = {
    encode: encode,
    encodeV1: encodeV1,
    encodeV2: encodeV2,
    decode: decode,
    toPng: toPng,
    MAGIC: MAGIC,
    SEED_MAX: SEED_MAX,
    TARGET_Q: TARGET_Q
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
