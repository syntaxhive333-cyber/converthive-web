// ConvertHive image editor engine.
//
// Pure helpers (presets, cropRect, fitSize, applyFilterPixels,
// targetQualitySearch, icoFromPngs, collageLayout) run anywhere, including
// Node tests. Browser functions (editImage, compressToTarget, faviconPack,
// collageImages) use canvas and are only touched when called — importing
// this module in Node is safe (no canvas/document access at import time).
//
// Browser functions take File/Blob-like objects and return { name, blob }.

/* ---------------- presets ---------------- */

/** Crop aspect ratios for the UI. aspectW:aspectH. */
export const CROP_PRESETS = [
  { id: "free", label: "Free", aspectW: null, aspectH: null },
  { id: "1:1", label: "Square 1:1", aspectW: 1, aspectH: 1 },
  { id: "4:5", label: "Portrait 4:5", aspectW: 4, aspectH: 5 },
  { id: "3:4", label: "Portrait 3:4", aspectW: 3, aspectH: 4 },
  { id: "2:3", label: "Portrait 2:3", aspectW: 2, aspectH: 3 },
  { id: "9:16", label: "Story / Reel 9:16", aspectW: 9, aspectH: 16 },
  { id: "passport", label: "Passport photo 35×45mm", aspectW: 35, aspectH: 45 },
  { id: "4:3", label: "Landscape 4:3", aspectW: 4, aspectH: 3 },
  { id: "3:2", label: "Landscape 3:2", aspectW: 3, aspectH: 2 },
  { id: "16:9", label: "Widescreen 16:9", aspectW: 16, aspectH: 9 },
  { id: "21:9", label: "Ultrawide 21:9", aspectW: 21, aspectH: 9 },
];

/** Exact output sizes (px) for common uses. */
export const RESIZE_PRESETS = [
  // 35x45mm at 300dpi = 413x531px.
  { id: "passport", label: "Passport photo (35×45mm @300dpi)", width: 413, height: 531 },
  { id: "instagram-post", label: "Instagram post", width: 1080, height: 1080 },
  { id: "instagram-portrait", label: "Instagram portrait", width: 1080, height: 1350 },
  { id: "instagram-story", label: "Instagram story / reel", width: 1080, height: 1920 },
  { id: "youtube-thumbnail", label: "YouTube thumbnail", width: 1280, height: 720 },
  { id: "youtube-banner", label: "YouTube banner", width: 2560, height: 1440 },
  { id: "facebook-cover", label: "Facebook cover", width: 1640, height: 924 },
  { id: "facebook-post", label: "Facebook post", width: 1200, height: 630 },
  { id: "x-header", label: "X (Twitter) header", width: 1500, height: 500 },
  { id: "linkedin-banner", label: "LinkedIn banner", width: 1584, height: 396 },
  { id: "pinterest-pin", label: "Pinterest pin", width: 1000, height: 1500 },
  { id: "profile", label: "Profile picture", width: 800, height: 800 },
  { id: "hd", label: "HD 720p", width: 1280, height: 720 },
  { id: "full-hd", label: "Full HD 1080p", width: 1920, height: 1080 },
  { id: "4k", label: "4K UHD", width: 3840, height: 2160 },
  { id: "a4-300dpi", label: "A4 @300dpi", width: 2480, height: 3508 },
];

/* ---------------- pure helpers ---------------- */

function positive(name, v) {
  if (!Number.isFinite(v) || v <= 0) throw new Error(`${name} must be a positive number.`);
  return v;
}

/**
 * Largest centred rectangle of aspect aspectW:aspectH inside srcW x srcH.
 * @returns {{x:number,y:number,width:number,height:number}} integer rect.
 */
export function cropRect(srcW, srcH, aspectW, aspectH) {
  positive("srcW", srcW); positive("srcH", srcH);
  positive("aspectW", aspectW); positive("aspectH", aspectH);
  const target = aspectW / aspectH;
  let width, height;
  if (srcW / srcH > target) { height = srcH; width = Math.floor(srcH * target); }
  else { width = srcW; height = Math.floor(srcW / target); }
  width = Math.max(1, width); height = Math.max(1, height);
  return {
    x: Math.floor((srcW - width) / 2),
    y: Math.floor((srcH - height) / 2),
    width, height,
  };
}

