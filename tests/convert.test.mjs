// ConvertHive conversion test harness — run: node tests/convert.test.mjs
// Generates real sample files and runs EVERY client-side conversion that can
// run outside a browser, validating output format (magic bytes / parseability).
// Browser-only paths (canvas images, HEIC decode, OCR, audio/video decode)
// are covered by unit tests of their pure helpers + catalogue consistency.
import assert from "node:assert";
import JSZip from "jszip";
import * as XLSX from "xlsx";
import { PDFDocument, StandardFonts } from "pdf-lib";
import {
  convertFile, mergePdfs, zipResults, textToDocx, pptxToText, odtToText,
  epubToText, rtfToText, legacyDocToText, summariseText, encodeWav,
  parseSvgSize, removeBackgroundPixels, parseCsv, objectsToCsv, jsonToXml,
  xmlToJson, markdownToHtml, htmlToText,
} from "../lib/convert.js";
import { CATALOGUE, OUTPUTS } from "../lib/catalogue.js";

let pass = 0, fail = 0;
const results = [];
async function test(name, fn) {
  try { await fn(); pass++; results.push(`PASS  ${name}`); }
  catch (e) { fail++; results.push(`FAIL  ${name} — ${e.message}`); }
}
function fakeFile(name, content, type = "") {
  const blob = content instanceof Blob ? content : new Blob([content], { type });
  Object.defineProperty(blob, "name", { value: name });
  return blob;
}
const head = async (blob, n = 5) =>
  Buffer.from(await blob.slice(0, n).arrayBuffer()).toString("latin1");
async function expectPdf(r) { assert.equal(await head(r.blob, 4), "%PDF", "PDF magic"); assert.ok(r.name.endsWith(".pdf")); }
async function expectZip(r, ext) {
  assert.equal(await head(r.blob, 2), "PK", "ZIP magic");
  const zip = await JSZip.loadAsync(await r.blob.arrayBuffer());
  assert.ok(Object.keys(zip.files).length > 0, "zip has entries");
  if (ext) assert.ok(r.name.endsWith(ext), r.name);
  return zip;
}
const text = async (r) => r.blob.text();

/* ---- sample files ---- */
const docxSample = (await textToDocx("Hello ConvertHive\nThis is a Word sample with enough text to summarise. It has several sentences. Conversion must work. Every feature is free.", "sample.docx"));
const docxFile = fakeFile("sample.docx", docxSample.blob);

