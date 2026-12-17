// ConvertHive PDF + image editor engine tests — run: node tests/features.test.mjs
// Generates a real 3-page PDF with an AcroForm and exercises every exported
// pdf-editor function, plus the pure image-editor helpers (canvas functions
// are browser-only and only checked for existence here).
import assert from "node:assert";
import { PDFDocument, StandardFonts, decodePDFRawStream } from "pdf-lib";
import {
  pdfInfo, pdfAddText, pdfWatermark, pdfPageNumbers, pdfReorderDelete,
  pdfRotatePages, pdfSign, pdfFillForm, pdfSetMetadata,
  PDF_ENCRYPTION_NOTE, pdfProtectNote,
} from "../lib/pdf-editor.js";
import {
  CROP_PRESETS, RESIZE_PRESETS, cropRect, fitSize, applyFilterPixels,
  targetQualitySearch, icoFromPngs, collageLayout,
  editImage, compressToTarget, faviconPack, collageImages,
} from "../lib/image-editor.js";

let pass = 0, fail = 0;
const results = [];
async function test(name, fn) {
  try { await fn(); pass++; results.push(`PASS  ${name}`); }
  catch (e) { fail++; results.push(`FAIL  ${name} — ${e.message}`); }
}
function fakeFile(name, content, type = "application/pdf") {
  const blob = content instanceof Blob ? content : new Blob([content], { type });
  Object.defineProperty(blob, "name", { value: name });
  return blob;
}
const loadOut = async (r) => {
  assert.ok(r.name.endsWith(".pdf"), r.name);
  const bytes = new Uint8Array(await r.blob.arrayBuffer());
  assert.equal(Buffer.from(bytes.slice(0, 4)).toString("latin1"), "%PDF", "PDF magic");
  return PDFDocument.load(bytes);
};
// Decoded page content streams as text; drawn text appears as hex <...> Tj.
async function contentOf(r) {
  const doc = await loadOut(r);
  let text = "";
  for (const page of doc.getPages()) {
    const contents = page.node.Contents();
    const refs = contents?.asArray ? contents.asArray() : contents ? [contents] : [];
    for (const ref of refs) {
      const stream = doc.context.lookup(ref);
      try { text += Buffer.from(decodePDFRawStream(stream).decode()).toString("latin1"); }
      catch { /* non-stream entry */ }
    }
  }
  return text;
}
const hexOf = (s) => [...s].map((c) => c.charCodeAt(0).toString(16).padStart(2, "0")).join("").toUpperCase();
const hasText = (content, s) =>
  content.includes(s) || content.toUpperCase().includes(hexOf(s));

/* ---- sample: 3 pages (widths 300/400/500) + AcroForm ---- */
async function makeSample() {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const labels = ["PageOne", "PageTwo", "PageThree"];
  [300, 400, 500].forEach((w, i) => {
    const page = doc.addPage([w, 600]);
    page.drawText(labels[i], { x: 40, y: 520, size: 20, font });
  });
  const form = doc.getForm();
  const name = form.createTextField("fullName");
  name.setText("Initial Name");
  name.addToPage(doc.getPage(0), { x: 40, y: 440, width: 200, height: 24 });
  const agree = form.createCheckBox("agree");
  agree.addToPage(doc.getPage(0), { x: 40, y: 400, width: 18, height: 18 });
  const color = form.createDropdown("color");
  color.addOptions(["Red", "Green", "Blue"]);
  color.addToPage(doc.getPage(0), { x: 40, y: 350, width: 160, height: 24 });
  doc.setTitle("Sample Doc");
  return fakeFile("sample.pdf", await doc.save());
}
const sample = await makeSample();

/* ---- pdfInfo ---- */
await test("pdfInfo: pages, size, form fields", async () => {
  const info = await pdfInfo(sample);
  assert.equal(info.pages, 3);
  assert.equal(info.width, 300);
  assert.equal(info.height, 600);
  assert.deepEqual(info.pageSizes.map((p) => p.width), [300, 400, 500]);
  const byName = Object.fromEntries(info.fields.map((f) => [f.name, f]));
  assert.equal(byName.fullName.type, "text");
  assert.equal(byName.fullName.value, "Initial Name");
  assert.equal(byName.agree.type, "checkbox");
  assert.equal(byName.agree.value, false);
  assert.equal(byName.color.type, "dropdown");
});