/**
 * Scale w x h to fit inside maxW x maxH preserving aspect ratio.
 * Never upscales: an image already inside the box keeps its size.
 */
export function fitSize(w, h, maxW, maxH) {
  positive("w", w); positive("h", h); positive("maxW", maxW); positive("maxH", maxH);
  const scale = Math.min(1, maxW / w, maxH / h);
  return {
    width: Math.max(1, Math.round(w * scale)),
    height: Math.max(1, Math.round(h * scale)),
  };
}

/**
 * Apply filters in place to RGBA pixel data (Uint8ClampedArray, e.g. from
 * ImageData.data) and return the same array. Alpha is untouched.
 * brightness: -100..100 (0 = unchanged), contrast: -100..100 (0 = unchanged),
 * grayscale: boolean or 0..1 amount, sepia: boolean or 0..1 amount.
 */
export function applyFilterPixels(data, { brightness = 0, contrast = 0, grayscale = false, sepia = false } = {}) {
  if (!data || typeof data.length !== "number" || data.length % 4 !== 0) {
    throw new Error("Pixel data must be an RGBA array whose length is a multiple of 4.");
  }
  const clamp100 = (v, name) => {
    if (!Number.isFinite(v) || v < -100 || v > 100) throw new Error(`${name} must be between -100 and 100.`);
    return v;
  };
  const amount = (v, name) => {
    if (v === true) return 1;
    if (v === false || v == null) return 0;
    if (!Number.isFinite(v) || v < 0 || v > 1) throw new Error(`${name} must be a boolean or a number between 0 and 1.`);
    return v;
  };
  const bright = (clamp100(brightness, "brightness") / 100) * 255;
  const c = clamp100(contrast, "contrast") / 100; // -1..1
  const contrastFactor = (1 + c) / (1 - c || 1e-9); // c=1 -> huge, clamped by array
  const grayAmt = amount(grayscale, "grayscale");
  const sepiaAmt = amount(sepia, "sepia");

  for (let i = 0; i < data.length; i += 4) {
    let r = data[i], g = data[i + 1], b = data[i + 2];
    if (bright !== 0) { r += bright; g += bright; b += bright; }
    if (c !== 0) {
      r = (r - 128) * contrastFactor + 128;
      g = (g - 128) * contrastFactor + 128;
      b = (b - 128) * contrastFactor + 128;
    }
    if (grayAmt > 0) {
      const gray = 0.299 * r + 0.587 * g + 0.114 * b;
      r += (gray - r) * grayAmt;
      g += (gray - g) * grayAmt;
      b += (gray - b) * grayAmt;
    }
    if (sepiaAmt > 0) {
      const sr = 0.393 * r + 0.769 * g + 0.189 * b;
      const sg = 0.349 * r + 0.686 * g + 0.168 * b;
      const sb = 0.272 * r + 0.534 * g + 0.131 * b;
      r += (sr - r) * sepiaAmt;
      g += (sg - g) * sepiaAmt;
      b += (sb - b) * sepiaAmt;
    }
    data[i] = r; data[i + 1] = g; data[i + 2] = b;
    // data[i+3] (alpha) untouched; Uint8ClampedArray clamps/rounds.
  }
  return data;
}

/**
 * Binary-search the highest encode quality whose output fits targetBytes.
 * `encode(q)` is async and returns the encoded size in bytes (a number, or
 * an object/Blob with a numeric `size`). Assumes size grows with quality.
 * Returns the best quality found (minQ if even that is too big, maxQ if
 * maxQ already fits).
 */
