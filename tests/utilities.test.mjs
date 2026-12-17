// ConvertHive utilities test harness — run: node tests/utilities.test.mjs
// QR codes are verified with an independent decoder written here (format
// BCH check, unmasking, deinterleaving, Reed-Solomon syndrome check via
// log/exp GF(256) tables, payload parse), not just structural checks.
import assert from "node:assert";
import {
  qrMatrix, qrSvg,
  UNIT_CATEGORIES, convertUnit,
  CURRENCY_RATES, RATES_DATE, convertCurrency, fetchLiveRates,
  generatePassword, passwordStrength,
  wordCount, formatJson, minifyJson, validateJson,
  base64Encode, base64Decode,
  hexToRgb, rgbToHex, rgbToHsl, hslToRgb, parseColour,
  slugify, caseConvert,
} from "../lib/utilities.js";

let pass = 0, fail = 0;
const results = [];
async function test(name, fn) {
  try { await fn(); pass++; results.push(`PASS  ${name}`); }
  catch (e) { fail++; results.push(`FAIL  ${name} — ${e.message}`); }
}
const approx = (actual, expected, eps = 1e-9) =>
  assert.ok(Math.abs(actual - expected) <= eps, `${actual} !~= ${expected}`);

/* ---------------- Independent QR decoder (test-side) ---------------- */

// GF(256) via exp/log tables (lib uses Russian-peasant multiplication).
const GF_EXP = new Array(512);
const GF_LOG = new Array(256);
{
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
}
const gfMul = (a, b) => (a === 0 || b === 0 ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]]);

// Generator polynomial prod_{i=0}^{deg-1} (x - alpha^i), highest degree first.
function rsGenerator(deg) {
  let poly = [1];
  for (let i = 0; i < deg; i++) {
    const next = new Array(poly.length + 1).fill(0);
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], GF_EXP[i]);
    }
    poly = next;
  }
  return poly;
}
// Remainder of message polynomial divided by generator; zero => valid RS.
function rsSyndrome(message, deg) {
  const gen = rsGenerator(deg);
  const work = message.slice();
  for (let i = 0; i < message.length - deg; i++) {
    const coef = work[i];
    if (coef !== 0) {
      for (let j = 0; j < gen.length; j++) work[i + j] ^= gfMul(gen[j], coef);
    }
  }
  return work.slice(message.length - deg);
}