/* ---- pdfAddText ---- */
await test("pdfAddText: text present, pages unchanged", async () => {
  const r = await pdfAddText(sample, { text: "HelloEditor", page: 2, x: 50, y: 60, size: 16, color: "#cc0000" });
  assert.equal((await loadOut(r)).getPageCount(), 3);
  assert.ok(hasText(await contentOf(r), "HelloEditor"), "drawn text in content stream");
});
await test("pdfAddText: bad page / empty text rejected", async () => {
  await assert.rejects(() => pdfAddText(sample, { text: "x", page: 9 }), /does not exist/);
  await assert.rejects(() => pdfAddText(sample, { text: "  " }), /enter some text/);
});

/* ---- pdfWatermark / pdfPageNumbers ---- */
await test("pdfWatermark: valid PDF, text on pages", async () => {
  const r = await pdfWatermark(sample, { text: "CONFIDENTIAL" });
  assert.equal((await loadOut(r)).getPageCount(), 3);
  assert.ok(hasText(await contentOf(r), "CONFIDENTIAL"));
});
await test("pdfPageNumbers: format + startAt applied", async () => {
  const r = await pdfPageNumbers(sample, { position: "bottom-center", startAt: 5, format: "Page {n} of {total}" });
  const content = await contentOf(r);
  assert.ok(hasText(content, "Page 5 of 3"), "first page label");
  assert.ok(hasText(content, "Page 7 of 3"), "last page label");
  await assert.rejects(() => pdfPageNumbers(sample, { position: "middle" }), /Invalid position/);
});

/* ---- pdfReorderDelete ---- */
await test("pdfReorderDelete: reorder + delete by omission", async () => {
  const r = await pdfReorderDelete(sample, { order: [3, 1] });
  const doc = await loadOut(r);
  assert.equal(doc.getPageCount(), 2);
  assert.deepEqual(doc.getPages().map((p) => p.getSize().width), [500, 300]);
  assert.equal(doc.getTitle(), "Sample Doc", "metadata preserved");
});
await test("pdfReorderDelete: invalid orders rejected", async () => {
  await assert.rejects(() => pdfReorderDelete(sample, { order: [] }), /at least one page/);
  await assert.rejects(() => pdfReorderDelete(sample, { order: [1, 4] }), /does not exist/);
  await assert.rejects(() => pdfReorderDelete(sample, { order: [1, 1] }), /twice/);
  await assert.rejects(() => pdfReorderDelete(sample, { order: [1.5] }), /does not exist/);
});

/* ---- pdfRotatePages ---- */
await test("pdfRotatePages: all / subset / cumulative", async () => {
  let doc = await loadOut(await pdfRotatePages(sample, { pages: "all", angle: 90 }));
  assert.deepEqual(doc.getPages().map((p) => p.getRotation().angle), [90, 90, 90]);
  doc = await loadOut(await pdfRotatePages(sample, { pages: [2], angle: 180 }));
  assert.deepEqual(doc.getPages().map((p) => p.getRotation().angle), [0, 180, 0]);
  const once = await pdfRotatePages(sample, { pages: [1], angle: 90 });
  doc = await loadOut(await pdfRotatePages(fakeFile("once.pdf", once.blob), { pages: [1], angle: 90 }));
  assert.equal(doc.getPage(0).getRotation().angle, 180, "rotation adds to existing");
  await assert.rejects(() => pdfRotatePages(sample, { angle: 45 }), /multiple of 90/);
});

/* ---- pdfSign ---- */
const PNG_1X1 = Uint8Array.from(Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=",
  "base64"));
await test("pdfSign: typed name + line/date", async () => {
  const r = await pdfSign(sample, { typedName: "Ada Lovelace", page: 3, date: "2026-12-17" });
  assert.equal((await loadOut(r)).getPageCount(), 3);
  const content = await contentOf(r);
  assert.ok(hasText(content, "Ada Lovelace"), "typed signature drawn");
  assert.ok(hasText(content, "Signed: 2026-12-17"), "date drawn");
});
await test("pdfSign: PNG signature embedded", async () => {
  const r = await pdfSign(sample, { signaturePng: PNG_1X1, page: 1, x: 40, y: 480, width: 120 });
  assert.equal((await loadOut(r)).getPageCount(), 3);
  assert.ok(hasText(await contentOf(r), "Signed:"), "line/date under PNG");
  await assert.rejects(() => pdfSign(sample, {}), /Draw a signature or type/);
  await assert.rejects(
    () => pdfSign(sample, { signaturePng: new Uint8Array([1, 2, 3]) }), /could not be read/);
});