export async function targetQualitySearch(encode, targetBytes, { minQ = 0.05, maxQ = 0.95, iterations = 8 } = {}) {
  if (typeof encode !== "function") throw new TypeError("encode must be a function.");
  positive("targetBytes", targetBytes);
  if (!(minQ >= 0 && maxQ <= 1 && minQ < maxQ)) throw new Error("Quality range must satisfy 0 <= minQ < maxQ <= 1.");
  const sizeOf = async (q) => {
    const r = await encode(q);
    const size = typeof r === "number" ? r : r && r.size;
    if (!Number.isFinite(size)) throw new Error("encode(q) must return a byte size or an object with .size.");
    return size;
  };
  if ((await sizeOf(maxQ)) <= targetBytes) return maxQ;
  if ((await sizeOf(minQ)) > targetBytes) return minQ;
  let lo = minQ, hi = maxQ; // lo fits, hi does not
  for (let i = 0; i < iterations; i++) {
    const mid = (lo + hi) / 2;
    if ((await sizeOf(mid)) <= targetBytes) lo = mid; else hi = mid;
  }
  return lo;
}

const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/**
 * Build a valid .ico container from PNG images.
 * @param {{size:number, png:Uint8Array}[]} entries square PNGs, size 1..256.
 * @returns {Uint8Array} ICO bytes (PNG-compressed entries, supported by
 *   Windows Vista+ and all modern browsers).
 */
export function icoFromPngs(entries) {
  if (!Array.isArray(entries) || entries.length === 0) {
    throw new Error("icoFromPngs needs at least one {size, png} entry.");
  }
  const seen = new Set();
  for (const e of entries) {
    if (!Number.isInteger(e.size) || e.size < 1 || e.size > 256) {
      throw new Error(`ICO entry size must be a whole number 1-256, got ${e.size}.`);
    }
    if (seen.has(e.size)) throw new Error(`Duplicate ICO entry size ${e.size}.`);
    seen.add(e.size);
    const png = e.png instanceof Uint8Array ? e.png : new Uint8Array(e.png || []);
    if (png.length < PNG_MAGIC.length || !PNG_MAGIC.every((b, i) => png[i] === b)) {
      throw new Error(`ICO entry ${e.size}px is not a PNG image.`);
    }
    e._bytes = png;
  }
  const headerSize = 6 + entries.length * 16;
  const total = headerSize + entries.reduce((a, e) => a + e._bytes.length, 0);
  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  view.setUint16(0, 0, true); // reserved
  view.setUint16(2, 1, true); // type: icon
  view.setUint16(4, entries.length, true);
  let offset = headerSize;
  entries.forEach((e, i) => {
    const p = 6 + i * 16;
    out[p] = e.size === 256 ? 0 : e.size; // width (0 means 256)
    out[p + 1] = e.size === 256 ? 0 : e.size; // height
    out[p + 2] = 0; // palette colours
    out[p + 3] = 0; // reserved
    view.setUint16(p + 4, 1, true); // colour planes
    view.setUint16(p + 6, 32, true); // bits per pixel
    view.setUint32(p + 8, e._bytes.length, true);
    view.setUint32(p + 12, offset, true);
    out.set(e._bytes, offset);
    offset += e._bytes.length;
    delete e._bytes;
  });
  return out;
}

/**
 * Grid rectangles for a collage of 2-4 images inside w x h, with `gap` px
 * between cells (no outer margin). Layouts: 2 = side by side,
 * 3 = one tall left + two stacked right, 4 = 2x2 grid.
 * (count 1 returns the full frame.)
 * @returns {{x:number,y:number,width:number,height:number}[]}
 */
