// ConvertHive utility tools — pure JS, no dependencies, no DOM access at
// import time (safe in Node, SSR and the browser).
//
// Contents: QR code encoder (byte mode, versions 1-10, EC levels L/M/Q/H),
// unit conversion, currency conversion (static fallback + live fetch),
// password generation/strength, word counting, JSON tools, Base64 (UTF-8
// safe), colour conversion, slugify and case conversion.

/* ================================================================== */
/* QR codes                                                            */
/* ================================================================== */

// Error-correction parameters per version (1-10), indexed [level][version-1].
// Values are the standard QR table entries (ISO/IEC 18004): EC codewords
// per block and number of EC blocks.
const QR_EC = {
  L: { formatBits: 1, eccPerBlock: [7, 10, 15, 20, 26, 18, 20, 24, 30, 18], numBlocks: [1, 1, 1, 1, 1, 2, 2, 2, 2, 4] },
  M: { formatBits: 0, eccPerBlock: [10, 16, 26, 18, 24, 16, 18, 22, 22, 26], numBlocks: [1, 1, 1, 2, 2, 4, 4, 4, 5, 5] },
  Q: { formatBits: 3, eccPerBlock: [13, 22, 18, 26, 18, 24, 18, 22, 20, 24], numBlocks: [1, 1, 2, 2, 4, 4, 6, 6, 8, 8] },
  H: { formatBits: 2, eccPerBlock: [17, 28, 22, 16, 22, 28, 26, 26, 24, 28], numBlocks: [1, 1, 2, 4, 4, 4, 5, 6, 8, 8] },
};
const QR_MAX_VERSION = 10;
const QR_ALIGNMENT = {
  2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30], 6: [6, 34],
  7: [6, 22, 38], 8: [6, 24, 42], 9: [6, 26, 46], 10: [6, 28, 50],
};

// Total number of data modules (bits) in a QR symbol of the given version,
// including remainder bits. Standard formula.
function qrNumRawDataModules(ver) {
  let result = (16 * ver + 128) * ver + 64;
  if (ver >= 2) {
    const numAlign = Math.floor(ver / 7) + 2;
    result -= (25 * numAlign - 10) * numAlign - 55;
    if (ver >= 7) result -= 36;
  }
  return result;
}

function qrDataCapacityBits(ver, level) {
  const totalCodewords = Math.floor(qrNumRawDataModules(ver) / 8);
  const ec = QR_EC[level];
  const dataCodewords = totalCodewords - ec.eccPerBlock[ver - 1] * ec.numBlocks[ver - 1];
  return dataCodewords * 8;
}

// GF(256) multiplication modulo the primitive polynomial x^8+x^4+x^3+x^2+1.
function gfMultiply(x, y) {
  let z = 0;
  for (let i = 7; i >= 0; i--) {
    z = (z << 1) ^ ((z >>> 7) * 0x11d);
    if (((y >>> i) & 1) !== 0) z ^= x;
  }
  return z;
}

function reedSolomonDivisor(degree) {
  const result = new Array(degree).fill(0);
  result[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < result.length; j++) {
      result[j] = gfMultiply(result[j], root);
      if (j + 1 < result.length) result[j] ^= result[j + 1];
    }
    root = gfMultiply(root, 0x02);
  }
  return result;
}

function reedSolomonRemainder(data, divisor) {
  const result = new Array(divisor.length).fill(0);
  for (const b of data) {
    const factor = b ^ result.shift();
    result.push(0);
    for (let i = 0; i < result.length; i++) {
      result[i] ^= gfMultiply(divisor[i], factor);
    }
  }
  return result;
}

// Encode text as byte-mode data codewords for the given version/level,
// then split into blocks, add EC, and interleave.
function qrEncodeCodewords(bytes, ver, level) {
  const capacityBits = qrDataCapacityBits(ver, level);
  const bits = [];
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
  };
  pushBits(0b0100, 4); // byte mode
  pushBits(bytes.length, ver <= 9 ? 8 : 16);
  for (const b of bytes) pushBits(b, 8);

  // Terminator and padding to a byte boundary, then pad bytes 0xEC/0x11.
  pushBits(0, Math.min(4, capacityBits - bits.length));
  pushBits(0, (8 - (bits.length % 8)) % 8);
  for (let pad = 0xec; bits.length < capacityBits; pad ^= 0xec ^ 0x11) {
    pushBits(pad, 8);
  }

  const dataCodewords = [];
  for (let i = 0; i < bits.length; i += 8) {
    let byte = 0;
    for (let j = 0; j < 8; j++) byte = (byte << 1) | bits[i + j];
    dataCodewords.push(byte);
  }

  // Split into blocks (short blocks first), compute EC per block, interleave.
  const ec = QR_EC[level];
  const eccLen = ec.eccPerBlock[ver - 1];
  const numBlocks = ec.numBlocks[ver - 1];
  const totalCodewords = Math.floor(qrNumRawDataModules(ver) / 8);
  const numShortBlocks = numBlocks - (totalCodewords % numBlocks);
  const shortBlockLen = Math.floor(totalCodewords / numBlocks);
  const divisor = reedSolomonDivisor(eccLen);
  const blocks = [];
  let k = 0;
  for (let i = 0; i < numBlocks; i++) {
    const datLen = shortBlockLen - eccLen + (i >= numShortBlocks ? 1 : 0);
    const dat = dataCodewords.slice(k, k + datLen);
    k += datLen;
    blocks.push({ dat, ecc: reedSolomonRemainder(dat, divisor) });
  }
  // Interleave data codewords block-by-block, then EC codewords the same way.
  const result = [];
  const maxDatLen = Math.max(...blocks.map((b) => b.dat.length));
  for (let i = 0; i < maxDatLen; i++) {
    for (const block of blocks) {
      if (i < block.dat.length) result.push(block.dat[i]);
    }
  }
  for (let i = 0; i < eccLen; i++) {
    for (const block of blocks) result.push(block.ecc[i]);
  }
  return result;
}

