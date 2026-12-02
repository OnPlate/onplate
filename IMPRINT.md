# OnPlate imprint — compact on-chain seed

Optional pathway. Separate contracts. The live Sepolia OnPlate factory, plates, books, and chunks are not called, written, or read.

Develop on Anvil. Do not deploy a new imprint factory to Sepolia until this quality/cost trade-off is the one you want to show externally. The Sepolia v1 factory already on chain stays as-is.

## Minimum viable seed

A 2 KB seed cannot look like these photographs. The smallest seed that is essentially equivalent to a **high-quality JPEG of the same 512×512 crop** (Pillow JPEG q=80, 4:2:0, optimize) is **about 56–72 KB**.

That is native 512, JPEG-style quality 80 (75 on the busiest file so the seed still fits four 18,432-byte pieces). 1:1 detail matches JPEG q=80 of the same crop. It is not a substitute for the original ~1 MP / ~220 KB JPEG; that file is the original-resolution original.

| photograph | original file | OPIM v2 seed | native | q | PSNR / SSIM vs 512 crop | JPEG q80 of the same crop |
| --- | ---: | ---: | ---: | ---: | --- | --- |
| chaise | 221,081 B, 1200×960 | **55,594 B** | 512 | 80 | 36.68 dB / 0.965 | 54,543 B, 36.61 dB / 0.967 |
| hautefort-landscape | 218,064 B, 1206×802 | **65,364 B** | 512 | 80 | 29.92 dB / 0.906 | 64,925 B, 30.79 dB / 0.914 |
| paulista-building | 220,846 B, 1112×933 | **72,348 B** | 512 | 75 | 30.92 dB / 0.958 | 79,085 B at q80; 71,965 B at q76 is 31.88 dB / 0.963 |

OPIM v2 at this budget is the same size as a real JPEG to within a couple of percent. Integer Huffman + IDCT trails Pillow by about 0–1.6 dB. Contact sheets: `web/imprint-compare.html`.

Why not smaller:

| budget | native | what you get |
| --- | --- | --- |
| 2 KB | 128 or 256, q≈6–15 | Sketch. Chaise 512-view PSNR 16.4 dB. |
| 8–16 KB | 256, q≈20–75 | Recognisable thumbnail, blocky at 1:1. |
| 24 KB (one EIP-170 contract) | 256 q90 *or* 512 q≈15–30 | Sharp 256, or a mushy 512. |
| **56–72 KB (3–4 pieces)** | **512 q75–80** | **Matches JPEG q80 of the 512 crop.** |
| ~220 KB (12 pieces) | original ~1 MP | The OnPlate full-file path. |

512 JPEG q=85 is 63–91 KB. Original-aspect q=85 is 233–261 KB. Those are larger than this seed on purpose: this path stops at the first size that still looks like the photograph at 512.

## Representation

Each photograph’s unique data is an **OPIM v2 seed**, 16–73,728 bytes, stored as one to four STOP+payload contracts of at most 18,432 bytes (EIP-170). Readers use `seedBytes(id)`, which concatenates the pieces. They do not need the original transaction, archive nodes, IPFS, or Arweave.

The factory accepts version `01` (packed 64×64 DCT) and version `02` (entropy-coded 4:2:0 DCT). New work uses v2.

### OPIM v2

| offset | bytes | meaning |
| --- | --- | --- |
| 0 | `OPIM` | magic |
| 4 | `02` | version |
| 5 | `07`–`0a` | `log2(native side)`: 128, 256, 512, 1024 |
| 6 | quality | JPEG-style quality that scaled the K.1 quant table |
| 7–15 | `00` | reserved |
| 16+ | stuffed scan | DC/AC Huffman, Y then Cb then Cr, 0xFF00 stuffed |