export function collageLayout(count, w, h, gap = 8) {
  if (!Number.isInteger(count) || count < 1 || count > 4) {
    throw new Error("Collages support 2 to 4 images.");
  }
  positive("w", w); positive("h", h);
  if (!Number.isFinite(gap) || gap < 0) throw new Error("gap must be 0 or more.");
  const halfW = Math.floor((w - gap) / 2);
  const halfH = Math.floor((h - gap) / 2);
  const rightW = w - gap - halfW;
  const bottomH = h - gap - halfH;
  if (count === 1) return [{ x: 0, y: 0, width: w, height: h }];
  if (count === 2) return [
    { x: 0, y: 0, width: halfW, height: h },
    { x: halfW + gap, y: 0, width: rightW, height: h },
  ];
  if (count === 3) return [
    { x: 0, y: 0, width: halfW, height: h },
    { x: halfW + gap, y: 0, width: rightW, height: halfH },
    { x: halfW + gap, y: halfH + gap, width: rightW, height: bottomH },
  ];
  return [
    { x: 0, y: 0, width: halfW, height: halfH },
    { x: halfW + gap, y: 0, width: rightW, height: halfH },
    { x: 0, y: halfH + gap, width: halfW, height: bottomH },
    { x: halfW + gap, y: halfH + gap, width: rightW, height: bottomH },
  ];
}

/* ---------------- browser (canvas) ---------------- */

const FORMATS = {
  jpg: { mime: "image/jpeg", ext: "jpg" },
  jpeg: { mime: "image/jpeg", ext: "jpg" },
  png: { mime: "image/png", ext: "png" },
  webp: { mime: "image/webp", ext: "webp" },
};

function formatOf(format) {
  const f = FORMATS[String(format || "jpg").toLowerCase()];
  if (!f) throw new Error(`Unsupported image format "${format}". Use jpg, png, or webp.`);
  return f;
}

function baseName(file) {
  const name = (file && file.name) || "image";
  return name.replace(/\.[^.]+$/, "") || "image";
}

function requireCanvas() {
  if (typeof document === "undefined" && typeof OffscreenCanvas === "undefined") {
    throw new Error("Image editing needs a browser (canvas is not available here).");
  }
}

function makeCanvas(width, height) {
  requireCanvas();
  if (typeof document !== "undefined") {
    const c = document.createElement("canvas");
    c.width = width; c.height = height;
    return c;
  }
  return new OffscreenCanvas(width, height);
}

async function canvasToBlob(canvas, mime, quality) {
  if (typeof canvas.convertToBlob === "function" && typeof document === "undefined") {
    return canvas.convertToBlob({ type: mime, quality });
  }
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, mime, quality));
  if (!blob) throw new Error("Your browser could not encode this image.");
  return blob;
}

async function loadImage(file) {
  requireCanvas();
  if (typeof createImageBitmap === "function") {
    try {
      const bmp = await createImageBitmap(file);
      return { source: bmp, width: bmp.width, height: bmp.height };
    } catch { /* fall through to <img> */ }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = () => reject(new Error(
        "Your browser could not decode this image. HEIC works in Safari on " +
        "iPhone/Mac; in other browsers please convert it to JPG first."
      ));
      img.src = url;
    });
    return { source: img, width: img.naturalWidth, height: img.naturalHeight };
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
}

// Draw `source` cover-cropped (centred) into rect on ctx.
function drawCover(ctx, source, srcW, srcH, rect) {
  const crop = cropRect(srcW, srcH, rect.width, rect.height);
  ctx.drawImage(source, crop.x, crop.y, crop.width, crop.height,
    rect.x, rect.y, rect.width, rect.height);
}

function parseAspect(cropAspect) {
  if (cropAspect == null) return null;
  if (typeof cropAspect === "string") {
    const preset = CROP_PRESETS.find((p) => p.id === cropAspect);
    if (!preset) throw new Error(`Unknown crop preset "${cropAspect}".`);
    return preset.aspectW ? [preset.aspectW, preset.aspectH] : null;
  }
  if (Array.isArray(cropAspect)) return cropAspect;
  if (typeof cropAspect === "number") return [cropAspect, 1];
  const w = cropAspect.aspectW ?? cropAspect.w ?? cropAspect.width;
  const h = cropAspect.aspectH ?? cropAspect.h ?? cropAspect.height;
  if (w && h) return [w, h];
  throw new Error("cropAspect must be a preset id, [w, h], a ratio number, or {aspectW, aspectH}.");
}