function qrGetBit(x, i) {
  return ((x >>> i) & 1) !== 0;
}

/**
 * Encode text as a QR code.
 * @param {string} text
 * @param {{errorCorrection?: 'L'|'M'|'Q'|'H'}} [options]
 * @returns {{size:number, modules:boolean[][], version:number,
 *            errorCorrection:string, mask:number}}
 *   modules[y][x] is true for a dark module. No quiet zone is included.
 */
export function qrMatrix(text, { errorCorrection = "M" } = {}) {
  const level = String(errorCorrection).toUpperCase();
  if (!QR_EC[level]) {
    throw new Error(`Invalid error correction level "${errorCorrection}" (use L, M, Q or H)`);
  }
  const bytes = Array.from(new TextEncoder().encode(String(text)));

  let version = 0;
  for (let ver = 1; ver <= QR_MAX_VERSION; ver++) {
    const countBits = ver <= 9 ? 8 : 16;
    if (4 + countBits + bytes.length * 8 <= qrDataCapacityBits(ver, level)) {
      version = ver;
      break;
    }
  }
  if (version === 0) {
    const maxBytes = Math.floor((qrDataCapacityBits(QR_MAX_VERSION, level) - 20) / 8);
    throw new Error(
      `Text is too long for a QR code at error correction level ${level} ` +
      `(${bytes.length} bytes; maximum ${maxBytes} bytes at version ${QR_MAX_VERSION})`
    );
  }

  const size = version * 4 + 17;
  const modules = Array.from({ length: size }, () => new Array(size).fill(false));
  const isFunction = Array.from({ length: size }, () => new Array(size).fill(false));
  const setFunction = (x, y, dark) => {
    if (x >= 0 && x < size && y >= 0 && y < size) {
      modules[y][x] = dark;
      isFunction[y][x] = true;
    }
  };

  // Timing patterns (finders drawn over them afterwards).
  for (let i = 0; i < size; i++) {
    setFunction(6, i, i % 2 === 0);
    setFunction(i, 6, i % 2 === 0);
  }
  // Finder patterns with separators.
  const drawFinder = (cx, cy) => {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const dist = Math.max(Math.abs(dx), Math.abs(dy));
        setFunction(cx + dx, cy + dy, dist !== 2 && dist !== 4);
      }
    }
  };
  drawFinder(3, 3);
  drawFinder(size - 4, 3);
  drawFinder(3, size - 4);
  // Alignment patterns.
  const align = QR_ALIGNMENT[version] || [];
  for (let i = 0; i < align.length; i++) {
    for (let j = 0; j < align.length; j++) {
      const skip = (i === 0 && j === 0) ||
        (i === 0 && j === align.length - 1) ||
        (i === align.length - 1 && j === 0);
      if (skip) continue;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          setFunction(align[j] + dx, align[i] + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
        }
      }
    }
  }

  const drawFormatBits = (mask) => {
    const data = (QR_EC[level].formatBits << 3) | mask;
    let rem = data;
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    const bits = ((data << 10) | rem) ^ 0x5412;
    for (let i = 0; i <= 5; i++) setFunction(8, i, qrGetBit(bits, i));
    setFunction(8, 7, qrGetBit(bits, 6));
    setFunction(8, 8, qrGetBit(bits, 7));
    setFunction(7, 8, qrGetBit(bits, 8));
    for (let i = 9; i < 15; i++) setFunction(14 - i, 8, qrGetBit(bits, i));
    for (let i = 0; i < 8; i++) setFunction(size - 1 - i, 8, qrGetBit(bits, i));
    for (let i = 8; i < 15; i++) setFunction(8, size - 15 + i, qrGetBit(bits, i));
    setFunction(8, size - 8, true); // dark module
  };
  drawFormatBits(0); // reserve format modules before placing data

  // Version information (versions >= 7).
  if (version >= 7) {
    let rem = version;
    for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
    const bits = (version << 12) | rem;
    for (let i = 0; i < 18; i++) {
      const bit = qrGetBit(bits, i);
      setFunction(size - 11 + (i % 3), Math.floor(i / 3), bit);
      setFunction(Math.floor(i / 3), size - 11 + (i % 3), bit);
    }
  }

  // Place data bits in the zigzag, leaving remainder bits as 0.
  const codewords = qrEncodeCodewords(bytes, version, level);
  let bitIndex = 0;
  const totalBits = codewords.length * 8;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5; // skip the vertical timing column
    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const upward = ((right + 1) & 2) === 0;
        const y = upward ? size - 1 - vert : vert;
        if (!isFunction[y][x]) {
          modules[y][x] = bitIndex < totalBits &&
            qrGetBit(codewords[Math.floor(bitIndex / 8)], 7 - (bitIndex % 8));
          bitIndex++;
        }
      }
    }
  }

  // Try every mask, keep the one with the lowest penalty score.
  const maskCondition = (mask, x, y) => {
    switch (mask) {
      case 0: return (x + y) % 2 === 0;
      case 1: return y % 2 === 0;
      case 2: return x % 3 === 0;
      case 3: return (x + y) % 3 === 0;
      case 4: return (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0;
      case 5: { const p = x * y; return (p % 2) + (p % 3) === 0; }
      case 6: { const p = x * y; return ((p % 2) + (p % 3)) % 2 === 0; }
      case 7: return (((x + y) % 2) + ((x * y) % 3)) % 2 === 0;
      default: return false;
    }
  };
  const applyMask = (mask) => {
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (!isFunction[y][x] && maskCondition(mask, x, y)) {
          modules[y][x] = !modules[y][x];
        }
      }
    }
  };

  let bestMask = 0;
  let bestPenalty = Infinity;
  for (let mask = 0; mask < 8; mask++) {
    applyMask(mask);
    drawFormatBits(mask);
    const penalty = qrPenalty(modules, size);
    if (penalty < bestPenalty) {
      bestPenalty = penalty;
      bestMask = mask;
    }
    applyMask(mask); // undo
  }
  applyMask(bestMask);
  drawFormatBits(bestMask);

  return { size, modules, version, errorCorrection: level, mask: bestMask };
}