// Standard EC table (ecc codewords per block, number of blocks), v1-10.
const EC_TABLE = {
  L: { fmt: 1, ecc: [7, 10, 15, 20, 26, 18, 20, 24, 30, 18], blocks: [1, 1, 1, 1, 1, 2, 2, 2, 2, 4] },
  M: { fmt: 0, ecc: [10, 16, 26, 18, 24, 16, 18, 22, 22, 26], blocks: [1, 1, 1, 2, 2, 4, 4, 4, 5, 5] },
  Q: { fmt: 3, ecc: [13, 22, 18, 26, 18, 24, 18, 22, 20, 24], blocks: [1, 1, 2, 2, 4, 4, 6, 6, 8, 8] },
  H: { fmt: 2, ecc: [17, 28, 22, 16, 22, 28, 26, 26, 24, 28], blocks: [1, 1, 2, 4, 4, 4, 5, 6, 8, 8] },
};
const ALIGN = { 2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30], 6: [6, 34], 7: [6, 22, 38], 8: [6, 24, 42], 9: [6, 26, 46], 10: [6, 28, 50] };
const MASK_FN = [
  (x, y) => (x + y) % 2 === 0,
  (x, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

function decodeQr({ size, modules, version, errorCorrection }) {
  // Read both copies of the 15 format bits and check they agree + BCH valid.
  const readCopy1 = () => {
    let bits = 0;
    for (let i = 0; i <= 5; i++) if (modules[i][8]) bits |= 1 << i;
    if (modules[7][8]) bits |= 1 << 6;
    if (modules[8][8]) bits |= 1 << 7;
    if (modules[8][7]) bits |= 1 << 8;
    for (let i = 9; i < 15; i++) if (modules[8][14 - i]) bits |= 1 << i;
    return bits;
  };
  const readCopy2 = () => {
    let bits = 0;
    for (let i = 0; i < 8; i++) if (modules[8][size - 1 - i]) bits |= 1 << i;
    for (let i = 8; i < 15; i++) if (modules[size - 15 + i][8]) bits |= 1 << i;
    return bits;
  };
  const fmt1 = readCopy1();
  assert.equal(fmt1, readCopy2(), "format info copies differ");
  const unmasked = fmt1 ^ 0x5412;
  const data5 = unmasked >>> 10;
  let rem = data5;
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  assert.equal(unmasked, (data5 << 10) | rem, "format BCH check failed");
  assert.equal(data5 >>> 3, EC_TABLE[errorCorrection].fmt, "format EC level bits wrong");
  const mask = data5 & 7;

  // Version info (v >= 7): 18 bits, BCH check.
  if (version >= 7) {
    let bits = 0;
    for (let i = 0; i < 18; i++) {
      if (modules[Math.floor(i / 3)][size - 11 + (i % 3)]) bits |= 1 << i;
    }
    assert.equal(bits >>> 12, version, "version info value wrong");
    let r = version;
    for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25);
    assert.equal(bits, (version << 12) | r, "version BCH check failed");
  }

  // Function-module map, built from the spec layout.
  const fn = Array.from({ length: size }, () => new Array(size).fill(false));
  const mark = (x, y) => { if (x >= 0 && x < size && y >= 0 && y < size) fn[y][x] = true; };
  for (let y = 0; y <= 8; y++) for (let x = 0; x <= 8; x++) mark(x, y);
  for (let y = 0; y <= 8; y++) for (let x = size - 8; x < size; x++) mark(x, y);
  for (let y = size - 8; y < size; y++) for (let x = 0; x <= 8; x++) mark(x, y);
  for (let i = 0; i < size; i++) { mark(6, i); mark(i, 6); }
  const align = ALIGN[version] || [];
  align.forEach((cy, i) => align.forEach((cx, j) => {
    const corner = (i === 0 && j === 0) || (i === 0 && j === align.length - 1) ||
      (i === align.length - 1 && j === 0);
    if (!corner) for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) mark(cx + dx, cy + dy);
  }));
  if (version >= 7) {
    for (let y = 0; y < 6; y++) for (let x = size - 11; x < size - 8; x++) { mark(x, y); mark(y, x); }
  }

  // Unmask and read data bits in zigzag order.
  const bits = [];
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const y = ((right + 1) & 2) === 0 ? size - 1 - vert : vert;
        if (!fn[y][x]) {
          let dark = modules[y][x];
          if (MASK_FN[mask](x, y)) dark = !dark;
          bits.push(dark ? 1 : 0);
        }
      }
    }
  }
  const codewords = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) {
    let byte = 0;
    for (let j = 0; j < 8; j++) byte = (byte << 1) | bits[i + j];
    codewords.push(byte);
  }

  // Deinterleave into blocks and check each block's RS syndrome is zero.
  const eccLen = EC_TABLE[errorCorrection].ecc[version - 1];
  const numBlocks = EC_TABLE[errorCorrection].blocks[version - 1];
  const total = codewords.length;
  const numShort = numBlocks - (total % numBlocks);
  const shortLen = Math.floor(total / numBlocks);
  const blockDataLens = Array.from({ length: numBlocks }, (_, i) =>
    shortLen - eccLen + (i >= numShort ? 1 : 0));
  const blocks = blockDataLens.map((len) => new Array(len + eccLen));
  let idx = 0;
  const maxDataLen = Math.max(...blockDataLens);
  for (let i = 0; i < maxDataLen; i++) {
    for (let b = 0; b < numBlocks; b++) {
      if (i < blockDataLens[b]) blocks[b][i] = codewords[idx++];
    }
  }
  for (let i = 0; i < eccLen; i++) {
    for (let b = 0; b < numBlocks; b++) blocks[b][blockDataLens[b] + i] = codewords[idx++];
  }
  assert.equal(idx, total, "deinterleave did not consume all codewords");
  blocks.forEach((block, b) => {
    assert.deepEqual(rsSyndrome(block, eccLen), new Array(eccLen).fill(0),
      `RS syndrome non-zero in block ${b}`);
  });

  // Parse the byte-mode payload from the reassembled data codewords.
  const data = blocks.flatMap((block, b) => block.slice(0, blockDataLens[b]));
  const dataBits = data.flatMap((byte) =>
    Array.from({ length: 8 }, (_, i) => (byte >>> (7 - i)) & 1));
  let pos = 0;
  const read = (n) => { let v = 0; for (let i = 0; i < n; i++) v = (v << 1) | dataBits[pos++]; return v; };
  assert.equal(read(4), 0b0100, "not byte mode");
  const count = read(version <= 9 ? 8 : 16);
  const payload = Array.from({ length: count }, () => read(8));
  return new TextDecoder().decode(new Uint8Array(payload));
}

