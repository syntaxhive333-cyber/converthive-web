// ConvertHive server API + SEO + account tests — run: node tests/server.test.mjs
// Exercises lib/seo.js, lib/account.js and the exact request handler behind
// POST /api/convert (lib/server-convert.js) in plain Node, including a sweep
// of EVERY declared server conversion pair with real sample files.
import assert from "node:assert";
import JSZip from "jszip";
import * as XLSX from "xlsx";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { LANDING_PAGES, SITE_URL, converterDeepLink, getLandingPage } from "../lib/seo.js";
import {
  generateApiKey, isValidApiKey, shareLink, parseShareParams,
  exportHistory, importHistory, loadAccount, saveAccount,
  loadApiKeys, saveApiKey, revokeApiKey, loadUsage, recordUsage,
} from "../lib/account.js";
import {
  SUPPORTED_SERVER_CONVERSIONS, MAX_UPLOAD_BYTES, convertOnServer,
  handleConvertRequest, handleDocsRequest, getApiDocs,
} from "../lib/server-convert.js";
import { textToDocx } from "../lib/convert.js";

let pass = 0, fail = 0;
const failures = [];
async function test(name, fn) {
  try { await fn(); pass++; }
  catch (e) { fail++; failures.push(`FAIL  ${name} — ${e.message}`); }
}

/* ---------------- SEO landing pages ---------------- */

await test("seo: SITE_URL", () => {
  assert.equal(SITE_URL, "https://converthive-web.vercel.app");
});

await test("seo: 8 landing pages with expected unique slugs", () => {
  assert.equal(LANDING_PAGES.length, 8);
  assert.deepEqual(LANDING_PAGES.map((p) => p.slug), [
    "word-to-pdf", "pdf-to-word", "heic-to-jpg", "image-to-pdf",
    "excel-to-pdf", "powerpoint-to-pdf", "pdf-to-image", "png-to-webp",
  ]);
  assert.equal(new Set(LANDING_PAGES.map((p) => p.slug)).size, 8);
});

await test("seo: every page has full content, 3 steps, 3 FAQs, valid related", () => {
  const slugs = new Set(LANDING_PAGES.map((p) => p.slug));
  for (const page of LANDING_PAGES) {
    for (const field of ["from", "to", "title", "description", "h1", "intro"]) {
      assert.ok(typeof page[field] === "string" && page[field].length >= 3, `${page.slug}.${field}`);
    }
    assert.ok(page.description.length >= 80, `${page.slug} description length`);
    assert.equal(page.steps.length, 3, `${page.slug} steps`);
    assert.equal(page.faqs.length, 3, `${page.slug} faqs`);
    for (const faq of page.faqs) {
      assert.ok(faq.q.endsWith("?") && faq.a.length > 30, `${page.slug} faq content`);
    }
    assert.ok(page.related.length >= 2, `${page.slug} related count`);
    for (const rel of page.related) {
      assert.ok(slugs.has(rel), `${page.slug} related ${rel} exists`);
      assert.notEqual(rel, page.slug, `${page.slug} related is not itself`);
    }
    assert.equal(getLandingPage(page.slug), page);
    assert.equal(
      converterDeepLink(page),
      `/?from=${encodeURIComponent(page.from)}&to=${encodeURIComponent(page.to)}`
    );
  }
  assert.equal(getLandingPage("no-such-tool"), null);
});

/* ---------------- Account helpers (Node-safe) ---------------- */

await test("account: generateApiKey format + uniqueness", () => {
  const a = generateApiKey();
  const b = generateApiKey();
  assert.match(a, /^ch_live_[0-9a-f]{32}$/);
  assert.ok(isValidApiKey(a));
  assert.notEqual(a, b);
  assert.ok(!isValidApiKey("ch_live_short"));
  assert.ok(!isValidApiKey("sk_live_" + "a".repeat(32)));
  assert.ok(!isValidApiKey(null));
});

await test("account: shareLink / parseShareParams roundtrip", () => {
  assert.equal(shareLink({ from: "DOCX", to: "PDF" }), "/?from=DOCX&to=PDF");
  assert.deepEqual(parseShareParams("/?from=DOCX&to=PDF"), { from: "DOCX", to: "PDF" });
  assert.deepEqual(parseShareParams("?from=PNG&to=WebP"), { from: "PNG", to: "WebP" });
  assert.deepEqual(
    parseShareParams(shareLink({ from: "HEIC", to: "JPG" }, "https://converthive-web.vercel.app/")),
    { from: "HEIC", to: "JPG" }
  );
  assert.deepEqual(parseShareParams(""), { from: null, to: null });
  assert.deepEqual(parseShareParams("?from=<script>&to="), { from: null, to: null });
  assert.equal(shareLink({}), "/");
});