async function makePptx() {
  const zip = new JSZip();
  zip.file("ppt/slides/slide1.xml", `<p:sld xmlns:p="x" xmlns:a="y"><p:cSld><p:spTree><p:sp><p:txBody><a:p><a:r><a:t>Quarterly Results</a:t></a:r></a:p><a:p><a:r><a:t>Revenue grew strongly</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>`);
  zip.file("ppt/slides/slide2.xml", `<p:sld xmlns:p="x" xmlns:a="y"><p:cSld><p:spTree><p:sp><p:txBody><a:p><a:r><a:t>Thank you</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>`);
  return zip.generateAsync({ type: "arraybuffer" });
}
async function makeOdt() {
  const zip = new JSZip();
  zip.file("mimetype", "application/vnd.oasis.opendocument.text");
  zip.file("content.xml", `<office:document-content xmlns:office="x" xmlns:text="y"><office:body><office:text><text:h>ODT Heading</text:h><text:p>OpenDocument body text.</text:p></office:text></office:body></office:document-content>`);
  return zip.generateAsync({ type: "arraybuffer" });
}
async function makeEpub() {
  const zip = new JSZip();
  zip.file("mimetype", "application/epub+zip");
  zip.file("META-INF/container.xml", `<container><rootfiles><rootfile full-path="OEBPS/content.opf"/></rootfiles></container>`);
  zip.file("OEBPS/content.opf", `<package><manifest><item id="c1" href="ch1.xhtml"/><item id="c2" href="ch2.xhtml"/></manifest><spine><itemref idref="c1"/><itemref idref="c2"/></spine></package>`);
  zip.file("OEBPS/ch1.xhtml", `<html><body><h1>Chapter One</h1><p>It begins here.</p></body></html>`);
  zip.file("OEBPS/ch2.xhtml", `<html><body><p>Chapter two text.</p></body></html>`);
  return zip.generateAsync({ type: "arraybuffer" });
}
async function makePdf(pages = 2) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 1; i <= pages; i++) {
    const page = doc.addPage([595, 842]);
    page.drawText(`ConvertHive PDF page ${i}. Conversion testing is important. Every feature must work properly for every user.`, { x: 48, y: 780, size: 12, font, maxWidth: 500 });
  }
  return doc.save();
}
function makeXlsx() {
  const ws = XLSX.utils.aoa_to_sheet([["Name", "Score"], ["Ada", 10], ["Grace", 9]]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Sheet1");
  return XLSX.write(wb, { bookType: "xlsx", type: "array" });
}
const pdfBytes = await makePdf(2);
const pdfFile = () => fakeFile("sample.pdf", new Blob([pdfBytes], { type: "application/pdf" }));
const xlsxFile = () => fakeFile("sample.xlsx", new Blob([makeXlsx()]));

/* ---- catalogue consistency ---- */
await test("catalogue: every entry is free (working/browser, none server/Pro)", async () => {
  for (const t of CATALOGUE) assert.ok(["working", "browser"].includes(t.status), `${t.from}->${t.to} ${t.status}`);
});
await test("catalogue: every advertised conversion exists in OUTPUTS (or Merge)", async () => {
  const special = { Merge: null, Split: "split-zip", Rotate: "rotate-pdf", Compress: "compress-pdf",
    "Remove BG": "remove-bg", "Text (OCR)": "ocr-txt", "Word (OCR)": "ocr-docx",
    Summary: "summary-txt", "Summary (AI)": "summary-txt", Image: "jpg" };
  for (const t of CATALOGUE) {
    const from = t.from.toLowerCase();
    const to = t.to in special ? special[t.to] : t.to.toLowerCase();
    if (to === null) continue;
    const outs = OUTPUTS[from] || OUTPUTS[t.from === "Image" || t.from === "Scan" ? "png" : from] || [];
    assert.ok(outs.includes(to), `${t.from}->${t.to} (${to}) not in OUTPUTS[${from}]`);
  }
});

/* ---- documents ---- */
for (const to of ["pdf", "txt", "html", "summary-txt"])
  await test(`DOCX -> ${to}`, async () => {
    const r = await convertFile(docxFile, to);
    if (to === "pdf") await expectPdf(r);
    else assert.ok((await text(r)).includes("ConvertHive") || (await text(r)).length > 10);
  });
const pptxBuf = await makePptx();
await test("PPTX text extraction (slide order + text)", async () => {
  const t = await pptxToText(pptxBuf);
  assert.ok(t.includes("Slide 1") && t.includes("Quarterly Results") && t.includes("Slide 2"));
});
for (const to of ["pdf", "txt", "html", "docx"])
  await test(`PPTX -> ${to}`, async () => {
    const r = await convertFile(fakeFile("deck.pptx", new Blob([pptxBuf])), to);
    if (to === "pdf") await expectPdf(r);
    else if (to === "docx") await expectZip(r, ".docx");
    else assert.ok((await text(r)).includes("Quarterly"));
  });
const odtBuf = await makeOdt();
await test("ODT text extraction", async () => assert.ok((await odtToText(odtBuf)).includes("ODT Heading")));
for (const to of ["pdf", "docx", "txt"])
  await test(`ODT -> ${to}`, async () => {
    const r = await convertFile(fakeFile("doc.odt", new Blob([odtBuf])), to);
    if (to === "pdf") await expectPdf(r); else if (to === "docx") await expectZip(r, ".docx");
    else assert.ok((await text(r)).includes("OpenDocument"));
  });
const epubBuf = await makeEpub();
await test("EPUB spine-order text extraction", async () => {
  const t = await epubToText(epubBuf);
  assert.ok(t.indexOf("Chapter One") < t.indexOf("Chapter two"));
});
for (const to of ["pdf", "txt", "docx"])
  await test(`EPUB -> ${to}`, async () => {
    const r = await convertFile(fakeFile("book.epub", new Blob([epubBuf])), to);
    if (to === "pdf") await expectPdf(r); else if (to === "docx") await expectZip(r, ".docx");
    else assert.ok((await text(r)).includes("Chapter One"));
  });
const rtf = String.raw`{\rtf1\ansi{\fonttbl{\f0 Arial;}}\f0\fs24 Hello RTF world.\par Second line here.}`;
await test("RTF text extraction", async () => assert.ok(rtfToText(rtf).includes("Hello RTF world")));
for (const to of ["pdf", "docx", "txt"])
  await test(`RTF -> ${to}`, async () => {
    const r = await convertFile(fakeFile("doc.rtf", rtf), to);
    if (to === "pdf") await expectPdf(r); else if (to === "docx") await expectZip(r, ".docx");
    else assert.ok((await text(r)).includes("Hello RTF"));
  });
await test("legacy DOC text extraction (UTF-16 runs)", async () => {
  const str = "Legacy Word document text here";
  const buf = new ArrayBuffer(str.length * 2 + 16);
  const v = new Uint8Array(buf);
  [...str].forEach((c, i) => { v[16 + i * 2] = c.charCodeAt(0); });
  assert.ok(legacyDocToText(buf).includes("Legacy Word"));
  const r = await convertFile(fakeFile("old.doc", new Blob([buf])), "pdf");
  await expectPdf(r);
});
for (const [from, content] of [["txt", "Plain text sample. More sentences follow here for summary testing purposes today."],
                               ["md", "# Title\n\nSome **bold** markdown text."],
                               ["html", "<html><body><h1>Hi</h1><p>HTML body text.</p><script>x()</script></body></html>"]]) {
  for (const to of OUTPUTS[from]) {
    await test(`${from.toUpperCase()} -> ${to}`, async () => {
      const r = await convertFile(fakeFile(`sample.${from}`, content), to);
      if (to === "pdf") await expectPdf(r);
      else if (to === "docx") await expectZip(r, ".docx");
      else assert.ok((await text(r)).length > 3);
    });
  }
}

/* ---- PDF ---- */
for (const to of ["txt", "docx", "html", "md", "summary-txt", "split-zip", "rotate-pdf", "compress-pdf"]) {
  await test(`PDF -> ${to}`, async () => {
    const r = await convertFile(pdfFile(), to);
    if (to === "docx") { const z = await expectZip(r, ".docx"); assert.ok(z.file("word/document.xml")); }
    else if (to === "split-zip") { const z = await expectZip(r, ".zip"); assert.equal(Object.keys(z.files).length, 2); }
    else if (to === "rotate-pdf" || to === "compress-pdf") await expectPdf(r);
    else assert.ok((await text(r)).includes("ConvertHive") || (await text(r)).length > 10, await text(r));
  });
}
await test("PDF merge (2 files -> 4 pages)", async () => {
  const r = await mergePdfs([pdfFile(), pdfFile()]);
  await expectPdf(r);
  const doc = await PDFDocument.load(await r.blob.arrayBuffer());
  assert.equal(doc.getPageCount(), 4);
});
await test("PDF rotate actually rotates", async () => {
  const r = await convertFile(pdfFile(), "rotate-pdf");
  const doc = await PDFDocument.load(await r.blob.arrayBuffer());
  assert.equal(doc.getPages()[0].getRotation().angle, 90);
});

/* ---- spreadsheet / data ---- */
for (const to of OUTPUTS.xlsx) {
  await test(`XLSX -> ${to}`, async () => {
    const r = await convertFile(xlsxFile(), to);
    if (to === "pdf") await expectPdf(r);
    else if (to === "docx") await expectZip(r, ".docx");
    else if (to === "json") assert.equal(JSON.parse(await text(r))[0].Name, "Ada");
    else assert.ok((await text(r)).includes("Ada"));
  });
}
const csv = 'Name,Note\nAda,"hello, world"\nGrace,plain\n';
for (const to of OUTPUTS.csv) {
  await test(`CSV -> ${to}`, async () => {
    const r = await convertFile(fakeFile("data.csv", csv), to);
    if (to === "pdf") await expectPdf(r);
    else if (to === "xlsx" || to === "docx") await expectZip(r);
    else if (to === "json") assert.equal(JSON.parse(await text(r))[0].Note, "hello, world");
    else assert.ok((await text(r)).includes("Ada"));
  });
}
const json = JSON.stringify([{ name: "Ada", score: 10 }, { name: "Grace", score: 9 }]);
for (const to of OUTPUTS.json) {
  await test(`JSON -> ${to}`, async () => {
    const r = await convertFile(fakeFile("data.json", json), to);
    if (to === "pdf") await expectPdf(r);
    else if (to === "xlsx") await expectZip(r, ".xlsx");
    else assert.ok((await text(r)).includes("Ada"));
  });
}
const xml = `<people><person><name>Ada</name><score>10</score></person><person><name>Grace</name><score>9</score></person></people>`;
for (const to of OUTPUTS.xml) {
  await test(`XML -> ${to}`, async () => {
    const r = await convertFile(fakeFile("data.xml", xml), to);
    assert.ok((await text(r)).includes("Ada"));
    if (to === "json") JSON.parse(await text(r));
  });
}
await test("YAML -> json", async () => {
  const r = await convertFile(fakeFile("c.yaml", "name: ConvertHive\nfree: yes\n"), "json");
  assert.equal(JSON.parse(await text(r)).name, "ConvertHive");
});
await test("ZIP -> contents txt", async () => {
  const zip = new JSZip(); zip.file("a.txt", "hi"); zip.file("dir/b.txt", "yo");
  const buf = await zip.generateAsync({ type: "arraybuffer" });
  const r = await convertFile(fakeFile("files.zip", new Blob([buf])), "txt");
  assert.ok((await text(r)).includes("dir/b.txt"));
});
await test("zipResults batch ZIP", async () => {
  const blob = await zipResults([{ blob: new Blob(["a"]), name: "a.txt" }, { blob: new Blob(["b"]), name: "a.txt" }]);
  const zip = await JSZip.loadAsync(await blob.arrayBuffer());
  assert.equal(Object.keys(zip.files).length, 2);
});

/* ---- pure helpers (browser paths) ---- */
await test("parseCsv quoted commas", async () => assert.equal(parseCsv(csv)[1][1], "hello, world"));
await test("objectsToCsv + jsonToXml + xmlToJson roundtrip", async () => {
  assert.ok(objectsToCsv([{ a: 1 }]).includes("a"));
  assert.ok(jsonToXml({ a: "x&y" }).includes("x&amp;y"));
  assert.equal(xmlToJson(xml).people.person[0].name, "Ada");
});
await test("markdownToHtml + htmlToText", async () => {
  assert.ok(markdownToHtml("# Hi\n\n**bold**").includes("<h1>Hi</h1>"));
  assert.equal(htmlToText("<p>Hello <b>world</b></p><script>bad</script>"), "Hello world");
});
await test("summariseText picks sentences", async () => {
  const s = summariseText("Cats are small animals. Dogs are loyal animals. ".repeat(6), 3);
  assert.ok(s.length > 10 && s.length < 400);
});
await test("encodeWav produces valid RIFF/WAVE", async () => {
  const wav = encodeWav([new Float32Array(4410).fill(0.1)], 44100);
  const headStr = Buffer.from(wav.slice(0, 12)).toString("latin1");
  assert.ok(headStr.startsWith("RIFF") && headStr.includes("WAVE"));
  assert.equal(wav.byteLength, 44 + 4410 * 2);
});
await test("parseSvgSize viewBox + upscale small", async () => {
  const { width, height } = parseSvgSize(`<svg viewBox="0 0 100 50"></svg>`);
  assert.equal(width, 512); assert.equal(height, 256);
});
await test("removeBackgroundPixels makes corners transparent", async () => {
  const w = 4, h = 4, data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < data.length; i += 4) { data[i] = 255; data[i+1] = 255; data[i+2] = 255; data[i+3] = 255; }
  const c = (1 * w + 1) * 4; data[c] = 200; data[c+1] = 0; data[c+2] = 0;
  removeBackgroundPixels(data, w, h);
  assert.equal(data[3], 0, "corner transparent");
  assert.equal(data[c + 3], 255, "subject opaque");
});
await test("textToDocx is valid OOXML zip", async () => {
  const z = await expectZip(docxSample, ".docx");
  assert.ok(z.file("[Content_Types].xml") && z.file("word/document.xml"));
  assert.ok((await z.file("word/document.xml").async("string")).includes("Hello ConvertHive"));
});
await test("unsupported format gives clear error (not fake success)", async () => {
  await assert.rejects(() => convertFile(fakeFile("x.mobi", "data"), "pdf"), /not supported/);
});

console.log(results.join("\n"));
console.log(`\n${pass} passed, ${fail} failed, ${pass + fail} total`);
process.exit(fail ? 1 : 0);