// QR mask penalty evaluation (ISO/IEC 18004 rules 1-4).
function qrPenalty(modules, size) {
  let penalty = 0;
  const linePenalty = (line) => {
    let p = 0;
    // Rule 1: runs of >= 5 same-colour modules.
    let runColour = line[0];
    let runLen = 1;
    for (let i = 1; i <= size; i++) {
      if (i < size && line[i] === runColour) {
        runLen++;
      } else {
        if (runLen >= 5) p += 3 + (runLen - 5);
        if (i < size) { runColour = line[i]; runLen = 1; }
      }
    }
    // Rule 3: finder-like pattern with a 4-module light run on either side.
    for (let i = 0; i + 11 <= size; i++) {
      let a = true; // 10111010000
      let b = true; // 00001011101
      for (let j = 0; j < 11; j++) {
        const bit = line[i + j] ? 1 : 0;
        if (bit !== [1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0][j]) a = false;
        if (bit !== [0, 0, 0, 0, 1, 0, 1, 1, 1, 0, 1][j]) b = false;
      }
      if (a || b) p += 40;
    }
    return p;
  };
  for (let y = 0; y < size; y++) penalty += linePenalty(modules[y]);
  for (let x = 0; x < size; x++) {
    penalty += linePenalty(modules.map((row) => row[x]));
  }
  // Rule 2: 2x2 blocks of the same colour.
  for (let y = 0; y < size - 1; y++) {
    for (let x = 0; x < size - 1; x++) {
      const c = modules[y][x];
      if (c === modules[y][x + 1] && c === modules[y + 1][x] && c === modules[y + 1][x + 1]) {
        penalty += 3;
      }
    }
  }
  // Rule 4: proportion of dark modules deviating from 50%.
  let dark = 0;
  for (const row of modules) for (const cell of row) if (cell) dark++;
  const total = size * size;
  const k = Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1;
  penalty += Math.max(0, k) * 10;
  return penalty;
}

/**
 * Render text as a QR code SVG string.
 * @param {string} text
 * @param {{scale?:number, margin?:number, fg?:string, bg?:string,
 *          errorCorrection?:'L'|'M'|'Q'|'H'}} [options]
 *   scale = pixels per module, margin = quiet-zone width in modules.
 */
export function qrSvg(text, { scale = 8, margin = 4, fg = "#000000", bg = "#ffffff", errorCorrection = "M" } = {}) {
  const { size, modules } = qrMatrix(text, { errorCorrection });
  const dim = size + margin * 2;
  let path = "";
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (modules[y][x]) path += `M${x + margin} ${y + margin}h1v1h-1z`;
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${dim * scale}" height="${dim * scale}" ` +
    `viewBox="0 0 ${dim} ${dim}" shape-rendering="crispEdges" role="img" aria-label="QR code">` +
    `<rect width="${dim}" height="${dim}" fill="${bg}"/>` +
    `<path d="${path}" fill="${fg}"/></svg>`;
}