/* ---- pdfFillForm ---- */
await test("pdfFillForm: text + checkbox + dropdown", async () => {
  const r = await pdfFillForm(sample, { values: { fullName: "Grace Hopper", agree: true, color: "Green" } });
  const form = (await loadOut(r)).getForm();
  assert.equal(form.getTextField("fullName").getText(), "Grace Hopper");
  assert.equal(form.getCheckBox("agree").isChecked(), true);
  assert.deepEqual(form.getDropdown("color").getSelected(), ["Green"]);
});
await test("pdfFillForm: flatten removes fields; unknown field rejected", async () => {
  const r = await pdfFillForm(sample, { values: { fullName: "Flat" }, flatten: true });
  assert.equal((await loadOut(r)).getForm().getFields().length, 0);
  await assert.rejects(
    () => pdfFillForm(sample, { values: { nope: "x" } }), /does not exist.*fullName/s);
});

/* ---- pdfSetMetadata + encryption note ---- */
await test("pdfSetMetadata: title/author/subject/keywords", async () => {
  const r = await pdfSetMetadata(sample, {
    title: "New Title", author: "Syntax Hive", subject: "Testing",
    keywords: "pdf, editor, converthive",
  });
  const doc = await loadOut(r);
  assert.equal(doc.getTitle(), "New Title");
  assert.equal(doc.getAuthor(), "Syntax Hive");
  assert.equal(doc.getSubject(), "Testing");
  assert.ok(doc.getKeywords().includes("editor"));
  await assert.rejects(() => pdfSetMetadata(sample, {}), /at least one/);
});
await test("PDF_ENCRYPTION_NOTE: honest, no fake protection", () => {
  assert.equal(typeof PDF_ENCRYPTION_NOTE, "string");
  assert.match(PDF_ENCRYPTION_NOTE, /cannot encrypt|not available/i);
  assert.equal(pdfProtectNote, PDF_ENCRYPTION_NOTE);
});
await test("corrupt PDF rejected clearly", async () => {
  await assert.rejects(() => pdfInfo(fakeFile("bad.pdf", "not a pdf")), /Could not open this PDF/);
});