await test("account: history export/import validation", () => {
  const history = [
    { name: "report.docx", from: "DOCX", to: "PDF", at: "2026-12-17T10:00:00.000Z", size: 1234 },
    { fileName: "photo.heic", from: "HEIC", to: "JPG" },
  ];
  const exported = exportHistory(history);
  const parsed = JSON.parse(exported);
  assert.equal(parsed.app, "converthive");
  assert.equal(parsed.history.length, 2);
  assert.deepEqual(importHistory(exported), history);
  // Bare array + junk entries: junk dropped, valid kept.
  assert.equal(importHistory([{ name: "a.csv", from: "CSV", to: "JSON" }, 42, null, {}]).length, 1);
  assert.equal(importHistory('{"app":"converthive","history":[]}').length, 0);
  assert.throws(() => importHistory("not json"), /not valid JSON/);
  assert.throws(() => importHistory('{"nope":true}'), /No conversion history/);
  assert.throws(() => importHistory('{"app":"other","history":[]}'), /different app/);
  assert.throws(() => importHistory("[42, null]"), /look like ConvertHive history/);
});

await test("account: Node-safe storage guards (no localStorage)", () => {
  assert.equal(loadAccount(), null);
  const saved = saveAccount({ name: "  Ada  ", email: "ADA@Example.com" });
  assert.equal(saved.name, "Ada");
  assert.equal(saved.email, "ada@example.com");
  assert.ok(!Number.isNaN(Date.parse(saved.createdAt)));
  assert.throws(() => saveAccount({ email: "not-an-email" }), /valid email/);
  assert.deepEqual(loadApiKeys(), []);
  const entry = saveApiKey();
  assert.ok(isValidApiKey(entry.key));
  assert.throws(() => saveApiKey("bad-key"), /ch_live_/);
  assert.equal(typeof revokeApiKey(entry.key), "boolean");
  assert.deepEqual(loadUsage(), { total: 0, byKind: {}, lastAt: null });
  const usage = recordUsage("conversion");
  assert.equal(usage.total, 1);
  assert.equal(usage.byKind.conversion, 1);
});

/* ---------------- Sample files for the server sweep ---------------- */

const longText =
  "ConvertHive converts documents for free. Every feature works for every user. " +
  "The server API handles data and text formats honestly. Browser tools handle images and media.";

async function makeZip(files) {
  const zip = new JSZip();
  for (const [name, content] of Object.entries(files)) zip.file(name, content);
  return zip.generateAsync({ type: "arraybuffer" });
}

const docxSample = await textToDocx(`Hello ConvertHive\n${longText}`, "sample.docx");

async function makePdf() {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 1; i <= 2; i++) {
    const page = doc.addPage([595, 842]);
    page.drawText(`ConvertHive PDF page ${i}. ${longText}`, {
      x: 48, y: 780, size: 11, font, maxWidth: 500, lineHeight: 15,
    });
  }
  return doc.save();
}