/* ---------------- QR tests ---------------- */

await test("qrMatrix: size = 17 + 4*version, boolean modules", () => {
  const q = qrMatrix("HELLO");
  assert.equal(q.size, 17 + 4 * q.version);
  assert.equal(q.modules.length, q.size);
  assert.ok(q.modules.every((row) => row.length === q.size &&
    row.every((c) => typeof c === "boolean")));
});

await test("qrMatrix: finder patterns, timing, dark module", () => {
  const { size, modules } = qrMatrix("https://www.syntaxhive.site/");
  const finder = (x0, y0) => {
    for (let dy = 0; dy < 7; dy++) for (let dx = 0; dx < 7; dx++) {
      const d = Math.max(Math.abs(dx - 3), Math.abs(dy - 3));
      assert.equal(modules[y0 + dy][x0 + dx], d !== 2, `finder at ${x0 + dx},${y0 + dy}`);
    }
  };
  finder(0, 0); finder(size - 7, 0); finder(0, size - 7);
  for (let i = 8; i < size - 8; i++) {
    assert.equal(modules[6][i], i % 2 === 0, "horizontal timing");
    assert.equal(modules[i][6], i % 2 === 0, "vertical timing");
  }
  assert.equal(modules[size - 8][8], true, "dark module");
  assert.equal(modules[7][0], false, "separator");
  // Alignment pattern (version >= 2): dark border, light ring, dark centre.
  const v7 = qrMatrix("B".repeat(140), { errorCorrection: "L" });
  assert.equal(v7.version, 7);
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
    assert.equal(v7.modules[22 + dy][22 + dx],
      Math.max(Math.abs(dx), Math.abs(dy)) !== 1, `alignment at ${22 + dx},${22 + dy}`);
  }
});

await test("qrMatrix: deterministic", () => {
  assert.deepEqual(qrMatrix("same text"), qrMatrix("same text"));
});

await test("qrMatrix: longer text uses bigger version", () => {
  const small = qrMatrix("hi");
  const big = qrMatrix("x".repeat(150));
  assert.ok(big.version > small.version, `${big.version} > ${small.version}`);
  assert.ok(big.size > small.size);
});

await test("qr decode: payload + RS valid at every EC level", () => {
  for (const level of ["L", "M", "Q", "H"]) {
    const text = `Syntax Hive ${level} https://www.syntaxhive.site/`;
    assert.equal(decodeQr(qrMatrix(text, { errorCorrection: level })), text);
  }
});

await test("qr decode: multi-block versions (v5-Q, v7+, v9-L)", () => {
  const cases = [
    ["A".repeat(60), "Q"],
    ["https://www.syntaxhive.site/blog/ai-agents-vs-automation?utm_source=qr", "M"],
    ["B".repeat(200), "L"],
    ["C".repeat(110), "H"],
  ];
  for (const [text, level] of cases) {
    const q = qrMatrix(text, { errorCorrection: level });
    assert.equal(decodeQr(q), text, `level ${level} version ${q.version}`);
  }
});

await test("qr decode: unicode text round-trips", () => {
  const text = "ConvertHive — اردو، 中文, emoji 🚀";
  assert.equal(decodeQr(qrMatrix(text)), text);
});

