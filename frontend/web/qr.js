// Pure self-contained ISO/IEC 18004 QR Code (Byte Mode, Error Correction Level L, Versions 1-10)
// Renders crisp scannable inline SVG with zero external dependencies or CSP violations.
(function attachQr(global) {
  const GF_EXP = new Uint8Array(512);
  const GF_LOG = new Uint8Array(256);
  let x = 1;
  for (let i = 0; i < 255; i += 1) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i += 1) GF_EXP[i] = GF_EXP[i - 255];

  const gfMul = (a, b) => (a === 0 || b === 0 ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]]);

  function rsGenerator(degree) {
    let poly = [1];
    for (let i = 0; i < degree; i += 1) {
      const next = new Array(poly.length + 1).fill(0);
      for (let j = 0; j < poly.length; j += 1) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], GF_EXP[i]);
      }
      poly = next;
    }
    return poly;
  }

  function rsRemainder(data, ecCount) {
    const gen = rsGenerator(ecCount);
    const res = new Uint8Array(ecCount);
    for (let i = 0; i < data.length; i += 1) {
      const factor = data[i] ^ res[0];
      res.copyWithin(0, 1);
      res[ecCount - 1] = 0;
      if (factor !== 0) {
        for (let j = 0; j < ecCount; j += 1) res[j] ^= gfMul(gen[j + 1], factor);
      }
    }
    return res;
  }

  // [version, totalDataCodewords, ecPerBlock, [[blockCount, dataPerBlock]...], alignmentCenters]
  const VERSIONS_L = [
    null,
    [1, 19, 7, [[1, 19]], []],
    [2, 34, 10, [[1, 34]], [6, 18]],
    [3, 55, 15, [[1, 55]], [6, 22]],
    [4, 80, 20, [[1, 80]], [6, 26]],
    [5, 108, 26, [[1, 108]], [6, 30]],
    [6, 136, 18, [[2, 68]], [6, 34]],
    [7, 156, 20, [[2, 78]], [6, 22, 38]],
    [8, 194, 24, [[2, 97]], [6, 24, 42]],
    [9, 232, 30, [[2, 116]], [6, 26, 46]],
    [10, 274, 18, [[2, 68], [2, 69]], [6, 28, 50]],
  ];

  // Format bits for EC Level L (01) and Mask 0..7 (pre-masked with 0x5412)
  const FORMAT_BITS_L = [0x77c4, 0x72f3, 0x7daa, 0x789d, 0x662f, 0x6318, 0x6c41, 0x6976];
  const VERSION_BITS = { 7: 0x07c94, 8: 0x085bc, 9: 0x09a99, 10: 0x0a4d3 };

  function encodeQR(text) {
    const bytes = new TextEncoder().encode(text);
    let spec = null;
    for (let v = 1; v < VERSIONS_L.length; v += 1) {
      const cap = VERSIONS_L[v][1] - (v >= 10 ? 3 : 2);
      if (bytes.length <= cap) { spec = VERSIONS_L[v]; break; }
    }
    if (!spec) throw new Error('QR payload too large');

    const [version, totalData, ecPerBlock, groups, align] = spec;
    const size = version * 4 + 17;

    // Bit buffer: mode 0100 (byte), length (8 or 16 bits), payload, terminator, pad
    const bits = [];
    const pushBits = (val, len) => { for (let i = len - 1; i >= 0; i -= 1) bits.push((val >>> i) & 1); };
    pushBits(0b0100, 4);
    pushBits(bytes.length, version >= 10 ? 16 : 8);
    bytes.forEach((b) => pushBits(b, 8));
    for (let i = 0; i < 4 && bits.length < totalData * 8; i += 1) bits.push(0);
    while (bits.length % 8 !== 0) bits.push(0);
    const dataCw = [];
    for (let i = 0; i < bits.length; i += 8) {
      let byte = 0;
      for (let b = 0; b < 8; b += 1) byte = (byte << 1) | bits[i + b];
      dataCw.push(byte);
    }
    const pads = [0xec, 0x11];
    let padIdx = 0;
    while (dataCw.length < totalData) { dataCw.push(pads[padIdx % 2]); padIdx += 1; }

    // Split into blocks & interleave data + EC
    const dataBlocks = [];
    const ecBlocks = [];
    let offset = 0;
    for (const [count, len] of groups) {
      for (let i = 0; i < count; i += 1) {
        const block = dataCw.slice(offset, offset + len);
        offset += len;
        dataBlocks.push(block);
        ecBlocks.push(rsRemainder(block, ecPerBlock));
      }
    }
    const codewords = [];
    const maxDataLen = Math.max(...dataBlocks.map((b) => b.length));
    for (let i = 0; i < maxDataLen; i += 1) {
      for (const b of dataBlocks) if (i < b.length) codewords.push(b[i]);
    }
    for (let i = 0; i < ecPerBlock; i += 1) {
      for (const e of ecBlocks) codewords.push(e[i]);
    }

    const mat = Array.from({ length: size }, () => new Int8Array(size));
    const isFunc = Array.from({ length: size }, () => new Uint8Array(size));
    const setFunc = (r, c, dark) => { mat[r][c] = dark ? 1 : 0; isFunc[r][c] = 1; };

    const drawFinder = (r0, c0) => {
      for (let dr = -1; dr <= 7; dr += 1) {
        for (let dc = -1; dc <= 7; dc += 1) {
          const r = r0 + dr;
          const c = c0 + dc;
          if (r < 0 || r >= size || c < 0 || c >= size) continue;
          const dist = Math.max(Math.abs(dr - 3), Math.abs(dc - 3));
          setFunc(r, c, dist !== 2 && dist !== 4);
        }
      }
    };
    drawFinder(0, 0);
    drawFinder(0, size - 7);
    drawFinder(size - 7, 0);

    for (let i = 8; i < size - 8; i += 1) {
      setFunc(6, i, i % 2 === 0);
      setFunc(i, 6, i % 2 === 0);
    }

    for (const r of align) {
      for (const c of align) {
        if (isFunc[r][c]) continue;
        for (let dr = -2; dr <= 2; dr += 1) {
          for (let dc = -2; dc <= 2; dc += 1) {
            setFunc(r + dr, c + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1);
          }
        }
      }
    }

    // Reserve format & version areas
    for (let i = 0; i < 9; i += 1) {
      if (i !== 6) { setFunc(8, i, false); setFunc(i, 8, false); }
    }
    for (let i = 0; i < 8; i += 1) {
      setFunc(8, size - 1 - i, false);
      setFunc(size - 1 - i, 8, false);
    }
    setFunc(size - 8, 8, true);

    if (VERSION_BITS[version]) {
      const vb = VERSION_BITS[version];
      for (let i = 0; i < 18; i += 1) {
        const bit = Boolean((vb >>> i) & 1);
        const a = size - 11 + (i % 3);
        const b = Math.floor(i / 3);
        setFunc(a, b, bit);
        setFunc(b, a, bit);
      }
    }

    // Place data bits zig-zag with mask 0 ((r + c) % 2 === 0)
    const maskId = 0;
    let bitIndex = 0;
    const totalBits = codewords.length * 8;
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      const upward = ((right + 1) & 2) === 0;
      for (let vert = 0; vert < size; vert += 1) {
        const r = upward ? size - 1 - vert : vert;
        for (let j = 0; j < 2; j += 1) {
          const c = right - j;
          if (isFunc[r][c]) continue;
          let dark = false;
          if (bitIndex < totalBits) {
            dark = Boolean((codewords[bitIndex >>> 3] >>> (7 - (bitIndex & 7))) & 1);
            bitIndex += 1;
          }
          if ((r + c) % 2 === 0) dark = !dark;
          mat[r][c] = dark ? 1 : 0;
        }
      }
    }

    // Draw format bits for EC Level L, mask 0
    const fb = FORMAT_BITS_L[maskId];
    for (let i = 0; i <= 5; i += 1) setFunc(8, i, Boolean((fb >>> i) & 1));
    setFunc(8, 7, Boolean((fb >>> 6) & 1));
    setFunc(8, 8, Boolean((fb >>> 7) & 1));
    setFunc(7, 8, Boolean((fb >>> 8) & 1));
    for (let i = 9; i < 15; i += 1) setFunc(14 - i, 8, Boolean((fb >>> i) & 1));
    for (let i = 0; i < 8; i += 1) setFunc(size - 1 - i, 8, Boolean((fb >>> i) & 1));
    for (let i = 8; i < 15; i += 1) setFunc(8, size - 15 + i, Boolean((fb >>> i) & 1));

    return { size, mat };
  }

  function renderQrSvg(text, px = 200) {
    const { size, mat } = encodeQR(text);
    const border = 3;
    const total = size + border * 2;
    const rects = [];
    for (let r = 0; r < size; r += 1) {
      for (let c = 0; c < size; c += 1) {
        if (mat[r][c]) rects.push(`<rect x="${c + border}" y="${r + border}" width="1" height="1"/>`);
      }
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${px}" height="${px}" shape-rendering="crispEdges" role="img" aria-label="MyNAS QR pairing code"><rect width="${total}" height="${total}" fill="#ffffff"/><g fill="#162235">${rects.join('')}</g></svg>`;
  }

  global.MyNasQR = { renderQrSvg };
})(window);