/**
 * Crop / resize / filter one image.
 * cropAspect: preset id ("1:1"), [w,h], ratio number, or {aspectW,aspectH}
 *   — centred crop applied first.
 * resize: {w,h} / {width,height}; both given = exact output size (pair with
 *   a matching cropAspect to avoid stretching), one given = keep aspect.
 * filter: {brightness, contrast, grayscale, sepia} — see applyFilterPixels.
 * format: "jpg" (default) | "png" | "webp"; quality 0..1 for jpg/webp.
 */
export async function editImage(file, { cropAspect, resize, filter, format = "jpg", quality = 0.92 } = {}) {
  const fmt = formatOf(format);
  const { source, width: srcW, height: srcH } = await loadImage(file);

  let crop = { x: 0, y: 0, width: srcW, height: srcH };
  const aspect = parseAspect(cropAspect);
  if (aspect) crop = cropRect(srcW, srcH, aspect[0], aspect[1]);

  let outW = crop.width, outH = crop.height;
  if (resize) {
    const rw = resize.w ?? resize.width;
    const rh = resize.h ?? resize.height;
    if (rw && rh) { outW = Math.round(rw); outH = Math.round(rh); }
    else if (rw) { outW = Math.round(rw); outH = Math.max(1, Math.round(crop.height * rw / crop.width)); }
    else if (rh) { outH = Math.round(rh); outW = Math.max(1, Math.round(crop.width * rh / crop.height)); }
    else throw new Error("resize needs a width and/or height.");
    positive("resize width", outW); positive("resize height", outH);
  }

  const canvas = makeCanvas(outW, outH);
  const ctx = canvas.getContext("2d");
  if (fmt.ext === "jpg") { ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, outW, outH); }
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, crop.x, crop.y, crop.width, crop.height, 0, 0, outW, outH);

  const hasFilter = filter && (filter.brightness || filter.contrast || filter.grayscale || filter.sepia);
  if (hasFilter) {
    const imageData = ctx.getImageData(0, 0, outW, outH);
    applyFilterPixels(imageData.data, filter);
    ctx.putImageData(imageData, 0, 0);
  }
  const blob = await canvasToBlob(canvas, fmt.mime, quality);
  return { name: `${baseName(file)}-edited.${fmt.ext}`, blob, width: outW, height: outH };
}

/**
 * Compress an image to at most targetKB (KiB) by binary-searching encoder
 * quality, then downscaling if even the lowest quality is too big.
 * Note: PNG ignores quality, so PNG targets are met by downscaling only —
 * jpg/webp reach much smaller sizes.
 * @returns {{name, blob, width, height, quality, withinTarget}}
 */
export async function compressToTarget(file, { targetKB, format = "jpg" } = {}) {
  positive("targetKB", targetKB);
  const fmt = formatOf(format);
  const targetBytes = Math.round(targetKB * 1024);
  const { source, width: srcW, height: srcH } = await loadImage(file);

  let scale = 1;
  let best = null;
  for (let attempt = 0; attempt < 8; attempt++) {
    const w = Math.max(16, Math.round(srcW * scale));
    const h = Math.max(16, Math.round(srcH * scale));
    const canvas = makeCanvas(w, h);
    const ctx = canvas.getContext("2d");
    if (fmt.ext === "jpg") { ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, w, h); }
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(source, 0, 0, w, h);

    if (fmt.ext === "png") {
      const blob = await canvasToBlob(canvas, fmt.mime);
      best = { blob, width: w, height: h, quality: null };
      if (blob.size <= targetBytes) break;
      scale *= Math.sqrt(targetBytes / blob.size) * 0.95;
      continue;
    }

    const cache = new Map();
    const encode = async (q) => {
      const key = q.toFixed(4);
      if (!cache.has(key)) cache.set(key, await canvasToBlob(canvas, fmt.mime, q));
      return cache.get(key).size;
    };
    const quality = await targetQualitySearch(encode, targetBytes);
    const blob = cache.get(quality.toFixed(4)) || await canvasToBlob(canvas, fmt.mime, quality);
    best = { blob, width: w, height: h, quality };
    if (blob.size <= targetBytes) break;
    // Even min quality too big: shrink dimensions proportionally and retry.
    scale *= Math.sqrt(targetBytes / blob.size) * 0.92;
    if (w <= 16 || h <= 16) break;
  }
  return {
    name: `${baseName(file)}-${targetKB}kb.${fmt.ext}`,
    blob: best.blob,
    width: best.width,
    height: best.height,
    quality: best.quality,
    withinTarget: best.blob.size <= targetBytes,
  };
}

