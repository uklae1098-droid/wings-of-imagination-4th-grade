// Pure offline QR Code SVG generator (ISO/IEC 18004, Byte mode, ECC Level L, Versions 1-6)
(function (global) {
  const EXP = new Uint8Array(512);
  const LOG = new Uint8Array(256);
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];

  function gfMul(a, b) {
    if (a === 0 || b === 0) return 0;
    return EXP[LOG[a] + LOG[b]];
  }

  function rsGenerator(degree) {
    let poly = [1];
    for (let i = 0; i < degree; i++) {
      const next = new Array(poly.length + 1).fill(0);
      const factor = EXP[i];
      for (let j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], factor);
      }
      poly = next;
    }
    return poly;
  }

  function rsRemainder(data, ecCount) {
    const gen = rsGenerator(ecCount);
    const res = new Array(ecCount).fill(0);
    for (let i = 0; i < data.length; i++) {
      const factor = data[i] ^ res[0];
      res.shift();
      res.push(0);
      if (factor !== 0) {
        for (let j = 0; j < ecCount; j++) {
          res[j] ^= gfMul(gen[j + 1], factor);
        }
      }
    }
    return res;
  }

  // Version configs for ECC Level L (single block for V1-V5, 2 blocks for V6)
  const VERSIONS = [
    null,
    { size: 21, dataCw: 19, ecPerBlock: 7, blocks: 1, align: [] },
    { size: 25, dataCw: 34, ecPerBlock: 10, blocks: 1, align: [6, 18] },
    { size: 29, dataCw: 55, ecPerBlock: 15, blocks: 1, align: [6, 22] },
    { size: 33, dataCw: 80, ecPerBlock: 20, blocks: 1, align: [6, 26] },
    { size: 37, dataCw: 108, ecPerBlock: 26, blocks: 1, align: [6, 30] },
    { size: 41, dataCw: 136, ecPerBlock: 18, blocks: 2, align: [6, 34] }
  ];

  function encodeUtf8(str) {
    const bytes = [];
    for (let i = 0; i < str.length; i++) {
      let c = str.charCodeAt(i);
      if (c < 0x80) bytes.push(c);
      else if (c < 0x800) {
        bytes.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
      } else {
        bytes.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
      }
    }
    return bytes;
  }

  function makeFormatBits(mask) {
    // ECC L = 01
    const data = (0b01 << 3) | mask;
    let rem = data << 10;
    for (let i = 14; i >= 10; i--) {
      if ((rem >> i) & 1) rem ^= 0x537 << (i - 10);
    }
    return ((data << 10) | rem) ^ 0x5412;
  }

  function buildCodewords(bytes, cfg) {
    const bits = [];
    const pushBits = (val, len) => {
      for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
    };
    pushBits(0b0100, 4); // Byte mode
    pushBits(bytes.length, 8);
    for (const b of bytes) pushBits(b, 8);

    const maxBits = cfg.dataCw * 8;
    const term = Math.min(4, maxBits - bits.length);
    for (let i = 0; i < term; i++) bits.push(0);
    while (bits.length % 8 !== 0) bits.push(0);

    const dataCw = [];
    for (let i = 0; i < bits.length; i += 8) {
      let v = 0;
      for (let j = 0; j < 8; j++) v = (v << 1) | bits[i + j];
      dataCw.push(v);
    }
    const pads = [0xec, 0x11];
    let p = 0;
    while (dataCw.length < cfg.dataCw) dataCw.push(pads[p++ % 2]);

    if (cfg.blocks === 1) {
      return dataCw.concat(rsRemainder(dataCw, cfg.ecPerBlock));
    }
    const blockLen = cfg.dataCw / cfg.blocks;
    const dataBlocks = [];
    const ecBlocks = [];
    for (let b = 0; b < cfg.blocks; b++) {
      const slice = dataCw.slice(b * blockLen, (b + 1) * blockLen);
      dataBlocks.push(slice);
      ecBlocks.push(rsRemainder(slice, cfg.ecPerBlock));
    }
    const out = [];
    for (let i = 0; i < blockLen; i++) {
      for (let b = 0; b < cfg.blocks; b++) out.push(dataBlocks[b][i]);
    }
    for (let i = 0; i < cfg.ecPerBlock; i++) {
      for (let b = 0; b < cfg.blocks; b++) out.push(ecBlocks[b][i]);
    }
    return out;
  }

  function createMatrix(version, text) {
    const cfg = VERSIONS[version];
    const size = cfg.size;
    const mat = Array.from({ length: size }, () => new Int8Array(size).fill(-1));
    const isFunc = Array.from({ length: size }, () => new Uint8Array(size));

    const setFunc = (r, c, dark) => {
      if (r < 0 || r >= size || c < 0 || c >= size) return;
      mat[r][c] = dark ? 1 : 0;
      isFunc[r][c] = 1;
    };

    const drawFinder = (tr, tc) => {
      for (let r = -1; r <= 7; r++) {
        for (let c = -1; c <= 7; c++) {
          const rr = tr + r, cc = tc + c;
          if (rr < 0 || rr >= size || cc < 0 || cc >= size) continue;
          const inside = r >= 0 && r <= 6 && c >= 0 && c <= 6;
          const dark = inside && (
            r === 0 || r === 6 || c === 0 || c === 6 ||
            (r >= 2 && r <= 4 && c >= 2 && c <= 4)
          );
          setFunc(rr, cc, dark);
        }
      }
    };

    drawFinder(0, 0);
    drawFinder(0, size - 7);
    drawFinder(size - 7, 0);

    // Timing patterns
    for (let i = 8; i < size - 8; i++) {
      setFunc(6, i, i % 2 === 0);
      setFunc(i, 6, i % 2 === 0);
    }

    // Alignment patterns
    for (const r of cfg.align) {
      for (const c of cfg.align) {
        if (isFunc[r][c]) continue;
        for (let dr = -2; dr <= 2; dr++) {
          for (let dc = -2; dc <= 2; dc++) {
            const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
            setFunc(r + dr, c + dc, dark);
          }
        }
      }
    }

    // Reserve format areas + dark module
    for (let i = 0; i <= 8; i++) {
      if (i !== 6) {
        setFunc(8, i, false);
        setFunc(i, 8, false);
      }
    }
    for (let i = 0; i < 8; i++) {
      setFunc(8, size - 1 - i, false);
      setFunc(size - 1 - i, 8, false);
    }
    setFunc(4 * version + 9, 8, true);

    // Place data bits
    const bytes = encodeUtf8(text);
    const codewords = buildCodewords(bytes, cfg);
    const bitStream = [];
    for (const cw of codewords) {
      for (let i = 7; i >= 0; i--) bitStream.push((cw >> i) & 1);
    }

    let bitIdx = 0;
    let upward = true;
    for (let col = size - 1; col >= 1; col -= 2) {
      if (col === 6) col = 5;
      for (let step = 0; step < size; step++) {
        const r = upward ? (size - 1 - step) : step;
        for (let k = 0; k < 2; k++) {
          const c = col - k;
          if (!isFunc[r][c]) {
            mat[r][c] = bitIdx < bitStream.length ? bitStream[bitIdx++] : 0;
          }
        }
      }
      upward = !upward;
    }

    // Pick best mask (0..7)
    const maskFns = [
      (r, c) => (r + c) % 2 === 0,
      (r, c) => r % 2 === 0,
      (r, c) => c % 3 === 0,
      (r, c) => (r + c) % 3 === 0,
      (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
      (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
      (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
      (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0
    ];

    let bestMask = 0;
    let bestScore = Infinity;
    let bestMat = null;

    for (let m = 0; m < 8; m++) {
      const cand = mat.map(row => new Int8Array(row));
      const fn = maskFns[m];
      for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
          if (!isFunc[r][c] && fn(r, c)) cand[r][c] ^= 1;
        }
      }
      const fmt = makeFormatBits(m);
      const putFmt = (idx, r, c) => { cand[r][c] = (fmt >> idx) & 1; };
      for (let i = 0; i <= 5; i++) putFmt(14 - i, 8, i);
      putFmt(8, 8, 7);
      putFmt(7, 8, 8);
      putFmt(6, 7, 8);
      for (let i = 0; i <= 5; i++) putFmt(5 - i, 5 - i, 8);
      for (let i = 0; i < 8; i++) putFmt(i, 8, size - 1 - i);
      for (let i = 0; i < 7; i++) putFmt(14 - i, size - 1 - i, 8);

      // Simple penalty score (runs + 2x2 blocks + balance)
      let penalty = 0;
      let darkCount = 0;
      for (let r = 0; r < size; r++) {
        let run = 1;
        for (let c = 0; c < size; c++) {
          if (cand[r][c]) darkCount++;
          if (c > 0 && cand[r][c] === cand[r][c - 1]) {
            run++;
            if (run === 5) penalty += 3;
            else if (run > 5) penalty += 1;
          } else run = 1;
          if (r > 0 && c > 0 &&
              cand[r][c] === cand[r - 1][c] &&
              cand[r][c] === cand[r][c - 1] &&
              cand[r][c] === cand[r - 1][c - 1]) {
            penalty += 3;
          }
        }
      }
      const pct = Math.abs((darkCount * 100) / (size * size) - 50);
      penalty += Math.floor(pct / 5) * 10;

      if (penalty < bestScore) {
        bestScore = penalty;
        bestMask = m;
        bestMat = cand;
      }
    }
    return bestMat;
  }

  function renderQrSvg(text, pxSize) {
    const bytes = encodeUtf8(text);
    let version = 1;
    for (let v = 1; v < VERSIONS.length; v++) {
      if (bytes.length + 2 <= VERSIONS[v].dataCw) {
        version = v;
        break;
      }
    }
    const mat = createMatrix(version, text);
    const n = mat.length;
    const quiet = 3;
    const dim = n + quiet * 2;
    let rects = '';
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (mat[r][c] === 1) {
          rects += `<rect x="${c + quiet}" y="${r + quiet}" width="1" height="1"/>`;
        }
      }
    }
    const s = pxSize || 200;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${dim} ${dim}" width="${s}" height="${s}" shape-rendering="crispEdges"><rect width="${dim}" height="${dim}" fill="#ffffff"/><g fill="#0f172a">${rects}</g></svg>`;
  }

  global.WingsQR = { renderSvg: renderQrSvg };
})(window);