/* ================================================================== */
/* Unit conversion                                                     */
/* ================================================================== */

function linearUnit(label, factor) {
  return {
    label,
    factor,
    toBase: (v) => v * factor,
    fromBase: (v) => v / factor,
  };
}

// Each category converts through a base unit. Linear units carry a `factor`
// (value_in_base = value * factor); temperature is affine and only carries
// toBase/fromBase. Every unit has toBase/fromBase either way.
export const UNIT_CATEGORIES = {
  length: {
    label: "Length",
    base: "m",
    units: {
      mm: linearUnit("Millimetres (mm)", 0.001),
      cm: linearUnit("Centimetres (cm)", 0.01),
      m: linearUnit("Metres (m)", 1),
      km: linearUnit("Kilometres (km)", 1000),
      in: linearUnit("Inches (in)", 0.0254),
      ft: linearUnit("Feet (ft)", 0.3048),
      yd: linearUnit("Yards (yd)", 0.9144),
      mi: linearUnit("Miles (mi)", 1609.344),
      nmi: linearUnit("Nautical miles (nmi)", 1852),
    },
  },
  mass: {
    label: "Mass / Weight",
    base: "kg",
    units: {
      mg: linearUnit("Milligrams (mg)", 0.000001),
      g: linearUnit("Grams (g)", 0.001),
      kg: linearUnit("Kilograms (kg)", 1),
      t: linearUnit("Tonnes (t)", 1000),
      oz: linearUnit("Ounces (oz)", 0.028349523125),
      lb: linearUnit("Pounds (lb)", 0.45359237),
      st: linearUnit("Stone (st)", 6.35029318),
    },
  },
  temperature: {
    label: "Temperature",
    base: "c",
    units: {
      c: { label: "Celsius (°C)", toBase: (v) => v, fromBase: (v) => v },
      f: { label: "Fahrenheit (°F)", toBase: (v) => (v - 32) * 5 / 9, fromBase: (v) => v * 9 / 5 + 32 },
      k: { label: "Kelvin (K)", toBase: (v) => v - 273.15, fromBase: (v) => v + 273.15 },
    },
  },
  volume: {
    label: "Volume",
    base: "l",
    units: {
      ml: linearUnit("Millilitres (ml)", 0.001),
      l: linearUnit("Litres (L)", 1),
      m3: linearUnit("Cubic metres (m³)", 1000),
      tsp: linearUnit("Teaspoons (tsp)", 0.00492892159375),
      tbsp: linearUnit("Tablespoons (tbsp)", 0.01478676478125),
      cup: linearUnit("Cups (US)", 0.2365882365),
      floz: linearUnit("Fluid ounces (US fl oz)", 0.0295735295625),
      pint: linearUnit("Pints (US pt)", 0.473176473),
      gal: linearUnit("Gallons (US gal)", 3.785411784),
    },
  },
  area: {
    label: "Area",
    base: "m2",
    units: {
      cm2: linearUnit("Square centimetres (cm²)", 0.0001),
      m2: linearUnit("Square metres (m²)", 1),
      ha: linearUnit("Hectares (ha)", 10000),
      km2: linearUnit("Square kilometres (km²)", 1000000),
      in2: linearUnit("Square inches (in²)", 0.00064516),
      ft2: linearUnit("Square feet (ft²)", 0.09290304),
      yd2: linearUnit("Square yards (yd²)", 0.83612736),
      acre: linearUnit("Acres", 4046.8564224),
      mi2: linearUnit("Square miles (mi²)", 2589988.110336),
    },
  },
  speed: {
    label: "Speed",
    base: "ms",
    units: {
      ms: linearUnit("Metres per second (m/s)", 1),
      kmh: linearUnit("Kilometres per hour (km/h)", 1 / 3.6),
      mph: linearUnit("Miles per hour (mph)", 0.44704),
      kn: linearUnit("Knots (kn)", 1852 / 3600),
      fts: linearUnit("Feet per second (ft/s)", 0.3048),
    },
  },
  data: {
    label: "Data Storage",
    base: "B",
    units: {
      bit: linearUnit("Bits (bit)", 0.125),
      B: linearUnit("Bytes (B)", 1),
      KB: linearUnit("Kilobytes (KB)", 1e3),
      MB: linearUnit("Megabytes (MB)", 1e6),
      GB: linearUnit("Gigabytes (GB)", 1e9),
      TB: linearUnit("Terabytes (TB)", 1e12),
      PB: linearUnit("Petabytes (PB)", 1e15),
      KiB: linearUnit("Kibibytes (KiB)", 1024),
      MiB: linearUnit("Mebibytes (MiB)", 1024 ** 2),
      GiB: linearUnit("Gibibytes (GiB)", 1024 ** 3),
      TiB: linearUnit("Tebibytes (TiB)", 1024 ** 4),
    },
  },
  time: {
    label: "Time",
    base: "s",
    units: {
      ms: linearUnit("Milliseconds (ms)", 0.001),
      s: linearUnit("Seconds (s)", 1),
      min: linearUnit("Minutes (min)", 60),
      h: linearUnit("Hours (h)", 3600),
      day: linearUnit("Days", 86400),
      week: linearUnit("Weeks", 604800),
      year: linearUnit("Years (365.25 days)", 31557600),
    },
  },
};