const FAVICON_SIZES = [16, 32, 48, 180, 192, 512];

/**
 * Build a favicon pack ZIP: favicon.ico (16/32/48), PNGs at
 * 16/32/48/180 (apple-touch-icon)/192/512, site.webmanifest, and a
 * README-snippet.txt with the HTML <link> tags to paste.
 * The source image is centre-cropped square.
 */
export async function faviconPack(file) {
  const { source, width: srcW, height: srcH } = await loadImage(file);
  const pngs = new Map();
  for (const size of FAVICON_SIZES) {
    const canvas = makeCanvas(size, size);
    const ctx = canvas.getContext("2d");
    ctx.imageSmoothingQuality = "high";
    drawCover(ctx, source, srcW, srcH, { x: 0, y: 0, width: size, height: size });
    pngs.set(size, await canvasToBlob(canvas, "image/png"));
  }
  const icoEntries = [];
  for (const size of [16, 32, 48]) {
    icoEntries.push({ size, png: new Uint8Array(await pngs.get(size).arrayBuffer()) });
  }
  const manifest = {
    name: "",
    short_name: "",
    icons: [
      { src: "/android-chrome-192x192.png", sizes: "192x192", type: "image/png" },
      { src: "/android-chrome-512x512.png", sizes: "512x512", type: "image/png" },
    ],
    theme_color: "#ffffff",
    background_color: "#ffffff",
    display: "standalone",
  };
  const snippet = [
    "<!-- Paste into your site's <head> -->",
    '<link rel="icon" href="/favicon.ico" sizes="48x48">',
    '<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png">',
    '<link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png">',
    '<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">',
    '<link rel="manifest" href="/site.webmanifest">',
    "",
    "Copy all files from this ZIP to your website root, and set your",
    "site name in site.webmanifest.",
  ].join("\n");

  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  zip.file("favicon.ico", icoFromPngs(icoEntries));
  zip.file("favicon-16x16.png", pngs.get(16));
  zip.file("favicon-32x32.png", pngs.get(32));
  zip.file("favicon-48x48.png", pngs.get(48));
  zip.file("apple-touch-icon.png", pngs.get(180));
  zip.file("android-chrome-192x192.png", pngs.get(192));
  zip.file("android-chrome-512x512.png", pngs.get(512));
  zip.file("site.webmanifest", JSON.stringify(manifest, null, 2));
  zip.file("README-snippet.txt", snippet);
  const blob = await zip.generateAsync({ type: "blob" });
  return { name: "favicon-pack.zip", blob };
}

/**
 * Combine 2-4 images into one collage (see collageLayout for layouts).
 * Each image is cover-cropped into its cell. `layout` is accepted for UI
 * compatibility ("grid" default; layout is chosen by image count).
 */
export async function collageImages(files, {
  layout = "grid", width = 1600, height = 1600, gap = 12,
  format = "jpg", quality = 0.92,
} = {}) {
  if (!Array.isArray(files) || files.length < 2 || files.length > 4) {
    throw new Error("Choose 2 to 4 images for a collage.");
  }
  void layout;
  const fmt = formatOf(format);
  const rects = collageLayout(files.length, width, height, gap);
  const canvas = makeCanvas(width, height);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  ctx.imageSmoothingQuality = "high";
  for (let i = 0; i < files.length; i++) {
    const { source, width: srcW, height: srcH } = await loadImage(files[i]);
    drawCover(ctx, source, srcW, srcH, rects[i]);
  }
  const blob = await canvasToBlob(canvas, fmt.mime, quality);
  return { name: `collage.${fmt.ext}`, blob, width, height };
}