/* ---- image pure helpers ---- */
await test("presets: passport/instagram/story/youtube/banner present", () => {
  const byId = Object.fromEntries(RESIZE_PRESETS.map((p) => [p.id, p]));
  assert.deepEqual([byId.passport.width, byId.passport.height], [413, 531]);
  assert.deepEqual([byId["instagram-post"].width, byId["instagram-post"].height], [1080, 1080]);
  assert.deepEqual([byId["instagram-story"].width, byId["instagram-story"].height], [1080, 1920]);
  assert.deepEqual([byId["youtube-thumbnail"].width, byId["youtube-thumbnail"].height], [1280, 720]);
  assert.deepEqual([byId["youtube-banner"].width, byId["youtube-banner"].height], [2560, 1440]);
  assert.ok(CROP_PRESETS.some((p) => p.id === "1:1" && p.aspectW === 1));
  assert.ok(CROP_PRESETS.some((p) => p.id === "passport"));
});
await test("cropRect: centred, correct aspect", () => {
  assert.deepEqual(cropRect(1000, 500, 1, 1), { x: 250, y: 0, width: 500, height: 500 });
  assert.deepEqual(cropRect(500, 1000, 16, 9), { x: 0, y: 359, width: 500, height: 281 });
  assert.deepEqual(cropRect(800, 600, 4, 3), { x: 0, y: 0, width: 800, height: 600 });
  assert.throws(() => cropRect(0, 100, 1, 1), /positive/);
});
await test("fitSize: fits box, keeps aspect, never upscales", () => {
  assert.deepEqual(fitSize(2000, 1000, 1000, 1000), { width: 1000, height: 500 });
  assert.deepEqual(fitSize(100, 50, 1000, 1000), { width: 100, height: 50 });
  assert.deepEqual(fitSize(400, 1200, 300, 300), { width: 100, height: 300 });
});
await test("applyFilterPixels: brightness/contrast/grayscale/sepia", () => {
  const px = () => new Uint8ClampedArray([100, 150, 200, 255]);
  let d = applyFilterPixels(px(), { brightness: 20 }); // +51
  assert.deepEqual([...d], [151, 201, 251, 255]);
  d = applyFilterPixels(px(), { grayscale: true });
  assert.ok(d[0] === d[1] && d[1] === d[2], "gray channels equal");
  assert.equal(d[3], 255, "alpha untouched");
  d = applyFilterPixels(new Uint8ClampedArray([128, 128, 128, 255]), { contrast: 50 });
  assert.deepEqual([...d], [128, 128, 128, 255], "mid-gray unchanged by contrast");
  d = applyFilterPixels(px(), { sepia: true });
  assert.ok(d[0] > d[2], "sepia warms (R > B)");
  assert.throws(() => applyFilterPixels(px(), { brightness: 200 }), /-100 and 100/);
  assert.throws(() => applyFilterPixels(new Uint8ClampedArray(3), {}), /multiple of 4/);
});
await test("targetQualitySearch: binary search with fake encoder", async () => {
  const encode = async (q) => Math.round(q * 100000); // size grows with q
  const q = await targetQualitySearch(encode, 50000);
  assert.ok(q <= 0.5 && q > 0.48, `best q ~0.5, got ${q}`);
  assert.equal(await targetQualitySearch(encode, 200000), 0.95, "maxQ when it fits");
  assert.equal(await targetQualitySearch(encode, 100), 0.05, "minQ when nothing fits");
  const q2 = await targetQualitySearch(async (qq) => ({ size: qq * 1000 }), 250);
  assert.ok(q2 <= 0.25 && q2 > 0.24, "object-with-size encoder supported");
});
await test("icoFromPngs: magic, count, offsets point at PNGs", () => {
  const ico = icoFromPngs([
    { size: 16, png: PNG_1X1 }, { size: 32, png: PNG_1X1 }, { size: 256, png: PNG_1X1 },
  ]);
  assert.deepEqual([...ico.slice(0, 4)], [0, 0, 1, 0], "ICO magic");
  const view = new DataView(ico.buffer, ico.byteOffset, ico.byteLength);
  assert.equal(view.getUint16(4, true), 3, "entry count");
  assert.equal(ico[6], 16); assert.equal(ico[6 + 16], 32);
  assert.equal(ico[6 + 32], 0, "256 stored as 0");
  for (let i = 0; i < 3; i++) {
    const len = view.getUint32(6 + i * 16 + 8, true);
    const off = view.getUint32(6 + i * 16 + 12, true);
    assert.equal(len, PNG_1X1.length);
    assert.deepEqual([...ico.slice(off, off + 4)], [0x89, 0x50, 0x4e, 0x47], "PNG at offset");
  }
  assert.throws(() => icoFromPngs([{ size: 16, png: new Uint8Array([1, 2]) }]), /not a PNG/);
  assert.throws(() => icoFromPngs([]), /at least one/);
});
await test("collageLayout: 2/3/4 rects inside bounds with gaps", () => {
  for (const count of [2, 3, 4]) {
    const rects = collageLayout(count, 1000, 800, 10);
    assert.equal(rects.length, count);
    for (const r of rects) {
      assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.width <= 1000 && r.y + r.height <= 800, JSON.stringify(r));
      assert.ok(r.width > 0 && r.height > 0);
    }
  }
  const [a, b] = collageLayout(2, 1000, 800, 10);
  assert.equal(b.x - (a.x + a.width), 10, "gap between cells");
  assert.equal(collageLayout(4, 1000, 800, 10)[3].y, 405);
  assert.throws(() => collageLayout(5, 100, 100), /2 to 4/);
});
await test("browser image functions exported (canvas, not run in Node)", () => {
  for (const fn of [editImage, compressToTarget, faviconPack, collageImages]) {
    assert.equal(typeof fn, "function");
  }
});

console.log(results.join("\n"));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