/**
 * Convert a value between units. Category may be omitted if both unit keys
 * exist together in exactly one category.
 */
export function convertUnit(value, from, to, category) {
  const num = Number(value);
  if (!Number.isFinite(num)) throw new Error(`"${value}" is not a number`);
  let cat = category ? UNIT_CATEGORIES[category] : null;
  if (category && !cat) throw new Error(`Unknown unit category "${category}"`);
  if (!cat) {
    const matches = Object.values(UNIT_CATEGORIES).filter(
      (c) => c.units[from] && c.units[to]
    );
    if (matches.length !== 1) {
      throw new Error(
        matches.length === 0
          ? `Cannot convert from "${from}" to "${to}": no matching unit category`
          : `Ambiguous units "${from}" -> "${to}": pass a category`
      );
    }
    cat = matches[0];
  }
  const fromUnit = cat.units[from];
  const toUnit = cat.units[to];
  if (!fromUnit) throw new Error(`Unknown unit "${from}" in category "${category}"`);
  if (!toUnit) throw new Error(`Unknown unit "${to}" in category "${category}"`);
  return toUnit.fromBase(fromUnit.toBase(num));
}

/* ================================================================== */
/* Currency                                                            */
/* ================================================================== */

// Approximate fallback rates (units per 1 USD). Live rates are fetched with
// fetchLiveRates(); these only apply offline / if the fetch fails.
export const CURRENCY_RATES = {
  USD: 1,
  EUR: 0.92,
  GBP: 0.79,
  PKR: 280,
  INR: 88,
  AED: 3.6725,
  SAR: 3.75,
  JPY: 155,
  AUD: 1.52,
  CAD: 1.36,
  CHF: 0.88,
  CNY: 7.2,
  BDT: 120,
  SGD: 1.34,
  NZD: 1.67,
  ZAR: 18.0,
  TRY: 42,
  KWD: 0.31,
};
export const RATES_DATE = "2026-12-01";

export function convertCurrency(amount, from, to, rates = CURRENCY_RATES) {
  const num = Number(amount);
  if (!Number.isFinite(num)) throw new Error(`"${amount}" is not a number`);
  const fromRate = rates[String(from).toUpperCase()];
  const toRate = rates[String(to).toUpperCase()];
  if (!fromRate) throw new Error(`Unknown currency "${from}"`);
  if (!toRate) throw new Error(`Unknown currency "${to}"`);
  return (num / fromRate) * toRate;
}

/**
 * Fetch live USD-based rates from a free no-key API. Falls back to the
 * static table on any failure. `fetchImpl` is injectable for tests.
 * @returns {Promise<{rates:Object, date:string, live:boolean}>}
 */
export async function fetchLiveRates(fetchImpl) {
  const doFetch = fetchImpl || (typeof fetch === "function" ? fetch : null);
  if (doFetch) {
    try {
      const res = await doFetch("https://open.er-api.com/v6/latest/USD");
      if (!res || !res.ok) throw new Error(`HTTP ${res && res.status}`);
      const data = await res.json();
      if (!data || data.result !== "success" || !data.rates || !data.rates.USD) {
        throw new Error("Unexpected rates response");
      }
      const date = data.time_last_update_utc
        ? new Date(data.time_last_update_utc).toISOString().slice(0, 10)
        : RATES_DATE;
      // Merge over the static table so every listed currency always exists.
      return { rates: { ...CURRENCY_RATES, ...data.rates, USD: 1 }, date, live: true };
    } catch {
      // fall through to static rates
    }
  }
  return { rates: { ...CURRENCY_RATES }, date: RATES_DATE, live: false };
}

/* ================================================================== */
/* Passwords                                                           */
/* ================================================================== */

const PW_SETS = {
  lower: "abcdefghijklmnopqrstuvwxyz",
  upper: "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
  digits: "0123456789",
  symbols: "!@#$%^&*()-_=+[]{};:,.<>?",
};

// Unbiased random integer in [0, n). Uses crypto.getRandomValues by default;
// an injected rng() returning a float in [0, 1) (like Math.random) is used
// as-is, which keeps tests deterministic with a seeded rng.
function randomInt(n, rng) {
  if (rng) return Math.min(n - 1, Math.floor(rng() * n));
  const limit = Math.floor(0x100000000 / n) * n;
  const buf = new Uint32Array(1);
  let x;
  do {
    globalThis.crypto.getRandomValues(buf);
    x = buf[0];
  } while (x >= limit);
  return x % n;
}

