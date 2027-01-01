/**
 * Pure zero-dependency ISO/IEC 18004 byte-mode QR encoder (Versions 1–6, EC level M).
 * Works identically in Node.js (ES modules) and modern browsers.
 * Multi-block Reed-Solomon interleaving strictly follows ISO/IEC 18004 Table 9.
 */

// (version) -> { size, ecPerBlock, blocks: number[] (data cw per block), align: number[] }
const QR_SPEC_M = Object.freeze({
  1: Object.freeze({ size: 21, ecPerBlock: 10, blocks: Object.freeze([16]), align: Object.freeze([]) }),
  2: Object.freeze({ size: 25, ecPerBlock: 16, blocks: Object.freeze([28]), align: Object.freeze([6, 18]) }),
  3: Object.freeze({ size: 29, ecPerBlock: 26, blocks: Object.freeze([44]), align: Object.freeze([6, 22]) }),
  4: Object.freeze({ size: 33, ecPerBlock: 18, blocks: Object.freeze([32, 32]), align: Object.freeze([6, 26]) }),
  5: Object.freeze({ size: 37, ecPerBlock: 24, blocks: Object.freeze([43, 43]), align: Object.freeze([6, 30]) }),
  6: Object.freeze({ size: 41, ecPerBlock: 16, blocks: Object.freeze([27, 27, 27, 27]), align: Object.freeze([6, 34]) }),
});

const EC_FORMAT_BITS = Object.freeze({ L: 1, M: 0, Q: 3, H: 2 });

// GF(256) exp/log tables with primitive polynomial 0x11D
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i += 1) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i += 1) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsEncode(data, ecLen) {
  let gen = [1];
  for (let i = 0; i < ecLen; i += 1) {
    const nxt = new Array(gen.length + 1).fill(0);
    const root = GF_EXP[i];
    for (let j = 0; j < gen.length; j += 1) {
      nxt[j] ^= gen[j];
      nxt[j + 1] ^= gfMul(gen[j], root);
    }
    gen = nxt;
  }
  const rem = data.slice();
  for (let i = 0; i < ecLen; i += 1) rem.push(0);
  for (let i = 0; i < data.length; i += 1) {
    const coef = rem[i];
    if (coef !== 0) {
      for (let j = 1; j < gen.length; j += 1) {
        rem[i + j] ^= gfMul(gen[j], coef);
      }
    }
  }
  return rem.slice(data.length);
}

function formatBits(ecLevel, mask) {
  const data = (EC_FORMAT_BITS[ecLevel] << 3) | mask;
  let rem = data << 10;
  for (let i = 14; i >= 10; i -= 1) {
    if (rem & (1 << i)) rem ^= 0x537 << (i - 10);
  }
  return ((data << 10) | rem) ^ 0x5412;
}

function maskBit(mask, r, c) {
  switch (mask) {
    case 0: return (r + c) % 2 === 0;
    case 1: return r % 2 === 0;
    case 2: return c % 3 === 0;
    case 3: return (r + c) % 3 === 0;
    case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5: return ((r * c) % 2 + (r * c) % 3) === 0;
    case 6: return (((r * c) % 2 + (r * c) % 3) % 2) === 0;
    default: return (((r + c) % 2 + (r * c) % 3) % 2) === 0;
  }
}

function penalty(mat) {
  const n = mat.length;
  let score = 0;

  // Rule 1: runs of 5+ identical modules
  for (let axis = 0; axis < 2; axis += 1) {
    for (let i = 0; i < n; i += 1) {
      let run = 1;
      let prev = axis === 0 ? mat[i][0] : mat[0][i];
      for (let j = 1; j < n; j += 1) {
        const cur = axis === 0 ? mat[i][j] : mat[j][i];
        if (cur === prev) {
          run += 1;
        } else {
          if (run >= 5) score += run - 2;
          run = 1;
          prev = cur;
        }
      }
      if (run >= 5) score += run - 2;
    }
  }

  // Rule 2: 2x2 solid blocks
  for (let r = 0; r < n - 1; r += 1) {
    for (let c = 0; c < n - 1; c += 1) {
      const v = mat[r][c];
      if (mat[r][c + 1] === v && mat[r + 1][c] === v && mat[r + 1][c + 1] === v) {
        score += 3;
      }
    }
  }

  // Rule 3: finder-like 1:1:3:1:1 patterns with 4-module quiet side
  const p1 = [1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0];
  const p2 = [0, 0, 0, 0, 1, 0, 1, 1, 1, 0, 1];
  for (let axis = 0; axis < 2; axis += 1) {
    for (let i = 0; i < n; i += 1) {
      for (let j = 0; j <= n - 11; j += 1) {
        let m1 = true;
        let m2 = true;
        for (let k = 0; k < 11; k += 1) {
          const v = axis === 0 ? mat[i][j + k] : mat[j + k][i];
          if (v !== p1[k]) m1 = false;
          if (v !== p2[k]) m2 = false;
          if (!m1 && !m2) break;
        }
        if (m1 || m2) score += 40;
      }
    }
  }

  // Rule 4: dark module balance vs 50%
  let dark = 0;
  for (let r = 0; r < n; r += 1) {
    const row = mat[r];
    for (let c = 0; c < n; c += 1) dark += row[c];
  }
  const pct = (dark * 100) / (n * n);
  score += Math.floor(Math.abs(pct - 50) / 5) * 10;
  return score;
}

