"""OnPlate Gaussian grains: one renderer for fit and decode.

Pack = background RGB + elliptical Gaussians. Reconstruction is additive:

    I = bg + sum color_i * G_i(x)

G_i is a unit-peak anisotropic Gaussian. Geometry comes from an importance
k-d split; colors are a joint least-squares fit, then quantized. The encoder
splats only quantized grains, and decode uses this same renderer.
"""
from __future__ import annotations

import math
import struct
from dataclasses import dataclass

import numpy as np
from PIL import Image
from scipy import sparse
from scipy.sparse.linalg import lsmr
from skimage.metrics import peak_signal_noise_ratio as psnr
from skimage.metrics import structural_similarity as ssim

MAGIC = b"OPG2"
VERSION = 1
HEADER_SIZE = 32
GRAIN_SIZE = 8
CHUNK = 18432
MIN_LONG = 256
XQ_MAX = 4095
SX_LEVELS = 31
TH_LEVELS = 64
SIGMA_CUT = 9.0
SMIN = 0.42
COLOR_AMP = 1.0

# Header, little-endian:
# 0-3 magic, 4 version, 5 grain size,
# 6-7 w, 8-9 h, 10-11 n, 12-14 bg RGB, 15 flags,
# 16-17 amp_q (amp = amp_q/4096), 18-19 smin_q (smin = smin_q/256),
# 20-21 smax_q (smax = smax_q/16), 22-31 reserved.


def cap_for_pieces(pieces: int) -> int:
    return pieces * CHUNK