/**
 * Generate a password. At least one character from each enabled class is
 * included (when length allows), then the result is shuffled.
 */
export function generatePassword(
  { length = 16, lower = true, upper = true, digits = true, symbols = true } = {},
  rng
) {
  const enabled = Object.entries({ lower, upper, digits, symbols })
    .filter(([, on]) => on)
    .map(([key]) => PW_SETS[key]);
  if (enabled.length === 0) throw new Error("Enable at least one character set");
  const len = Math.floor(Number(length));
  if (!Number.isFinite(len) || len < 1) throw new Error("Password length must be at least 1");
  const all = enabled.join("");
  const chars = [];
  for (const set of enabled) {
    if (chars.length < len) chars.push(set[randomInt(set.length, rng)]);
  }
  while (chars.length < len) chars.push(all[randomInt(all.length, rng)]);
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1, rng);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}

/** @returns {{score:number, label:string, entropyBits:number}} score 0-4. */
export function passwordStrength(pw) {
  const text = String(pw ?? "");
  let pool = 0;
  if (/[a-z]/.test(text)) pool += 26;
  if (/[A-Z]/.test(text)) pool += 26;
  if (/[0-9]/.test(text)) pool += 10;
  if (/[^a-zA-Z0-9]/.test(text)) pool += 32;
  const entropyBits = pool === 0 ? 0 : Math.round(text.length * Math.log2(pool));
  let score;
  if (entropyBits < 28) score = 0;
  else if (entropyBits < 45) score = 1;
  else if (entropyBits < 65) score = 2;
  else if (entropyBits < 90) score = 3;
  else score = 4;
  const label = ["Very weak", "Weak", "Fair", "Strong", "Excellent"][score];
  return { score, label, entropyBits };
}

/* ================================================================== */
/* Text                                                                */
/* ================================================================== */

export function wordCount(text) {
  const str = String(text ?? "");
  const trimmed = str.trim();
  const words = trimmed === "" ? 0 : trimmed.split(/\s+/).length;
  const chars = [...str].length;
  const charsNoSpaces = [...str.replace(/\s/g, "")].length;
  const sentences = trimmed === ""
    ? 0
    : trimmed.split(/[.!?]+/).filter((s) => /[\p{L}\p{N}]/u.test(s)).length;
  const paragraphs = trimmed === ""
    ? 0
    : trimmed.split(/\n\s*\n/).filter((p) => p.trim() !== "").length;
  const readingMinutes = words === 0 ? 0 : Math.max(0.1, Math.round((words / 200) * 10) / 10);
  return { words, chars, charsNoSpaces, sentences, paragraphs, readingMinutes };
}