function makeXlsx() {
  const ws = XLSX.utils.aoa_to_sheet([["Name", "Score"], ["Ada", 10], ["Grace", 9]]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Sheet1");
  return XLSX.write(wb, { bookType: "xlsx", type: "array" });
}

const pptxSample = await makeZip({
  "ppt/slides/slide1.xml":
    `<p:sld xmlns:p="x" xmlns:a="y"><p:cSld><p:spTree><p:sp><p:txBody>` +
    `<a:p><a:r><a:t>Quarterly Results</a:t></a:r></a:p>` +
    `<a:p><a:r><a:t>${longText}</a:t></a:r></a:p>` +
    `</p:txBody></p:sp></p:spTree></p:cSld></p:sld>`,
});
const odtSample = await makeZip({
  mimetype: "application/vnd.oasis.opendocument.text",
  "content.xml":
    `<office:document-content xmlns:office="x" xmlns:text="y"><office:body><office:text>` +
    `<text:h>ODT Heading</text:h><text:p>${longText}</text:p>` +
    `</office:text></office:body></office:document-content>`,
});
const epubSample = await makeZip({
  mimetype: "application/epub+zip",
  "META-INF/container.xml": `<container><rootfiles><rootfile full-path="OEBPS/content.opf"/></rootfiles></container>`,
  "OEBPS/content.opf":
    `<package><manifest><item id="c1" href="ch1.xhtml"/></manifest>` +
    `<spine><itemref idref="c1"/></spine></package>`,
  "OEBPS/ch1.xhtml": `<html><body><h1>Chapter One</h1><p>${longText}</p></body></html>`,
});
const zipSample = await makeZip({ "a.txt": "hello", "folder/b.txt": "world" });

// Legacy .doc: UTF-16LE text runs, as Word stores them.
const docSample = (() => {
  const text = `Legacy Word document\r${longText}\r`;
  const bytes = new Uint8Array(text.length * 2);
  for (let i = 0; i < text.length; i++) bytes[i * 2] = text.charCodeAt(i) & 0xff;
  return bytes;
})();

const SAMPLES = {
  txt: ["sample.txt", longText],
  log: ["sample.log", longText],
  md: ["sample.md", `# Heading\n\n${longText}\n\n- one\n- two`],
  markdown: ["sample.markdown", `# Heading\n\n${longText}`],
  html: ["sample.html", `<html><body><h1>Heading</h1><p>${longText}</p></body></html>`],
  htm: ["sample.htm", `<p>${longText}</p>`],
  csv: ["sample.csv", "name,score\nAda,10\nGrace,9\n"],
  tsv: ["sample.tsv", "name\tscore\nAda\t10\n"],
  json: ["sample.json", JSON.stringify([{ name: "Ada", score: 10 }, { name: "Grace", score: 9 }])],
  xml: ["sample.xml", "<root><item><name>Ada</name></item><item><name>Grace</name></item></root>"],
  yaml: ["sample.yaml", "name: Ada\nrole: engineer\n"],
  yml: ["sample.yml", "name: Ada\n"],
  docx: ["sample.docx", docxSample.blob],
  doc: ["sample.doc", docSample],
  pptx: ["sample.pptx", pptxSample],
  odt: ["sample.odt", odtSample],
  epub: ["sample.epub", epubSample],
  rtf: ["sample.rtf", `{\\rtf1\\ansi Hello RTF world. ${longText}\\par Second paragraph.}`],
  pdf: ["sample.pdf", await makePdf()],
  xlsx: ["sample.xlsx", makeXlsx()],
  // SheetJS sniffs workbook content, so xls/ods inputs are read the same way.
  xls: ["sample.xls", makeXlsx()],
  ods: ["sample.ods", makeXlsx()],
  zip: ["sample.zip", zipSample],
};

/* ---------------- Sweep: every declared server conversion ---------------- */

let swept = 0;
for (const [from, outputs] of Object.entries(SUPPORTED_SERVER_CONVERSIONS)) {
  for (const to of outputs) {
    swept++;
    await test(`server: ${from} -> ${to}`, async () => {
      const [fileName, data] = SAMPLES[from];
      assert.ok(fileName, `sample for ${from}`);
      const result = await convertOnServer({ fileName, data, to });
      assert.ok(result.blob.size > 0, "non-empty output");
      assert.ok(result.name.length > 0, "output name");
      assert.ok(result.contentType.length > 0, "content type");
      if (to === "pdf") {
        const head = Buffer.from(await result.blob.slice(0, 4).arrayBuffer()).toString("latin1");
        assert.equal(head, "%PDF");
      }
      if (to === "json") JSON.parse(await result.blob.text());
    });
  }
}

/* ---------------- HTTP layer ---------------- */

function multipartRequest(fields, headers = {}) {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.append(key, value);
  return new Request("https://converthive-web.vercel.app/api/convert", {
    method: "POST",
    body: form,
    headers,
  });
}

await test("api: GET docs JSON shape", async () => {
  const res = handleDocsRequest();
  assert.equal(res.status, 200);
  const docs = await res.json();
  assert.equal(docs.ok, true);
  assert.equal(docs.endpoint, "/api/convert");
  assert.deepEqual(docs.supportedConversions, SUPPORTED_SERVER_CONVERSIONS);
  assert.ok(docs.usage.multipart.curl.includes("curl"));
  assert.ok(docs.auth.note.includes("not registered"));
  assert.deepEqual(getApiDocs().supportedConversions, SUPPORTED_SERVER_CONVERSIONS);
});

await test("api: POST multipart csv -> json download (anonymous free)", async () => {
  const res = await handleConvertRequest(multipartRequest({
    file: new File(["name,score\nAda,10\nGrace,9\n"], "scores.csv", { type: "text/csv" }),
    to: "json",
  }));
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-disposition"), /attachment; filename="scores\.json"/);
  assert.match(res.headers.get("content-type"), /application\/json/);
  assert.equal(res.headers.get("x-converthive-auth"), "anonymous-free");
  assert.deepEqual(await res.json(), [
    { name: "Ada", score: "10" },
    { name: "Grace", score: "9" },
  ]);
});

await test("api: POST JSON body {text,from,to} csv -> json", async () => {
  const res = await handleConvertRequest(new Request("https://x/api/convert", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ text: "name,score\nAda,10", from: "csv", to: "json" }),
  }));
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), [{ name: "Ada", score: "10" }]);
});