function utf8Bytes(str) {
  if (typeof TextEncoder !== 'undefined') {
    return Array.from(new TextEncoder().encode(String(str)));
  }
  const s = unescape(encodeURIComponent(String(str)));
  const out = new Array(s.length);
  for (let i = 0; i < s.length; i += 1) out[i] = s.charCodeAt(i);
  return out;
}

/**
 * Encodes a string into a square 0/1 QR module matrix (EC level M, Versions 1–6).
 * @param {string} text
 * @returns {number[][]}
 */
export function encodeQrMatrix(text) {
  const payload = utf8Bytes(text);
  let version = 0;
  let spec = null;
  let totalDataCw = 0;

  for (let v = 1; v <= 6; v += 1) {
    const cand = QR_SPEC_M[v];
    const dataCap = cand.blocks.reduce((acc, b) => acc + b, 0);
    // Byte mode overhead: 4 bits mode + 8 bits len = 12 bits; plus 4-bit terminator -> fits in 2 bytes overhead
    if (payload.length <= dataCap - 2) {
      version = v;
      spec = cand;
      totalDataCw = dataCap;
      break;
    }
  }
  if (!spec || version === 0) {
    throw new RangeError(`QR payload too long (${payload.length} bytes) for Versions 1-6 EC=M`);
  }

  const n = spec.size;
  const bits = [];
  const pushBits = (val, width) => {
    for (let shift = width - 1; shift >= 0; shift -= 1) {
      bits.push((val >>> shift) & 1);
    }
  };

  pushBits(0b0100, 4); // byte mode
  pushBits(payload.length, 8);
  for (const b of payload) pushBits(b, 8);

  const maxBits = totalDataCw * 8;
  pushBits(0, Math.min(4, maxBits - bits.length));
  while (bits.length % 8 !== 0) bits.push(0);

  const data = [];
  for (let i = 0; i < bits.length; i += 8) {
    let byte = 0;
    for (let k = 0; k < 8; k += 1) byte = (byte << 1) | bits[i + k];
    data.push(byte);
  }
  const pads = [0xec, 0x11];
  let pidx = 0;
  while (data.length < totalDataCw) {
    data.push(pads[pidx & 1]);
    pidx += 1;
  }

  // Split into RS blocks & interleave codewords
  const dataBlocks = [];
  const ecBlocks = [];
  let offset = 0;
  for (const bLen of spec.blocks) {
    const blk = data.slice(offset, offset + bLen);
    offset += bLen;
    dataBlocks.push(blk);
    ecBlocks.push(rsEncode(blk, spec.ecPerBlock));
  }

  const codewords = [];
  const maxDataLen = Math.max(...spec.blocks);
  for (let i = 0; i < maxDataLen; i += 1) {
    for (const blk of dataBlocks) {
      if (i < blk.length) codewords.push(blk[i]);
    }
  }
  for (let i = 0; i < spec.ecPerBlock; i += 1) {
    for (const ec of ecBlocks) {
      if (i < ec.length) codewords.push(ec[i]);
    }
  }

  // Build base matrix + reserved map
  const base = Array.from({ length: n }, () => new Array(n).fill(0));
  const reserved = Array.from({ length: n }, () => new Array(n).fill(false));

  const setFn = (r, c, val) => {
    base[r][c] = val;
    reserved[r][c] = true;
  };

  const placeFinder = (top, left) => {
    for (let dr = -1; dr <= 7; dr += 1) {
      for (let dc = -1; dc <= 7; dc += 1) {
        const r = top + dr;
        const c = left + dc;
        if (r < 0 || r >= n || c < 0 || c >= n) continue;
        if (dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6) {
          const border = dr === 0 || dr === 6 || dc === 0 || dc === 6;
          const center = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
          setFn(r, c, border || center ? 1 : 0);
        } else {
          setFn(r, c, 0);
        }
      }
    }
  };

  placeFinder(0, 0);
  placeFinder(0, n - 7);
  placeFinder(n - 7, 0);

  // Alignment patterns (skip corners overlapping finder patterns)
  for (const ar of spec.align) {
    for (const ac of spec.align) {
      if (reserved[ar][ac]) continue;
      for (let dr = -2; dr <= 2; dr += 1) {
        for (let dc = -2; dc <= 2; dc += 1) {
          const dist = Math.max(Math.abs(dr), Math.abs(dc));
          setFn(ar + dr, ac + dc, dist === 0 || dist === 2 ? 1 : 0);
        }
      }
    }
  }

  // Timing patterns
  for (let i = 8; i < n - 8; i += 1) {
    setFn(6, i, i % 2 === 0 ? 1 : 0);
    setFn(i, 6, i % 2 === 0 ? 1 : 0);
  }

  // Dark module + reserve format info strips
  setFn(n - 8, 8, 1);
  for (let i = 0; i < 9; i += 1) {
    if (i !== 6) {
      reserved[8][i] = true;
      reserved[i][8] = true;
    }
  }
  for (let i = 0; i < 8; i += 1) {
    reserved[8][n - 1 - i] = true;
    reserved[n - 1 - i][8] = true;
  }

  // Zigzag data placement (remainder bits stay 0)
  const bitStream = new Array(codewords.length * 8);
  let bsIdx = 0;
  for (const cw of codewords) {
    for (let shift = 7; shift >= 0; shift -= 1) {
      bitStream[bsIdx] = (cw >>> shift) & 1;
      bsIdx += 1;
    }
  }

  let bi = 0;
  let upward = true;
  for (let col = n - 1; col > 0; col -= 2) {
    if (col === 6) col -= 1;
    for (let step = 0; step < n; step += 1) {
      const r = upward ? n - 1 - step : step;
      for (let dc = 0; dc < 2; dc += 1) {
        const c = col - dc;
        if (!reserved[r][c]) {
          base[r][c] = bi < bitStream.length ? bitStream[bi] : 0;
          bi += 1;
        }
      }
    }
    upward = !upward;
  }

  // Format bit coordinates
  const tlCoords = [
    [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
    [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8],
  ];
  const brCoords = [
    [n - 1, 8], [n - 2, 8], [n - 3, 8], [n - 4, 8], [n - 5, 8], [n - 6, 8], [n - 7, 8],
    [8, n - 8], [8, n - 7], [8, n - 6], [8, n - 5], [8, n - 4], [8, n - 3], [8, n - 2], [8, n - 1],
  ];

  let bestMat = null;
  let bestScore = Infinity;
  for (let mask = 0; mask < 8; mask += 1) {
    const cand = base.map((row) => row.slice());
    for (let r = 0; r < n; r += 1) {
      for (let c = 0; c < n; c += 1) {
        if (!reserved[r][c] && maskBit(mask, r, c)) {
          cand[r][c] ^= 1;
        }
      }
    }
    const fmt = formatBits('M', mask);
    for (let i = 0; i < 15; i += 1) {
      const bit = (fmt >>> (14 - i)) & 1;
      cand[tlCoords[i][0]][tlCoords[i][1]] = bit;
      cand[brCoords[i][0]][brCoords[i][1]] = bit;
    }
    const sc = penalty(cand);
    if (sc < bestScore) {
      bestScore = sc;
      bestMat = cand;
    }
  }
  return bestMat;
}

/**
 * Draws a crisp pure-white-backed, integer-pixel pure-black QR onto a Canvas 2D context.
 * Returns { width, height, modulePx, modules }.
 */
export function drawQrOnContext(ctx, x, y, text, options = {}) {
  const mat = encodeQrMatrix(text);
  const n = mat.length;
  const modulePx = Math.max(1, Math.round(options.modulePx || 4));
  const quiet = Math.max(2, Math.round(options.quietModules ?? 4));
  const totalPx = (n + quiet * 2) * modulePx;
  const ox = Math.round(options.rightAlign ? x - totalPx : x);
  const oy = Math.round(y);
  const bg = options.bg || '#ffffff';
  const fg = options.fg || '#000000';

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = bg;
  ctx.fillRect(ox, oy, totalPx, totalPx);

  ctx.fillStyle = fg;
  const startX = ox + quiet * modulePx;
  const startY = oy + quiet * modulePx;
  for (let r = 0; r < n; r += 1) {
    const row = mat[r];
    const py = startY + r * modulePx;
    for (let c = 0; c < n; c += 1) {
      if (row[c]) {
        ctx.fillRect(startX + c * modulePx, py, modulePx, modulePx);
      }
    }
  }
  ctx.restore();
  return { width: totalPx, height: totalPx, modulePx, modules: n, quietModules: quiet };
}

/**
 * Sizes and renders a crisp QR code directly onto an HTMLCanvasElement.
 */
export function renderQrToCanvas(canvas, text, options = {}) {
  if (!canvas || typeof canvas.getContext !== 'function') return null;
  const mat = encodeQrMatrix(text);
  const n = mat.length;
  const modulePx = Math.max(1, Math.round(options.modulePx || 4));
  const quiet = Math.max(2, Math.round(options.quietModules ?? 4));
  const totalPx = (n + quiet * 2) * modulePx;
  canvas.width = totalPx;
  canvas.height = totalPx;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = options.bg || '#ffffff';
  ctx.fillRect(0, 0, totalPx, totalPx);
  ctx.fillStyle = options.fg || '#000000';
  const start = quiet * modulePx;
  for (let r = 0; r < n; r += 1) {
    const row = mat[r];
    const py = start + r * modulePx;
    for (let c = 0; c < n; c += 1) {
      if (row[c]) {
        ctx.fillRect(start + c * modulePx, py, modulePx, modulePx);
      }
    }
  }
  return { width: totalPx, height: totalPx, modulePx, modules: n, quietModules: quiet };
}