export function slugify(text) {
  return String(text ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "") // strip combining diacritics
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function splitWords(text) {
  return String(text ?? "")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .split(/[^a-zA-Z0-9]+/)
    .filter(Boolean);
}

/** mode: lower | upper | title | sentence | camel | pascal | snake | kebab | constant */
export function caseConvert(text, mode) {
  const str = String(text ?? "");
  const words = splitWords(str);
  const cap = (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
  switch (String(mode).toLowerCase()) {
    case "lower": return str.toLowerCase();
    case "upper": return str.toUpperCase();
    case "title": return words.map(cap).join(" ");
    case "sentence": {
      const lower = str.trim().toLowerCase();
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    }
    case "camel":
      return words.map((w, i) => (i === 0 ? w.toLowerCase() : cap(w))).join("");
    case "pascal": return words.map(cap).join("");
    case "snake": return words.map((w) => w.toLowerCase()).join("_");
    case "kebab": return words.map((w) => w.toLowerCase()).join("-");
    case "constant": return words.map((w) => w.toUpperCase()).join("_");
    default:
      throw new Error(
        `Unknown case mode "${mode}" (use lower, upper, title, sentence, camel, pascal, snake, kebab or constant)`
      );
  }
}

/* ================================================================== */
/* JSON                                                                */
/* ================================================================== */

// Minimal JSON scanner that returns the offset of the first syntax error,
// or -1 if the text is valid. Used because some engines' JSON.parse error
// messages carry no position (e.g. Node >= 22, Safari).
function findJsonError(text) {
  let i = 0;
  const n = text.length;
  const ws = () => { while (i < n && " \t\n\r".includes(text[i])) i++; };
  function value() {
    ws();
    if (i >= n) return i;
    const c = text[i];
    if (c === "{") return object();
    if (c === "[") return array();
    if (c === '"') return string();
    if (c === "t") return literal("true");
    if (c === "f") return literal("false");
    if (c === "n") return literal("null");
    if (c === "-" || (c >= "0" && c <= "9")) return number();
    return i;
  }
  function literal(word) {
    for (let j = 0; j < word.length; j++) {
      if (text[i + j] !== word[j]) return i + j;
    }
    i += word.length;
    return -1;
  }
  function string() {
    i++; // opening quote
    while (i < n) {
      const c = text[i];
      if (c === '"') { i++; return -1; }
      if (c === "\\") {
        const esc = text[i + 1];
        if (esc === "u") {
          if (!/^[0-9a-fA-F]{4}$/.test(text.slice(i + 2, i + 6))) return i;
          i += 6;
        } else if ('"\\/bfnrt'.includes(esc)) {
          i += 2;
        } else return i + 1;
      } else if (c < " ") {
        return i; // unescaped control character
      } else i++;
    }
    return n;
  }
  function number() {
    if (text[i] === "-") i++;
    if (text[i] === "0") i++;
    else if (text[i] >= "1" && text[i] <= "9") {
      while (text[i] >= "0" && text[i] <= "9") i++;
    } else return i;
    if (text[i] === ".") {
      i++;
      if (!(text[i] >= "0" && text[i] <= "9")) return i;
      while (text[i] >= "0" && text[i] <= "9") i++;
    }
    if (text[i] === "e" || text[i] === "E") {
      i++;
      if (text[i] === "+" || text[i] === "-") i++;
      if (!(text[i] >= "0" && text[i] <= "9")) return i;
      while (text[i] >= "0" && text[i] <= "9") i++;
    }
    return -1;
  }
  function object() {
    i++; // {
    ws();
    if (text[i] === "}") { i++; return -1; }
    for (;;) {
      ws();
      if (text[i] !== '"') return i;
      const sErr = string();
      if (sErr !== -1) return sErr;
      ws();
      if (text[i] !== ":") return i;
      i++;
      const vErr = value();
      if (vErr !== -1) return vErr;
      ws();
      if (text[i] === ",") { i++; continue; }
      if (text[i] === "}") { i++; return -1; }
      return i;
    }
  }
  function array() {
    i++; // [
    ws();
    if (text[i] === "]") { i++; return -1; }
    for (;;) {
      const vErr = value();
      if (vErr !== -1) return vErr;
      ws();
      if (text[i] === ",") { i++; continue; }
      if (text[i] === "]") { i++; return -1; }
      return i;
    }
  }
  const err = value();
  if (err !== -1) return err;
  ws();
  return i < n ? i : -1;
}

function jsonErrorInfo(text, err) {
  const message = err && err.message ? err.message : String(err);
  let errorLine;
  const lineMatch = message.match(/line (\d+)/i);
  if (lineMatch) {
    errorLine = Number(lineMatch[1]);
  } else {
    const posMatch = message.match(/position (\d+)/i);
    const pos = posMatch ? Number(posMatch[1]) : findJsonError(text);
    if (pos >= 0) {
      errorLine = text.slice(0, Math.min(pos, text.length)).split("\n").length;
    }
  }
  return errorLine === undefined
    ? { ok: false, output: null, error: message }
    : { ok: false, output: null, error: message, errorLine };
}

/** @returns {{ok:boolean, output:string|null, error:string|null, errorLine?:number}} */
export function formatJson(text, { indent = 2 } = {}) {
  const str = String(text ?? "");
  try {
    return { ok: true, output: JSON.stringify(JSON.parse(str), null, indent), error: null };
  } catch (err) {
    return jsonErrorInfo(str, err);
  }
}

export function minifyJson(text) {
  const str = String(text ?? "");
  try {
    return { ok: true, output: JSON.stringify(JSON.parse(str)), error: null };
  } catch (err) {
    return jsonErrorInfo(str, err);
  }
}

export function validateJson(text) {
  const str = String(text ?? "");
  try {
    JSON.parse(str);
    return { ok: true, error: null };
  } catch (err) {
    const { error, errorLine } = jsonErrorInfo(str, err);
    return errorLine === undefined ? { ok: false, error } : { ok: false, error, errorLine };
  }
}

/* ================================================================== */
/* Base64 (UTF-8 safe, no Buffer/btoa dependency)                      */
/* ================================================================== */

const B64_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

export function base64Encode(text) {
  const bytes = new TextEncoder().encode(String(text ?? ""));
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    out += B64_ALPHABET[b0 >> 2];
    out += B64_ALPHABET[((b0 & 3) << 4) | (b1 >> 4)];
    out += i + 1 < bytes.length ? B64_ALPHABET[((b1 & 15) << 2) | (b2 >> 6)] : "=";
    out += i + 2 < bytes.length ? B64_ALPHABET[b2 & 63] : "=";
  }
  return out;
}

export function base64Decode(text) {
  const str = String(text ?? "").replace(/\s/g, "");
  if (str.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(str) ||
      (str.includes("=") && str.indexOf("=") < str.length - 2)) {
    throw new Error("Invalid Base64 input");
  }
  const lookup = new Map([...B64_ALPHABET].map((c, i) => [c, i]));
  const bytes = [];
  for (let i = 0; i < str.length; i += 4) {
    const vals = [...str.slice(i, i + 4)].map((c) => (c === "=" ? 0 : lookup.get(c)));
    const triple = (vals[0] << 18) | (vals[1] << 12) | (vals[2] << 6) | vals[3];
    bytes.push((triple >> 16) & 0xff);
    if (str[i + 2] !== "=") bytes.push((triple >> 8) & 0xff);
    if (str[i + 3] !== "=") bytes.push(triple & 0xff);
  }
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(new Uint8Array(bytes));
  } catch {
    throw new Error("Base64 decoded to invalid UTF-8 text");
  }
}