await test("qrMatrix: version 10 maximum and overflow error", () => {
  const max = "x".repeat(213); // v10-M byte capacity
  const q = qrMatrix(max, { errorCorrection: "M" });
  assert.equal(q.version, 10);
  assert.equal(decodeQr(q), max);
  assert.throws(() => qrMatrix("x".repeat(214), { errorCorrection: "M" }), /too long/);
  assert.throws(() => qrMatrix("hi", { errorCorrection: "Z" }), /Invalid error correction/);
});

await test("qrSvg: svg with background rect and module path", () => {
  const svg = qrSvg("HELLO", { scale: 10, margin: 2, fg: "#111111", bg: "#eeeeee" });
  assert.ok(svg.startsWith("<svg"));
  assert.ok(svg.includes("<rect"));
  assert.ok(svg.includes("<path"));
  assert.ok(svg.includes('fill="#111111"') && svg.includes('fill="#eeeeee"'));
  const dim = (21 + 4) * 10;
  assert.ok(svg.includes(`width="${dim}"`), svg.slice(0, 120));
  assert.ok((svg.match(/M\d+ \d+h1v1h-1z/g) || []).length > 50, "dark modules drawn");
});

/* ---------------- Units ---------------- */

await test("units: categories present with labelled units", () => {
  for (const cat of ["length", "mass", "temperature", "volume", "area", "speed", "data", "time"]) {
    assert.ok(UNIT_CATEGORIES[cat], cat);
    assert.ok(UNIT_CATEGORIES[cat].label);
    assert.ok(Object.keys(UNIT_CATEGORIES[cat].units).length >= 3);
    for (const unit of Object.values(UNIT_CATEGORIES[cat].units)) {
      assert.ok(unit.label && typeof unit.toBase === "function" && typeof unit.fromBase === "function");
    }
  }
});

await test("units: km->mi, kg->lb, GB->MB", () => {
  approx(convertUnit(1, "km", "mi", "length"), 0.621371192237334, 1e-12);
  approx(convertUnit(1, "kg", "lb", "mass"), 2.2046226218487757, 1e-12);
  approx(convertUnit(1, "GB", "MB", "data"), 1000);
  approx(convertUnit(1, "GiB", "MiB", "data"), 1024);
  approx(convertUnit(100, "kmh", "mph", "speed"), 62.1371192237334, 1e-9);
  approx(convertUnit(1, "acre", "m2", "area"), 4046.8564224);
  approx(convertUnit(2, "h", "min", "time"), 120);
  approx(convertUnit(1, "gal", "l", "volume"), 3.785411784);
});

await test("units: temperature affine C/F/K", () => {
  approx(convertUnit(100, "c", "f", "temperature"), 212);
  approx(convertUnit(32, "f", "c", "temperature"), 0);
  approx(convertUnit(-40, "c", "f", "temperature"), -40);
  approx(convertUnit(0, "c", "k", "temperature"), 273.15);
  approx(convertUnit(273.15, "k", "f", "temperature"), 32);
});

await test("units: category inference and errors", () => {
  approx(convertUnit(1, "km", "mi"), 0.621371192237334, 1e-12);
  assert.throws(() => convertUnit(1, "km", "kg"), /no matching/);
  assert.throws(() => convertUnit(1, "km", "zzz", "length"), /Unknown unit/);
  assert.throws(() => convertUnit("abc", "km", "mi", "length"), /not a number/);
});

/* ---------------- Currency ---------------- */

await test("currency: static table and math", () => {
  for (const code of ["USD", "EUR", "GBP", "PKR", "INR", "AED", "SAR"]) {
    assert.ok(CURRENCY_RATES[code] > 0, code);
  }
  assert.ok(Object.keys(CURRENCY_RATES).length >= 15);
  assert.match(RATES_DATE, /^\d{4}-\d{2}-\d{2}$/);
  approx(convertCurrency(100, "USD", "PKR"), 100 * CURRENCY_RATES.PKR);
  approx(convertCurrency(CURRENCY_RATES.PKR, "PKR", "USD"), 1);
  approx(convertCurrency(50, "EUR", "GBP"),
    50 / CURRENCY_RATES.EUR * CURRENCY_RATES.GBP);
  approx(convertCurrency(10, "usd", "usd"), 10);
  assert.throws(() => convertCurrency(1, "USD", "XXX"), /Unknown currency/);
});