def max_grains(cap: int) -> int:
    return max(0, (cap - HEADER_SIZE) // GRAIN_SIZE)


def smax_for(w: int, h: int) -> float:
    return 0.48 * float(max(w, h))


def dequant_scale(q: int, smin: float, smax: float) -> float:
    q = int(q)
    if q <= 0:
        return smin
    if q >= SX_LEVELS:
        return smax
    return smin * (smax / smin) ** (q / SX_LEVELS)


def quant_scale(s: float, smin: float, smax: float) -> int:
    s = float(min(max(s, smin), smax))
    if s <= smin:
        return 0
    t = math.log(s / smin) / math.log(smax / smin)
    return int(min(SX_LEVELS, max(0, round(t * SX_LEVELS))))


def quant_pos(m: float, span: int) -> int:
    if span <= 0:
        return 0
    return int(min(XQ_MAX, max(0, round(m / span * (XQ_MAX + 1) - 0.5))))


def dequant_pos(q: int, span: int) -> float:
    return (int(q) + 0.5) / (XQ_MAX + 1) * float(span)


def quant_theta(th: float) -> int:
    t = th % math.pi
    return int(round(t / math.pi * TH_LEVELS)) % TH_LEVELS


def dequant_theta(q: int) -> float:
    return (int(q) % TH_LEVELS) / TH_LEVELS * math.pi


def quant_color(c: np.ndarray, amp: float = COLOR_AMP) -> tuple[int, int, int]:
    out = []
    for v in np.asarray(c, dtype=np.float64).reshape(3):
        a = max(-1.0, min(1.0, float(v) / amp))
        q = int(round(math.copysign(math.sqrt(abs(a)), a) * 127.0))
        out.append(int(min(127, max(-127, q))))
    return out[0], out[1], out[2]


def dequant_color(qr: int, qg: int, qb: int, amp: float = COLOR_AMP) -> np.ndarray:
    def one(q: int) -> float:
        a = int(q) / 127.0
        return math.copysign(a * a, a) * amp

    return np.array([one(qr), one(qg), one(qb)], dtype=np.float64)


def pack_grain_bytes(xq, yq, sxq, syq, thq, qr, qg, qb) -> bytes:
    u24 = (int(xq) & 4095) | ((int(yq) & 4095) << 12)
    u16 = (int(sxq) & 31) | ((int(syq) & 31) << 5) | ((int(thq) & 63) << 10)
    return bytes(
        (
            u24 & 255,
            (u24 >> 8) & 255,
            (u24 >> 16) & 255,
            u16 & 255,
            (u16 >> 8) & 255,
            (int(qr) + 128) & 255,
            (int(qg) + 128) & 255,
            (int(qb) + 128) & 255,
        )
    )


def unpack_grain_bytes(b: bytes, off: int = 0):
    u24 = b[off] | (b[off + 1] << 8) | (b[off + 2] << 16)
    u16 = b[off + 3] | (b[off + 4] << 8)
    xq = u24 & 4095
    yq = (u24 >> 12) & 4095
    sxq = u16 & 31
    syq = (u16 >> 5) & 31
    thq = (u16 >> 10) & 63
    qr = b[off + 5] - 128
    qg = b[off + 6] - 128
    qb = b[off + 7] - 128
    return xq, yq, sxq, syq, thq, qr, qg, qb


@dataclass
class Grain:
    mx: float
    my: float
    sx: float
    sy: float
    theta: float
    color: np.ndarray


def grain_from_quant(xq, yq, sxq, syq, thq, qr, qg, qb, w, h, smin, smax, amp=COLOR_AMP) -> Grain:
    return Grain(
        mx=dequant_pos(xq, w),
        my=dequant_pos(yq, h),
        sx=dequant_scale(sxq, smin, smax),
        sy=dequant_scale(syq, smin, smax),
        theta=dequant_theta(thq),
        color=dequant_color(qr, qg, qb, amp),
    )


def quantize_grain(mx, my, sx, sy, theta, color, w, h, smin, smax, amp=COLOR_AMP):
    xq = quant_pos(mx, w)
    yq = quant_pos(my, h)
    sxq = quant_scale(sx, smin, smax)
    syq = quant_scale(sy, smin, smax)
    thq = quant_theta(theta)
    qr, qg, qb = quant_color(color, amp)
    packed = (xq, yq, sxq, syq, thq, qr, qg, qb)
    return grain_from_quant(*packed, w, h, smin, smax, amp), packed


def aabb(mx, my, sx, sy, theta, w, h):
    ct = math.cos(theta)
    st = math.sin(theta)
    rx = 3.0 * math.sqrt((sx * ct) ** 2 + (sy * st) ** 2)
    ry = 3.0 * math.sqrt((sx * st) ** 2 + (sy * ct) ** 2)
    x0 = max(0, int(math.floor(mx - rx)))
    x1 = min(w, int(math.ceil(mx + rx + 1e-12)))
    y0 = max(0, int(math.floor(my - ry)))
    y1 = min(h, int(math.ceil(my + ry + 1e-12)))
    return x0, x1, y0, y1, ct, st


def kernel(mx, my, sx, sy, ct, st, x0, x1, y0, y1) -> np.ndarray:
    xs = np.arange(x0, x1, dtype=np.float64) + 0.5
    ys = np.arange(y0, y1, dtype=np.float64) + 0.5
    dx = xs[None, :] - mx
    dy = ys[:, None] - my
    u = dx * ct + dy * st
    v = -dx * st + dy * ct
    q = (u / sx) ** 2 + (v / sy) ** 2
    g = np.exp(-0.5 * np.minimum(q, SIGMA_CUT + 1.0))
    return np.where(q <= SIGMA_CUT, g, 0.0)


def splat(canvas: np.ndarray, grain: Grain, sign: float = 1.0) -> None:
    h, w = canvas.shape[:2]
    x0, x1, y0, y1, ct, st = aabb(grain.mx, grain.my, grain.sx, grain.sy, grain.theta, w, h)
    if x0 >= x1 or y0 >= y1:
        return
    g = kernel(grain.mx, grain.my, grain.sx, grain.sy, ct, st, x0, x1, y0, y1)
    canvas[y0:y1, x0:x1] += sign * g[:, :, None] * grain.color[None, None, :]


def render_grains(w: int, h: int, bg: np.ndarray, grains: list[Grain]) -> np.ndarray:
    canvas = np.empty((h, w, 3), dtype=np.float64)
    canvas[:] = bg.reshape(1, 1, 3)
    for g in grains:
        splat(canvas, g, 1.0)
    return canvas


def canvas_to_u8(canvas: np.ndarray) -> np.ndarray:
    x = np.rint(np.clip(canvas, 0.0, 1.0) * 255.0)
    return np.asarray(x, dtype=np.uint8)


def pack_file(w, h, bg_u8, grains_q, smin, smax, amp=COLOR_AMP) -> bytes:
    n = len(grains_q)
    amp_q = int(round(amp * 4096))
    smin_q = int(round(smin * 256))
    smax_q = int(round(smax * 16))
    hdr = bytearray(HEADER_SIZE)
    hdr[0:4] = MAGIC
    hdr[4] = VERSION
    hdr[5] = GRAIN_SIZE
    struct.pack_into("<HHH", hdr, 6, w, h, n)
    hdr[12], hdr[13], hdr[14] = (int(bg_u8[0]), int(bg_u8[1]), int(bg_u8[2]))
    hdr[15] = 0
    struct.pack_into("<HHH", hdr, 16, amp_q, smin_q, smax_q)
    body = bytearray()
    for t in grains_q:
        body += pack_grain_bytes(*t)
    return bytes(hdr) + bytes(body)


def unpack_file(data: bytes):
    if len(data) < HEADER_SIZE or data[0:4] != MAGIC:
        raise ValueError("not an OPG2 grain pack")
    if data[4] != VERSION or data[5] != GRAIN_SIZE:
        raise ValueError("unsupported OPG2 version")
    w, h, n = struct.unpack_from("<HHH", data, 6)
    bg = np.array([data[12], data[13], data[14]], dtype=np.float64) / 255.0
    amp_q, smin_q, smax_q = struct.unpack_from("<HHH", data, 16)
    amp = amp_q / 4096.0 if amp_q else COLOR_AMP
    smin = smin_q / 256.0
    smax = smax_q / 16.0
    need = HEADER_SIZE + n * GRAIN_SIZE
    if len(data) < need:
        raise ValueError("truncated OPG2 pack")
    grains = []
    off = HEADER_SIZE
    for _ in range(n):
        t = unpack_grain_bytes(data, off)
        grains.append(grain_from_quant(*t, w, h, smin, smax, amp))
        off += GRAIN_SIZE
    return w, h, bg, grains


def decode_u8(data: bytes) -> np.ndarray:
    w, h, bg, grains = unpack_file(data)
    return canvas_to_u8(render_grains(w, h, bg, grains))


def resize_long(im: Image.Image, long: int) -> Image.Image:
    w, h = im.size
    m = max(w, h)
    if m <= long:
        return im
    nw = max(1, round(w * long / m))
    nh = max(1, round(h * long / m))
    return im.resize((nw, nh), Image.Resampling.LANCZOS)


def pick_long(ow: int, oh: int, n_grains: int) -> int:
    # About 12 px per grain: a smaller sharp pack, never under MIN_LONG.
    target_px = max(n_grains * 12.5, 1.0)
    scale = min(1.0, math.sqrt(target_px / float(ow * oh)))
    long = int(round(max(ow, oh) * scale))
    return max(MIN_LONG, min(max(ow, oh), long))


def _eigen_axes(cxx, cyy, cxy):
    C = np.array([[cxx, cxy], [cxy, cyy]], dtype=np.float64)
    evals, evecs = np.linalg.eigh(C)
    i = 1 if evals[1] >= evals[0] else 0
    j = 1 - i
    e1 = max(float(evals[i]), 1e-10)
    e2 = max(float(evals[j]), 1e-10)
    vx, vy = float(evecs[0, i]), float(evecs[1, i])
    theta = math.atan2(vy, vx) % math.pi
    return math.sqrt(2.0 * e1), math.sqrt(2.0 * e2), theta


def importance_map(img: np.ndarray) -> np.ndarray:
    luma = 0.2126 * img[:, :, 0] + 0.7152 * img[:, :, 1] + 0.0722 * img[:, :, 2]
    gx = np.diff(luma, axis=1, prepend=luma[:, :1])
    gy = np.diff(luma, axis=0, prepend=luma[:1, :])
    return 0.08 + np.hypot(gx, gy)


def split_regions(imp: np.ndarray, n: int) -> list[tuple[int, int, int, int]]:
    h, w = imp.shape
    n = max(1, min(int(n), h * w))
    stack = [(0, h, 0, w, n)]
    rects: list[tuple[int, int, int, int]] = []
    while stack:
        y0, y1, x0, x1, k = stack.pop()
        hh, ww = y1 - y0, x1 - x0
        area = hh * ww
        if k <= 1 or area <= 1:
            rects.append((y0, y1, x0, x1))
            continue
        if k >= area:
            for y in range(y0, y1):
                for x in range(x0, x1):
                    rects.append((y, y + 1, x, x + 1))
            continue
        if ww >= hh:
            col = imp[y0:y1, x0:x1].sum(axis=0)
            tot = float(col.sum()) + 1e-12
            target = tot * (k // 2) / k
            acc = 0.0
            cut = 1
            for i, v in enumerate(col):
                acc += float(v)
                if acc >= target:
                    cut = i + 1
                    break
            cut = min(max(cut, 1), ww - 1)
            mass_l = float(col[:cut].sum()) + 1e-12
            k_l = int(round(k * mass_l / tot))
            k_l = min(max(k_l, 1), k - 1)
            stack.append((y0, y1, x0 + cut, x1, k - k_l))
            stack.append((y0, y1, x0, x0 + cut, k_l))
        else:
            row = imp[y0:y1, x0:x1].sum(axis=1)
            tot = float(row.sum()) + 1e-12
            target = tot * (k // 2) / k
            acc = 0.0
            cut = 1
            for i, v in enumerate(row):
                acc += float(v)
                if acc >= target:
                    cut = i + 1
                    break
            cut = min(max(cut, 1), hh - 1)
            mass_l = float(row[:cut].sum()) + 1e-12
            k_l = int(round(k * mass_l / tot))
            k_l = min(max(k_l, 1), k - 1)
            stack.append((y0 + cut, y1, x0, x1, k - k_l))
            stack.append((y0, y0 + cut, x0, x1, k_l))
    return rects


def geometry_for_rect(img, imp, y0, y1, x0, x1):
    patch_i = imp[y0:y1, x0:x1]
    ww = patch_i + 1e-12
    ys, xs = np.indices(patch_i.shape, dtype=np.float64)
    s = float(ww.sum())
    mx = x0 + float((ww * xs).sum()) / s + 0.5
    my = y0 + float((ww * ys).sum()) / s + 0.5
    dx = xs + x0 + 0.5 - mx
    dy = ys + y0 + 0.5 - my
    cxx = float((ww * dx * dx).sum()) / s
    cyy = float((ww * dy * dy).sum()) / s
    cxy = float((ww * dx * dy).sum()) / s
    sx, sy, theta = _eigen_axes(cxx, cyy, cxy)
    sx = max(sx, 0.28 * (x1 - x0), SMIN)
    sy = max(sy, 0.28 * (y1 - y0), SMIN)
    return mx, my, sx, sy, theta


def sparse_basis(grains: list[Grain], w: int, h: int):
    rows, cols, vals = [], [], []
    for i, g in enumerate(grains):
        x0, x1, y0, y1, ct, st = aabb(g.mx, g.my, g.sx, g.sy, g.theta, w, h)
        if x0 >= x1 or y0 >= y1:
            continue
        ker = kernel(g.mx, g.my, g.sx, g.sy, ct, st, x0, x1, y0, y1)
        yy, xx = np.nonzero(ker > 1e-12)
        if yy.size == 0:
            continue
        rows.append((y0 + yy) * w + (x0 + xx))
        cols.append(np.full(yy.size, i, dtype=np.int32))
        vals.append(ker[yy, xx])
    return sparse.csr_matrix(
        (np.concatenate(vals), (np.concatenate(rows), np.concatenate(cols))),
        shape=(h * w, len(grains)),
    )


def fit_colors_ls(img, bg, grains, w, h, smin, smax, amp, log=print):
    A = sparse_basis(grains, w, h)
    colors = np.zeros((len(grains), 3), dtype=np.float64)
    for ch in range(3):
        b = (img[:, :, ch] - bg[ch]).ravel()
        sol = lsmr(A, b, maxiter=200, atol=1e-6, btol=1e-6)
        colors[:, ch] = sol[0]
        log(f"    ls ch{ch} it={sol[2]} stop={sol[1]}")
    out_g, out_q = [], []
    for i, g in enumerate(grains):
        gq, packed = quantize_grain(g.mx, g.my, g.sx, g.sy, g.theta, colors[i], w, h, smin, smax, amp)
        out_g.append(gq)
        out_q.append(packed)
    return out_g, out_q


def fit_grains(img_u8: np.ndarray, n_grains: int, log=print) -> tuple[bytes, np.ndarray]:
    h, w = img_u8.shape[:2]
    img = np.asarray(img_u8, dtype=np.float64) / 255.0
    bg_u8 = np.rint(img.mean(axis=(0, 1)) * 255.0).astype(np.int32)
    bg_u8 = np.clip(bg_u8, 0, 255)
    bg = bg_u8.astype(np.float64) / 255.0
    smin = SMIN
    smax = smax_for(w, h)
    amp = COLOR_AMP
    n_grains = max(1, min(int(n_grains), h * w))

    imp = importance_map(img)
    rects = split_regions(imp, n_grains)
    log(f"  split {n_grains} -> {len(rects)} regions {w}x{h}")

    grains: list[Grain] = []
    for y0, y1, x0, x1 in rects:
        if len(grains) >= n_grains:
            break
        mx, my, sx, sy, theta = geometry_for_rect(img, imp, y0, y1, x0, x1)
        gq, _ = quantize_grain(mx, my, sx, sy, theta, np.zeros(3), w, h, smin, smax, amp)
        grains.append(gq)

    log(f"  ls colors on {len(grains)} grains")
    grains, grains_q = fit_colors_ls(img, bg, grains, w, h, smin, smax, amp, log=log)

    packed = pack_file(w, h, bg_u8, grains_q, smin, smax, amp)
    out = decode_u8(packed)
    err = img - np.asarray(out, dtype=np.float64) / 255.0
    log(f"  packed {len(grains_q)} rmse={math.sqrt(float((err * err).mean())):.4f}")
    return packed, out


def metrics_up(orig_u8: np.ndarray, recon_u8: np.ndarray) -> dict:
    oh, ow = orig_u8.shape[:2]
    up = np.asarray(
        Image.fromarray(recon_u8).resize((ow, oh), Image.Resampling.LANCZOS),
        dtype=np.uint8,
    )
    return {
        "psnr_up": float(psnr(orig_u8, up, data_range=255)),
        "ssim_up": float(ssim(orig_u8, up, channel_axis=2, data_range=255)),
        "w": int(recon_u8.shape[1]),
        "h": int(recon_u8.shape[0]),
    }