/* ================================================================== */
/* Colour                                                              */
/* ================================================================== */

const clamp255 = (v) => Math.min(255, Math.max(0, Math.round(Number(v))));

export function hexToRgb(hex) {
  let str = String(hex ?? "").trim().replace(/^#/, "");
  if (/^[0-9a-fA-F]{3}$/.test(str)) str = [...str].map((c) => c + c).join("");
  if (/^[0-9a-fA-F]{4}$/.test(str)) str = [...str.slice(0, 3)].map((c) => c + c).join("");
  if (/^[0-9a-fA-F]{8}$/.test(str)) str = str.slice(0, 6);
  if (!/^[0-9a-fA-F]{6}$/.test(str)) throw new Error(`Invalid hex colour "${hex}"`);
  return {
    r: parseInt(str.slice(0, 2), 16),
    g: parseInt(str.slice(2, 4), 16),
    b: parseInt(str.slice(4, 6), 16),
  };
}

/** Accepts rgbToHex(r, g, b) or rgbToHex({r, g, b}). Returns "#rrggbb". */
export function rgbToHex(r, g, b) {
  const rgb = typeof r === "object" && r !== null ? r : { r, g, b };
  const part = (v) => clamp255(v).toString(16).padStart(2, "0");
  return `#${part(rgb.r)}${part(rgb.g)}${part(rgb.b)}`;
}

/** @returns {{h:number, s:number, l:number}} h 0-359, s/l 0-100 (percent). */
export function rgbToHsl(r, g, b) {
  const rgb = typeof r === "object" && r !== null ? r : { r, g, b };
  const rn = clamp255(rgb.r) / 255;
  const gn = clamp255(rgb.g) / 255;
  const bn = clamp255(rgb.b) / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) * 60;
    else if (max === gn) h = ((bn - rn) / d + 2) * 60;
    else h = ((rn - gn) / d + 4) * 60;
  }
  return {
    h: Math.round(h) % 360,
    s: Math.round(s * 100),
    l: Math.round(l * 100),
  };
}

/** Accepts hslToRgb(h, s, l) or hslToRgb({h, s, l}); s/l in percent. */
export function hslToRgb(h, s, l) {
  const hsl = typeof h === "object" && h !== null ? h : { h, s, l };
  const hn = (((Number(hsl.h) % 360) + 360) % 360) / 360;
  const sn = Math.min(100, Math.max(0, Number(hsl.s))) / 100;
  const ln = Math.min(100, Math.max(0, Number(hsl.l))) / 100;
  if (sn === 0) {
    const v = clamp255(ln * 255);
    return { r: v, g: v, b: v };
  }
  const q = ln < 0.5 ? ln * (1 + sn) : ln + sn - ln * sn;
  const p = 2 * ln - q;
  const hue = (t) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return {
    r: clamp255(hue(hn + 1 / 3) * 255),
    g: clamp255(hue(hn) * 255),
    b: clamp255(hue(hn - 1 / 3) * 255),
  };
}

/**
 * Parse "#rgb", "#rrggbb", "rgb(r, g, b)", "rgba(...)", "hsl(h, s%, l%)"
 * or "hsla(...)".
 * @returns {{hex:string, rgb:{r,g,b}, hsl:{h,s,l}}}
 */
export function parseColour(input) {
  const str = String(input ?? "").trim().toLowerCase();
  let rgb = null;
  const rgbMatch = str.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+[\d.]+%?)?\s*\)$/);
  const hslMatch = str.match(/^hsla?\(\s*([\d.]+)(?:deg)?[\s,]+([\d.]+)%[\s,]+([\d.]+)%(?:[\s,/]+[\d.]+%?)?\s*\)$/);
  if (rgbMatch) {
    rgb = { r: clamp255(rgbMatch[1]), g: clamp255(rgbMatch[2]), b: clamp255(rgbMatch[3]) };
  } else if (hslMatch) {
    rgb = hslToRgb(Number(hslMatch[1]), Number(hslMatch[2]), Number(hslMatch[3]));
  } else if (/^#?[0-9a-f]{3,8}$/.test(str)) {
    rgb = hexToRgb(str);
  }
  if (!rgb) throw new Error(`Could not parse colour "${input}"`);
  return { hex: rgbToHex(rgb), rgb, hsl: rgbToHsl(rgb) };
}

export const parseColor = parseColour;