await test("currency: fetchLiveRates live success (injected fetch)", async () => {
  const fakeFetch = async (url) => {
    assert.match(url, /open\.er-api\.com/);
    return {
      ok: true,
      json: async () => ({
        result: "success",
        time_last_update_utc: "Thu, 17 Dec 2026 00:02:31 +0000",
        rates: { USD: 1, PKR: 285.5, EUR: 0.9 },
      }),
    };
  };
  const { rates, date, live } = await fetchLiveRates(fakeFetch);
  assert.equal(live, true);
  assert.equal(date, "2026-12-17");
  assert.equal(rates.PKR, 285.5);
  assert.ok(rates.GBP > 0, "static fallback merged for missing currencies");
});

await test("currency: fetchLiveRates falls back to static on failure", async () => {
  const failing = async () => { throw new Error("offline"); };
  const bad = async () => ({ ok: false, status: 500, json: async () => ({}) });
  for (const impl of [failing, bad]) {
    const { rates, date, live } = await fetchLiveRates(impl);
    assert.equal(live, false);
    assert.equal(date, RATES_DATE);
    assert.equal(rates.PKR, CURRENCY_RATES.PKR);
  }
});

/* ---------------- Passwords ---------------- */

function mulberry32(seed) {
  let a = seed;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

await test("password: length and charset with seeded rng", () => {
  const pw = generatePassword({ length: 20 }, mulberry32(42));
  assert.equal(pw.length, 20);
  assert.match(pw, /^[a-zA-Z0-9!@#$%^&*()\-_=+[\]{};:,.<>?]+$/);
  // Deterministic for the same seed.
  assert.equal(generatePassword({ length: 20 }, mulberry32(42)), pw);
  const digitsOnly = generatePassword(
    { length: 12, lower: false, upper: false, symbols: false }, mulberry32(7));
  assert.match(digitsOnly, /^[0-9]{12}$/);
});

await test("password: every enabled class appears; crypto default works", () => {
  for (let i = 0; i < 25; i++) {
    const pw = generatePassword({ length: 16 });
    assert.equal(pw.length, 16);
    assert.match(pw, /[a-z]/); assert.match(pw, /[A-Z]/);
    assert.match(pw, /[0-9]/); assert.match(pw, /[^a-zA-Z0-9]/);
  }
  assert.throws(
    () => generatePassword({ lower: false, upper: false, digits: false, symbols: false }),
    /at least one/);
});

await test("passwordStrength: score ordering and labels", () => {
  const weak = passwordStrength("abc");
  const strong = passwordStrength("Xk9!mQ2#vL8$pR4&nW7@");
  assert.ok(weak.score < strong.score);
  assert.equal(strong.score, 4);
  assert.ok(weak.label && strong.label);
  assert.equal(passwordStrength("").score, 0);
});

/* ---------------- Text / JSON / Base64 ---------------- */

await test("wordCount: words, chars, sentences, paragraphs, reading time", () => {
  const r = wordCount("Hello world. How are you?\n\nSecond paragraph here!");
  assert.equal(r.words, 8);
  assert.equal(r.sentences, 3);
  assert.equal(r.paragraphs, 2);
  assert.equal(r.chars, "Hello world. How are you?\n\nSecond paragraph here!".length);
  assert.equal(r.charsNoSpaces, r.chars - 8); // 6 spaces + 2 newlines
  assert.ok(r.readingMinutes > 0);
  assert.deepEqual(wordCount(""),
    { words: 0, chars: 0, charsNoSpaces: 0, sentences: 0, paragraphs: 0, readingMinutes: 0 });
  const long = wordCount(Array(400).fill("word").join(" "));
  approx(long.readingMinutes, 2, 0.001);
});

await test("json: format, minify, validate, error line", () => {
  const formatted = formatJson('{"a":1,"b":[1,2]}');
  assert.equal(formatted.ok, true);
  assert.equal(formatted.output, '{\n  "a": 1,\n  "b": [\n    1,\n    2\n  ]\n}');
  assert.equal(formatJson('{"a":1}', { indent: 4 }).output, '{\n    "a": 1\n}');
  assert.equal(minifyJson('{ "a" : 1 }').output, '{"a":1}');
  assert.equal(validateJson("[1,2,3]").ok, true);

  const bad = formatJson('{\n  "a": 1,\n  "b": oops\n}');
  assert.equal(bad.ok, false);
  assert.equal(bad.output, null);
  assert.ok(bad.error);
  assert.equal(bad.errorLine, 3);
  assert.equal(validateJson("{nope}").ok, false);
  assert.equal(minifyJson("").ok, false);
});

await test("base64: unicode round-trip and invalid input", () => {
  for (const text of ["hello", "ConvertHive 🚀 اردو 中文", "", "a", "ab", "abc", "line1\nline2"]) {
    assert.equal(base64Decode(base64Encode(text)), text);
  }
  assert.equal(base64Encode("hello"), "aGVsbG8=");
  assert.equal(base64Decode("aGVsbG8="), "hello");
  assert.throws(() => base64Decode("not!base64"), /Invalid Base64/);
  assert.throws(() => base64Decode("abc"), /Invalid Base64/);
  assert.throws(() => base64Decode("a==b"), /Invalid Base64/);
});

/* ---------------- Colour ---------------- */

await test("colour: hex/rgb/hsl conversions and round-trips", () => {
  assert.deepEqual(hexToRgb("#ff8000"), { r: 255, g: 128, b: 0 });
  assert.deepEqual(hexToRgb("#f80"), { r: 255, g: 136, b: 0 });
  assert.equal(rgbToHex(255, 128, 0), "#ff8000");
  assert.equal(rgbToHex({ r: 0, g: 0, b: 0 }), "#000000");
  assert.deepEqual(rgbToHsl(255, 0, 0), { h: 0, s: 100, l: 50 });
  assert.deepEqual(hslToRgb(120, 100, 50), { r: 0, g: 255, b: 0 });
  for (const hex of ["#1a2b3c", "#c0ffee", "#7f7f7f", "#123456"]) {
    const rgb = hexToRgb(hex);
    const back = hslToRgb(rgbToHsl(rgb));
    for (const ch of ["r", "g", "b"]) {
      assert.ok(Math.abs(back[ch] - rgb[ch]) <= 3, `${hex} channel ${ch}: ${back[ch]} vs ${rgb[ch]}`);
    }
    assert.equal(rgbToHex(rgb), hex);
  }
  assert.throws(() => hexToRgb("#xyz"), /Invalid hex/);
});

await test("colour: parseColour accepts hex, rgb(), hsl()", () => {
  assert.equal(parseColour("#FF8000").hex, "#ff8000");
  assert.deepEqual(parseColour("rgb(255, 128, 0)").rgb, { r: 255, g: 128, b: 0 });
  assert.equal(parseColour("hsl(0, 100%, 50%)").hex, "#ff0000");
  const parsed = parseColour("hsl(210, 50%, 40%)");
  assert.ok(parsed.hex && parsed.rgb && parsed.hsl);
  assert.throws(() => parseColour("banana"), /Could not parse/);
});

/* ---------------- Slug / case ---------------- */

await test("slugify and caseConvert", () => {
  assert.equal(slugify("How Much Does It Cost? (2026)"), "how-much-does-it-cost-2026");
  assert.equal(slugify("  Café & Bar  "), "cafe-bar");
  assert.equal(caseConvert("hello world", "title"), "Hello World");
  assert.equal(caseConvert("hello world", "camel"), "helloWorld");
  assert.equal(caseConvert("helloWorld", "snake"), "hello_world");
  assert.equal(caseConvert("hello world", "constant"), "HELLO_WORLD");
  assert.equal(caseConvert("hello world", "kebab"), "hello-world");
  assert.equal(caseConvert("HELLO WORLD", "sentence"), "Hello world");
  assert.equal(caseConvert("hello world", "pascal"), "HelloWorld");
  assert.throws(() => caseConvert("x", "sideways"), /Unknown case mode/);
});

console.log(results.join("\n"));
console.log(`\n${pass} passed, ${fail} failed, ${pass + fail} total`);
process.exit(fail ? 1 : 0);