The encoder targets native **512 at quality 80**. If that scan plus header is over 73,728 bytes it drops quality until it fits. Reconstruct paints native size (512×512 here). Shared tables live in the decoder, paid once: ITU-T T.81 Huffman, JPEG K.1 quant, integer 8×8 IDCT, YCbCr, bilinear upsample only when the display size is larger than native.

### OPIM v1 (Sepolia, kept)

Packed 4:2:0 DCT of a 64×64 image, typically 1,232 bytes. The v2 decoder still reads it.

## Hybrid / neural

The unique payload is the seed. The shared procedure is `ImprintDecoder` (~21 KB of JS). A learned 512 decoder still does not fit L1: useful VAE/GAN/SR weights are 100 KB–10 MB (0.23–23 ETH at 1.5 gwei post-Glamsterdam). At 56–72 KB of unique data, entropy-coded linear DCT *is* a high-quality JPEG. Wrapping Pillow’s JPEG instead of this scan would save only a few percent and would need a second decoder.

## Contracts

- `src/imprint/ImprintSeed.sol` — STOP + bytes. `SEED_MAX` 24,575 (EIP-170 minus the STOP). Photograph pieces are factory-capped at 18,432.
- `src/imprint/ImprintFactory.sol` — `register(name, sourceHash, seed)` splits the seed into ≤4 pieces, `seedBytes(id)` concatenates, `pieceCount` / `pieceAt`. Magic `OPIM`, version `01` or `02`. `SEED_MAX` 73,728.
- `src/imprint/ImprintDecoder.sol` — decoder source as STOP + UTF-8, `SOURCE_MAX` 24,575.

`sourceHash` on an imprint is keccak256 of the artist’s original file (claim). Reconstruction does not use it. `ImprintDecoder.sourceHash()` is keccak256 of `web/imprint-codec.js`.

Four pieces in one `register` is the Osaka transaction cap: a 72 KB seed used 16,122,306 gas on Anvil, under 16,777,216.

## Client

- `web/imprint-codec.js` — encode / decode. `encode()` writes v2 at 512 / q80 / 73,728 max. `encodeV2(rgb,w,h,2048)` still writes the old 2 KB sketch.
- `web/imprint.html` — keyless reconstruct via `seedBytes(uint256)`
- `web/imprint-compare.html` — 2 KB vs q80 vs JPEG
- `script/imprint-encode.js` — JPEG → v2 seed (square-crops to 512)
- `script/imprint-decode.js` — seed → PNG
- `script/RegisterImprint.s.sol` — Anvil register helper

Pin the decoder by keccak256 of the exact `web/imprint-codec.js` bytes. Current file (21,124 bytes):

`0xcdeb8992383c34abb07523224c8c5997b6ec8f35bcfb5cbc09657bc83e20fabb`

Recompute after any edit: `cast keccak $(python3 -c 'from pathlib import Path; print("0x"+Path("web/imprint-codec.js").read_bytes().hex())')`. After deploy, `ImprintDecoder.sourceHash()` must match.

## Cost versus OnPlate code-deposit

Assumptions: 1.5 gwei. Original photograph ≈ 220 KB in twelve 18,432-byte pieces. Open-size OnPlate path = 73,728 bytes in four pieces. Imprint q80 path = 55,594–72,348 bytes in four pieces. Decoder (~21 KB) is paid once per factory.

Measured on Osaka Anvil (chain id 31337, 2026-11-29):

| step | gas |
| --- | ---: |
| `ImprintFactory` CREATE | 901,283 |
| `ImprintDecoder` CREATE (codec 21,124 B) | 4,783,347 |
| `setDecoder` | 50,698 |
| `register` Chaise 55,594 B, 4 pieces | **12,512,376** |
| `register` Hautefort 65,364 B, 4 pieces | **14,614,823** |
| `register` Paulista 72,348 B, 4 pieces | **16,122,306** |

Per photograph after the decoder exists, code-deposit only (200 / 1,530 gas per byte) and the measured Osaka register:

| payload | Osaka gas | Osaka ETH | Glamsterdam deposit gas | Glamsterdam ETH |
| --- | ---: | ---: | ---: | ---: |
| OnPlate original ~220 KB, 12 pieces | ~49 M store (three 4-piece txs) | ~0.074 | ~337 M | ~0.51 |
| OnPlate open 73,728 B, 4 pieces | ~16.2 M | ~0.024 | ~113 M | ~0.17 |
| Imprint chaise 55,594 B | 12.5 M | ~0.019 | ~85 M | ~0.13 |
| Imprint hautefort 65,364 B | 14.6 M | ~0.022 | ~100 M | ~0.15 |
| Imprint paulista 72,348 B | 16.1 M | ~0.024 | ~111 M | ~0.17 |

Savings versus storing the original ~220 KB file: **about 3–4×** (Osaka and Glamsterdam). Versus the unpaid 73,728-byte OnPlate path the bill is the same order; chaise is about 23% cheaper, paulista is the same four-piece Osaka transaction.

The 2 KB path was ~30× cheaper than the original file because it threw the photograph away. Matching JPEG q80 of a 512 crop costs JPEG-sized bytes.

## External assumptions

- A client that can `eth_call` / `eth_getCode`.
- This integer JS decoder, or the same Huffman tables, quantizer, zigzag, and IDCT.
- Display at 512×512. Original ~1 MP detail is not in the seed.
- Original JPEG is not recoverable. `sourceHash` on the imprint only lets someone check a file they already have.

## What this is not

Not a replacement for the live OnPlate 1/1. No sale, park, whitelist, or chunk book. No writes to `0x851eafe44d877D8A112eafb1cAF2A31Aca0d60CF`.

## Anvil only (2026-11-29) — 512 / q80, not Sepolia

Independent of the live OnPlate factory. Chain id 31337. Do not treat these addresses as a public deployment.

- Imprint factory: `0x0165878A594ca255338adfa4d48449f69242Eb8F`
- Decoder: `0xa513E6E4b8f2a923D98304ec87F64353C4D5C853`
- Decoder body (STOP + source): `0x9bd03768a7DCc129555dE410FF8E85528A4F88b5`
- `sourceHash`: `0xcdeb8992383c34abb07523224c8c5997b6ec8f35bcfb5cbc09657bc83e20fabb`
- Id 1 Chaise, 55,594 B, 4 pieces, first `0x3B02fF1e626Ed7a8fd6eC5299e2C54e1421B626B`
- Id 2 Hautefort, 65,364 B, 4 pieces, first `0xD79aE87F2c003Ec925fB7e9C11585709bfe41473`
- Id 3 Paulista, 72,348 B, 4 pieces, first `0x09F428b7D940ED8Bff862e81a103bf022F5E50F0`

Reconstruct:

`http://127.0.0.1:8765/imprint.html?chain=anvil&factory=0x0165878A594ca255338adfa4d48449f69242Eb8F&id=1`

`?chain=anvil` is required on localhost.

## Sepolia (2026-11-29) — v1 only

Independent of the live OnPlate factory. Chain id 11155111. This factory does not accept v2 seeds and is 64×64 / ~1.2 KB. Leave it until a later v2 Sepolia deploy is explicitly requested.

- Imprint factory: `0x0f806f66ef343930481b2663c795c7b901405122`
- Decoder: `0x19710c04ce5908baa03883f0f798b3bc3a799760`
- Decoder body: `0x7C38878FF2b5675Cadd7Fa1D3d78f14f9C608a62` (6561 bytes)
- `sourceHash`: `0x8f897b45af3595d08aa6d54fb5226e1a6db6f16a7a35eeb7872f5268c7021834`
- Imprint id 1: seed `0x781c4b25879B121e2FF64733308312911A74FB94` (1233 bytes of code), name `Sale Seed 29`

Reconstruct: `http://127.0.0.1:8765/imprint.html?factory=0x0f806f66ef343930481b2663c795c7b901405122&id=1`