await test("api: valid x-api-key accepted, malformed key 401", async () => {
  const ok = await handleConvertRequest(multipartRequest(
    { file: new File(["hello"], "a.txt"), to: "md" },
    { "x-api-key": generateApiKey() }
  ));
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get("x-converthive-auth"), "api-key-format-checked");

  const bad = await handleConvertRequest(multipartRequest(
    { file: new File(["hello"], "a.txt"), to: "md" },
    { "x-api-key": "ch_live_nope" }
  ));
  assert.equal(bad.status, 401);
  assert.equal((await bad.json()).error, "invalid_api_key");
});

await test("api: honest 422s — needs_worker / browser_only / unsupported", async () => {
  const cases = [
    [{ file: new File(["x"], "clip.mp4"), to: "mp3" }, "needs_worker"],
    [{ file: new File(["x"], "song.wav"), to: "mp3" }, "needs_worker"],
    [{ file: new File(["x"], "deck.ppt"), to: "pdf" }, "needs_worker"],
    [{ file: new File(["x"], "photo.png"), to: "jpg" }, "browser_only"],
    [{ file: new File(["x"], "photo.heic"), to: "jpg" }, "browser_only"],
    [{ file: new File([SAMPLES.pdf[1]], "a.pdf"), to: "jpg" }, "browser_only"],
    [{ file: new File(["hello"], "a.txt"), to: "xlsx" }, "unsupported_conversion"],
    [{ file: new File(["hello"], "a.xyz"), to: "pdf" }, "unsupported_conversion"],
  ];
  for (const [fields, error] of cases) {
    const res = await handleConvertRequest(multipartRequest(fields));
    assert.equal(res.status, 422, `${fields.file.name} -> ${fields.to}`);
    const body = await res.json();
    assert.equal(body.error, error, `${fields.file.name} -> ${fields.to}`);
    assert.ok(body.message.length > 20);
  }
  // Exact-layout Office request is a worker job even for a supported pair.
  const exact = await handleConvertRequest(multipartRequest({
    file: new File([docxSample.blob], "a.docx"),
    to: "pdf",
    exactLayout: "true",
  }));
  assert.equal(exact.status, 422);
  assert.equal((await exact.json()).error, "needs_worker");
});

await test("api: 400s and conversion_failed / file_too_large", async () => {
  const missingTo = await handleConvertRequest(multipartRequest({
    file: new File(["hello"], "a.txt"),
  }));
  assert.equal(missingTo.status, 400);

  const missingFile = await handleConvertRequest(multipartRequest({ to: "pdf" }));
  assert.equal(missingFile.status, 400);

  const badJson = await handleConvertRequest(new Request("https://x/api/convert", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{nope",
  }));
  assert.equal(badJson.status, 400);

  const jsonDocx = await handleConvertRequest(new Request("https://x/api/convert", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ text: "x", from: "docx", to: "pdf" }),
  }));
  assert.equal(jsonDocx.status, 400);

  const corrupt = await handleConvertRequest(multipartRequest({
    file: new File(["this is not a docx"], "broken.docx"),
    to: "txt",
  }));
  assert.equal(corrupt.status, 422);
  assert.equal((await corrupt.json()).error, "conversion_failed");

  await assert.rejects(
    convertOnServer({
      fileName: "big.txt",
      data: new Blob(["x".repeat(MAX_UPLOAD_BYTES + 1)]),
      to: "pdf",
    }),
    (err) => err.status === 413 && err.error === "file_too_large"
  );
});

console.log(`\nServer sweep: ${swept} conversion pairs verified`);
if (failures.length) console.log(failures.join("\n"));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
