// ConvertHive client-side conversion engine.
// Everything here runs in the browser. Heavy libraries are dynamically
// imported so the initial page stays light.

import { extOf, baseOf } from "./catalogue.js";

const MIME = {
  png: "image/png",
  jpg: "image/jpeg",
  webp: "image/webp",
  pdf: "application/pdf",
  txt: "text/plain;charset=utf-8",
  md: "text/markdown;charset=utf-8",
  html: "text/html;charset=utf-8",
  csv: "text/csv;charset=utf-8",
  json: "application/json;charset=utf-8",
  xml: "application/xml;charset=utf-8",
  zip: "application/zip",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  wav: "audio/wav",
  gif: "image/gif",
  bmp: "image/bmp",
};

function blobOf(content, ext) {
  return new Blob([content], { type: MIME[ext] || "application/octet-stream" });
}

/* ---------------- Images (canvas) ---------------- */

async function loadImage(file) {
  // createImageBitmap decodes HEIC/HEIF/AVIF on Safari/iOS and most formats elsewhere.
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
        `Your browser could not decode this ${extOf(file.name).toUpperCase()} image. ` +
        "HEIC works in Safari on iPhone/Mac; in other browsers please convert it to JPG first (e.g. share as JPG from Photos)."
      ));
      img.src = url;
    });
    return { source: img, width: img.naturalWidth, height: img.naturalHeight };
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
}

export function parseSvgSize(svgText) {
  const w = svgText.match(/\bwidth=["']([\d.]+)/);
  const h = svgText.match(/\bheight=["']([\d.]+)/);
  const vb = svgText.match(/viewBox=["'][\d.\-\s]+?([\d.]+)[\s,]+([\d.]+)["']/);
  let width = w ? parseFloat(w[1]) : vb ? parseFloat(vb[1]) : 1024;
  let height = h ? parseFloat(h[1]) : vb ? parseFloat(vb[2]) : 1024;
  if (!width || !height) { width = 1024; height = 1024; }
  const scale = Math.min(1, 2048 / Math.max(width, height));
  const up = Math.max(width, height) < 512 ? 512 / Math.max(width, height) : 1;
  return { width: Math.round(width * scale * up), height: Math.round(height * scale * up) };
}

async function loadSvg(file) {
  const text = await file.text();
  const { width, height } = parseSvgSize(text);
  const sized = text.replace(/<svg([^>]*)>/, (m, attrs) =>
    `<svg${attrs.replace(/\swidth=["'][^"']*["']/, "").replace(/\sheight=["'][^"']*["']/, "")} width="${width}" height="${height}">`);
  const blob = new Blob([sized], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = () => reject(new Error("Could not read this SVG file."));
      img.src = url;
    });
    return { source: img, width, height };
  } finally { setTimeout(() => URL.revokeObjectURL(url), 4000); }
}

export function removeBackgroundPixels(data, width, height, tolerance = 42) {
  // Simple free plain-background removal: sample corners, make similar pixels transparent (feathered).
  const corners = [[0,0],[width-1,0],[0,height-1],[width-1,height-1]].map(([x,y]) => {
    const i = (y*width+x)*4; return [data[i], data[i+1], data[i+2]];
  });
  const bg = [0,1,2].map((c) => corners.reduce((a,p)=>a+p[c],0)/corners.length);
  for (let i = 0; i < data.length; i += 4) {
    const d = Math.hypot(data[i]-bg[0], data[i+1]-bg[1], data[i+2]-bg[2]);
    if (d < tolerance) data[i+3] = 0;
    else if (d < tolerance*2) data[i+3] = Math.round(data[i+3] * (d-tolerance)/tolerance);
  }
  return data;
}

async function imageRemoveBg(file) {
  const { source, width, height } = await loadImage(file);
  const canvas = document.createElement("canvas");
  canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(source, 0, 0, width, height);
  const img = ctx.getImageData(0, 0, width, height);
  removeBackgroundPixels(img.data, width, height);
  ctx.putImageData(img, 0, 0);
  const blob = await new Promise((r) => canvas.toBlob(r, "image/png"));
  if (!blob) throw new Error("Your browser could not create the PNG.");
  return { blob, name: `${baseOf(file.name)}-no-bg.png` };
}

export async function convertImage(file, to, { quality = 0.9, maxWidth = 0 } = {}) {
  if (to === "remove-bg") return imageRemoveBg(file);
  const img = extOf(file.name) === "svg" ? await loadSvg(file) : await loadImage(file);
  let { width: w, height: h } = img;
  if (maxWidth && w > maxWidth) {
    h = Math.round((h * maxWidth) / w);
    w = maxWidth;
  }
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (to === "jpg") {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, h);
  }
  ctx.drawImage(img.source, 0, 0, w, h);
  const blob = await new Promise((resolve) =>
    canvas.toBlob(resolve, MIME[to], to === "png" ? undefined : quality)
  );
  if (!blob) throw new Error(`Your browser could not encode ${to.toUpperCase()}.`);
  return { blob, name: `${baseOf(file.name)}.${to}` };
}

export async function imageToPdf(file, { quality = 0.92, maxWidth = 0 } = {}) {
  const img = extOf(file.name) === "svg" ? await loadSvg(file) : await loadImage(file);
  let { width: w, height: h } = img;
  if (maxWidth && w > maxWidth) {
    h = Math.round((h * maxWidth) / w);
    w = maxWidth;
  }
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img.source, 0, 0, w, h);
  const dataUrl = canvas.toDataURL("image/jpeg", quality);

  const { jsPDF } = await import("jspdf");
  const landscape = w > h;
  const doc = new jsPDF({ orientation: landscape ? "landscape" : "portrait", unit: "pt", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const scale = Math.min((pageW - 48) / w, (pageH - 48) / h);
  const dw = w * scale;
  const dh = h * scale;
  doc.addImage(dataUrl, "JPEG", (pageW - dw) / 2, (pageH - dh) / 2, dw, dh);
  return { blob: doc.output("blob"), name: `${baseOf(file.name)}.pdf` };
}

/* ---------------- Text / data helpers ---------------- */

export function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    const next = text[i + 1];
    if (inQuotes) {
      if (c === '"' && next === '"') { cell += '"'; i++; }
      else if (c === '"') inQuotes = false;
      else cell += c;
    } else if (c === '"') inQuotes = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else if (c !== "\r") cell += c;
  }
  if (cell.length || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.length > 1 || (r[0] ?? "").trim() !== "");
}

export function csvToObjects(text) {
  const rows = parseCsv(text);
  if (!rows.length) return [];
  const headers = rows[0].map((h) => h.trim() || "column");
  return rows.slice(1).map((r) => {
    const obj = {};
    headers.forEach((h, i) => { obj[h] = r[i] ?? ""; });
    return obj;
  });
}

function escapeCsv(v) {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function objectsToCsv(data) {
  const arr = Array.isArray(data) ? data : [data];
  if (!arr.length) return "";
  if (typeof arr[0] !== "object" || arr[0] === null) {
    return ["value", ...arr.map(escapeCsv)].join("\n");
  }
  const headers = [...new Set(arr.flatMap((o) => Object.keys(o)))];
  const lines = [headers.join(",")];
  for (const o of arr) lines.push(headers.map((h) => escapeCsv(o[h])).join(","));
  return lines.join("\n");
}

function escapeHtml(s) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export function markdownToHtml(md) {
  const lines = md.split(/\r?\n/);
  const out = [];
  let inList = false;
  const inline = (s) =>
    escapeHtml(s)
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/\*(.+?)\*/g, "<em>$1</em>")
      .replace(/`(.+?)`/g, "<code>$1</code>")
      .replace(/\[(.+?)\]\((.+?)\)/g, '<a href="$2">$1</a>');
  for (const line of lines) {
    const h = line.match(/^(#{1,6})\s+(.*)$/);
    const li = line.match(/^\s*[-*]\s+(.*)$/);
    if (h) {
      if (inList) { out.push("</ul>"); inList = false; }
      out.push(`<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`);
    } else if (li) {
      if (!inList) { out.push("<ul>"); inList = true; }
      out.push(`<li>${inline(li[1])}</li>`);
    } else if (line.trim() === "") {
      if (inList) { out.push("</ul>"); inList = false; }
    } else {
      if (inList) { out.push("</ul>"); inList = false; }
      out.push(`<p>${inline(line)}</p>`);
    }
  }
  if (inList) out.push("</ul>");
  return `<!DOCTYPE html>\n<html lang="en">\n<head><meta charset="utf-8"><title>Converted by ConvertHive</title></head>\n<body>\n${out.join("\n")}\n</body>\n</html>`;
}

export function decodeEntities(s) {
  return s.replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)))
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'");
}

export function htmlToText(html) {
  return decodeEntities(
    html.replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/tr)[^>]*>/gi, "\n")
      .replace(/<[^>]+>/g, " ")
  ).replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n\n").trim();
}

export function jsonToXml(data, root = "root") {
  const build = (value, key) => {
    if (Array.isArray(value)) return value.map((v) => build(v, key)).join("");
    if (value && typeof value === "object") {
      const inner = Object.entries(value).map(([k, v]) => build(v, k)).join("");
      return `<${key}>${inner}</${key}>`;
    }
    return `<${key}>${escapeHtml(String(value ?? ""))}</${key}>`;
  };
  return `<?xml version="1.0" encoding="UTF-8"?>\n${build(data, root)}`;
}

export function xmlToJson(xml) {
  const clean = xml.replace(/<\?xml[\s\S]*?\?>/, "").replace(/<!--\s\S]*?-->/g, "").trim();
  let pos = 0;
  const parseNode = () => {
    const open = clean.slice(pos).match(/^<([\w:.-]+)((?:\s+[\w:.-]+="[^"]*")*)\s*(\/?)>/);
    if (!open) throw new Error("This XML file could not be parsed.");
    const [, tag, , selfClose] = open;
    pos += open[0].length;
    if (selfClose) return [tag, ""];
    let text = "";
    const children = {};
    let hasChildren = false;
    while (pos < clean.length) {
      if (clean.startsWith(`</${tag}>`, pos)) { pos += tag.length + 3; break; }
      if (clean[pos] === "<") {
        const [ctag, cval] = parseNode();
        hasChildren = true;
        if (children[ctag] === undefined) children[ctag] = cval;
        else if (Array.isArray(children[ctag])) children[ctag].push(cval);
        else children[ctag] = [children[ctag], cval];
      } else {
        const next = clean.indexOf("<", pos);
        text += clean.slice(pos, next === -1 ? clean.length : next);
        pos = next === -1 ? clean.length : next;
      }
    }
    const value = hasChildren ? children : decodeEntities(text.trim());
    return [tag, value];
  };
  const [rootTag, value] = parseNode();
  return { [rootTag]: value };
}

export async function textToPdf(text, name) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 48;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(11);
  const lines = doc.splitTextToSize(text || " ", pageW - margin * 2);
  let y = margin;
  for (const line of lines) {
    if (y > pageH - margin) { doc.addPage(); y = margin; }
    doc.text(line, margin, y);
    y += 15;
  }
  return { blob: doc.output("blob"), name };
}

/* ---------------- DOCX (mammoth) ---------------- */

async function mammothInput(file) {
  const arrayBuffer = await file.arrayBuffer();
  // Browser build takes {arrayBuffer}; Node build takes {buffer}.
  return typeof window === "undefined"
    ? { buffer: Buffer.from(arrayBuffer) }
    : { arrayBuffer };
}

async function convertDocx(file, to) {
  const mammoth = (await import("mammoth")).default;
  const input = await mammothInput(file);
  if (to === "html") {
    const { value } = await mammoth.convertToHtml(input);
    const full = `<!DOCTYPE html>\n<html lang="en">\n<head><meta charset="utf-8"><title>${escapeHtml(baseOf(file.name))}</title></head>\n<body>\n${value}\n</body>\n</html>`;
    return { blob: blobOf(full, "html"), name: `${baseOf(file.name)}.html` };
  }
  const { value: text } = await mammoth.extractRawText(input);
  if (to === "txt") return { blob: blobOf(text, "txt"), name: `${baseOf(file.name)}.txt` };
  if (to === "pdf") return textToPdf(text, `${baseOf(file.name)}.pdf`);
  throw new Error(`DOCX to ${to.toUpperCase()} is not supported in the browser.`);
}

/* ---------------- PDF (pdfjs + pdf-lib) ---------------- */

async function loadPdfJs() {
  const pdfjs = typeof window === "undefined"
    ? await import("pdfjs-dist/legacy/build/pdf.mjs")
    : await import("pdfjs-dist");
  if (typeof window !== "undefined") {
    pdfjs.GlobalWorkerOptions.workerSrc = new URL(
      "pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url
    ).toString();
  }
  return pdfjs;
}

async function pdfToText(file) {
  const pdfjs = await loadPdfJs();
  const data = new Uint8Array(await file.arrayBuffer());
  const pdf = await pdfjs.getDocument({ data }).promise;
  const pages = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();
    let text = "";
    let lastY = null;
    for (const item of content.items) {
      const y = item.transform?.[5];
      if (lastY !== null && y !== undefined && Math.abs(y - lastY) > 2) text += "\n";
      text += item.str + (item.hasEOL ? "\n" : " ");
      lastY = y;
    }
    pages.push(text.trim());
  }
  return { blob: blobOf(pages.join("\n\n--- Page break ---\n\n"), "txt"), name: `${baseOf(file.name)}.txt` };
}

async function pdfToImages(file, to, { quality = 0.92 } = {}) {
  const pdfjs = await loadPdfJs();
  const data = new Uint8Array(await file.arrayBuffer());
  const pdf = await pdfjs.getDocument({ data }).promise;
  const images = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const viewport = page.getViewport({ scale: 2 });
    const canvas = document.createElement("canvas");
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport }).promise;
    const blob = await new Promise((r) => canvas.toBlob(r, MIME[to], to === "png" ? undefined : quality));
    images.push({ blob, name: `${baseOf(file.name)}-page-${p}.${to}` });
  }
  if (images.length === 1) return images[0];
  const JSZip = (await import("jszip")).default;
  const zip = new JSZip();
  images.forEach((im) => zip.file(im.name, im.blob));
  return { blob: await zip.generateAsync({ type: "blob" }), name: `${baseOf(file.name)}-pages.zip` };
}

async function pdfRotate(file) {
  const { PDFDocument, degrees } = await import("pdf-lib");
  const doc = await PDFDocument.load(await file.arrayBuffer());
  doc.getPages().forEach((page) => {
    const current = page.getRotation().angle || 0;
    page.setRotation(degrees((current + 90) % 360));
  });
  const bytes = await doc.save();
  return { blob: blobOf(bytes, "pdf"), name: `${baseOf(file.name)}-rotated.pdf` };
}

async function pdfSplit(file) {
  const { PDFDocument } = await import("pdf-lib");
  const JSZip = (await import("jszip")).default;
  const src = await PDFDocument.load(await file.arrayBuffer());
  const zip = new JSZip();
  for (let i = 0; i < src.getPageCount(); i++) {
    const out = await PDFDocument.create();
    const [page] = await out.copyPages(src, [i]);
    out.addPage(page);
    zip.file(`${baseOf(file.name)}-page-${i + 1}.pdf`, await out.save());
  }
  return { blob: await zip.generateAsync({ type: "blob" }), name: `${baseOf(file.name)}-split.zip` };
}

export async function mergePdfs(files) {
  const { PDFDocument } = await import("pdf-lib");
  const out = await PDFDocument.create();
  for (const file of files) {
    const src = await PDFDocument.load(await file.arrayBuffer());
    const pages = await out.copyPages(src, src.getPageIndices());
    pages.forEach((p) => out.addPage(p));
  }
  const bytes = await out.save();
  return { blob: blobOf(bytes, "pdf"), name: "converthive-merged.pdf" };
}

/* ---------------- Spreadsheet (SheetJS) ---------------- */

async function convertSpreadsheet(file, to) {
  const XLSX = await import("xlsx");
  const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  if (to === "csv") {
    return { blob: blobOf(XLSX.utils.sheet_to_csv(sheet), "csv"), name: `${baseOf(file.name)}.csv` };
  }
  const rows = XLSX.utils.sheet_to_json(sheet, { defval: "" });
  if (to === "json") {
    return { blob: blobOf(JSON.stringify(rows, null, 2), "json"), name: `${baseOf(file.name)}.json` };
  }
  if (to === "txt") {
    const tableRows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "" });
    return { blob: blobOf(tableRows.map((r) => r.join("\t")).join("\n"), "txt"), name: `${baseOf(file.name)}.txt` };
  }
  const tableRows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "" });
  if (to === "html") {
    const table = tableRows.map((r, i) =>
      `<tr>${r.map((c) => `<${i === 0 ? "th" : "td"}>${escapeHtml(String(c))}</${i === 0 ? "th" : "td"}>`).join("")}</tr>`).join("\n");
    return { blob: blobOf(`<!DOCTYPE html>\n<html><head><meta charset="utf-8"><title>${escapeHtml(baseOf(file.name))}</title></head><body><table border="1" cellspacing="0" cellpadding="6">\n${table}\n</table></body></html>`, "html"), name: `${baseOf(file.name)}.html` };
  }
  if (to === "pdf") return tableToPdf(tableRows, `${baseOf(file.name)}.pdf`);
  if (to === "docx") return textToDocx(tableRows.map((r) => r.join("\t")).join("\n"), `${baseOf(file.name)}.docx`);
  throw new Error(`Spreadsheet to ${to.toUpperCase()} is not supported.`);
}

export async function tableToPdf(tableRows, name) {
  const { jsPDF } = await import("jspdf");
  const cols = Math.max(1, ...tableRows.map((r) => r.length));
  const doc = new jsPDF({ orientation: cols > 5 ? "landscape" : "portrait", unit: "pt", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 36;
  const colW = (pageW - margin * 2) / cols;
  let y = margin;
  tableRows.forEach((row, ri) => {
    const cells = row.map((c) => doc.splitTextToSize(String(c ?? ""), colW - 8));
    const rowH = Math.max(16, ...cells.map((c) => c.length * 11 + 6));
    if (y + rowH > pageH - margin) { doc.addPage(); y = margin; }
    doc.setFont("helvetica", ri === 0 ? "bold" : "normal");
    doc.setFontSize(9);
    if (ri === 0) { doc.setFillColor(239, 234, 255); doc.rect(margin, y - 11, pageW - margin * 2, rowH, "F"); }
    cells.forEach((lines, ci) => lines.forEach((line, li) =>
      doc.text(line, margin + ci * colW + 4, y + li * 11)));
    doc.setDrawColor(226, 229, 238);
    doc.line(margin, y + rowH - 12, pageW - margin, y + rowH - 12);
    y += rowH;
  });
  return { blob: doc.output("blob"), name };
}

async function csvToXlsx(text, name) {
  const XLSX = await import("xlsx");
  const rows = parseCsv(text);
  const sheet = XLSX.utils.aoa_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, sheet, "Sheet1");
  const out = XLSX.write(wb, { bookType: "xlsx", type: "array" });
  return { blob: blobOf(out, "xlsx"), name };
}


/* ---------------- DOCX generation (real OOXML via JSZip) ---------------- */

export async function textToDocx(text, name) {
  const JSZip = (await import("jszip")).default;
  const paras = String(text || "").split(/\n/).map((line) => {
    const t = escapeHtml(line).replace(/"/g, "&quot;");
    return `<w:p><w:r><w:t xml:space="preserve">${t}</w:t></w:r></w:p>`;
  }).join("");
  const zip = new JSZip();
  zip.file("[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`);
  zip.file("_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`);
  zip.file("word/document.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${paras}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134"/></w:sectPr></w:body></w:document>`);
  const blob = await zip.generateAsync({ type: "blob", mimeType: MIME.docx });
  return { blob, name };
}

/* ---------------- Office / ebook text extraction ---------------- */

function xmlTextRuns(xml, tagPattern) {
  const out = [];
  const re = new RegExp(`<${tagPattern}[^>]*>([\\s\\S]*?)</${tagPattern}>`, "g");
  let m;
  while ((m = re.exec(xml))) out.push(decodeEntities(m[1].replace(/<[^>]+>/g, "")));
  return out;
}

export async function pptxToText(arrayBuffer) {
  const JSZip = (await import("jszip")).default;
  const zip = await JSZip.loadAsync(arrayBuffer);
  const slides = Object.keys(zip.files)
    .filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))
    .sort((a, b) => parseInt(a.match(/\d+/)[0]) - parseInt(b.match(/\d+/)[0]));
  if (!slides.length) throw new Error("No slides found — is this a valid PPTX file?");
  const parts = [];
  for (let i = 0; i < slides.length; i++) {
    const xml = await zip.file(slides[i]).async("string");
    // Paragraphs are a:p, runs inside are a:t
    const paras = xml.split(/<a:p[ >]/).slice(1).map((chunk) =>
      xmlTextRuns(chunk, "a:t").join("")).filter((t) => t.trim());
    parts.push(`Slide ${i + 1}\n${paras.join("\n")}`);
  }
  return parts.join("\n\n");
}

export async function odtToText(arrayBuffer) {
  const JSZip = (await import("jszip")).default;
  const zip = await JSZip.loadAsync(arrayBuffer);
  const content = zip.file("content.xml");
  if (!content) throw new Error("No content.xml found — is this a valid ODT file?");
  const xml = await content.async("string");
  const paras = xml.split(/<text:(?:p|h)[ >]/).slice(1).map((chunk) =>
    decodeEntities(chunk.split(/<\/text:(?:p|h)>/)[0].replace(/<[^>]+>/g, "")));
  return paras.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

export async function epubToText(arrayBuffer) {
  const JSZip = (await import("jszip")).default;
  const zip = await JSZip.loadAsync(arrayBuffer);
  let order = [];
  const container = zip.file("META-INF/container.xml");
  if (container) {
    const cxml = await container.async("string");
    const opfPath = cxml.match(/full-path="([^"]+)"/)?.[1];
    const opf = opfPath && zip.file(opfPath);
    if (opf) {
      const oxml = await opf.async("string");
      const base = opfPath.includes("/") ? opfPath.slice(0, opfPath.lastIndexOf("/") + 1) : "";
      const manifest = {};
      for (const m of oxml.matchAll(/<item[^>]+id="([^"]+)"[^>]+href="([^"]+)"/g)) manifest[m[1]] = base + decodeURIComponent(m[2]);
      for (const m of oxml.matchAll(/<item[^>]+href="([^"]+)"[^>]+id="([^"]+)"/g)) manifest[m[2]] = base + decodeURIComponent(m[1]);
      order = [...oxml.matchAll(/<itemref[^>]+idref="([^"]+)"/g)].map((m) => manifest[m[1]]).filter(Boolean);
    }
  }
  if (!order.length) {
    order = Object.keys(zip.files).filter((n) => /\.(x?html?)$/i.test(n)).sort();
  }
  if (!order.length) throw new Error("No readable chapters found — is this a valid EPUB file?");
  const parts = [];
  for (const path of order) {
    const f = zip.file(path);
    if (f) parts.push(htmlToText(await f.async("string")));
  }
  return parts.filter(Boolean).join("\n\n");
}

export function rtfToText(rtf) {
  let s = rtf.replace(/\\'([0-9a-fA-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
  s = s.replace(/\\u(-?\d+)\??/g, (_, n) => String.fromCodePoint(((parseInt(n) % 65536) + 65536) % 65536));
  s = s.replace(/\\par[d]?\b/g, "\n").replace(/\\line\b/g, "\n").replace(/\\tab\b/g, "\t");
  // Drop font/color/info groups, then control words and braces.
  s = s.replace(/\{\\(?:fonttbl|colortbl|stylesheet|info|pict|object)[\s\S]*?\}\}/g, " ");
  s = s.replace(/\\[a-zA-Z]+-?\d* ?/g, "").replace(/[{}]/g, "");
  return s.replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n\n").trim();
}

export function legacyDocToText(arrayBuffer) {
  // Legacy .doc (OLE) has no browser parser; extract readable text runs honestly.
  const bytes = new Uint8Array(arrayBuffer);
  let text = "";
  // UTF-16LE runs (Word stores most text this way)
  let run = "";
  for (let i = 0; i + 1 < bytes.length; i += 2) {
    const lo = bytes[i], hi = bytes[i + 1];
    if (hi === 0 && lo >= 32 && lo < 127) run += String.fromCharCode(lo);
    else if (lo === 13 && hi === 0) run += "\n";
    else { if (run.trim().length >= 4) text += run + "\n"; run = ""; }
  }
  if (run.trim().length >= 4) text += run;
  text = text.replace(/[^\S\n]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  if (text.length < 10) throw new Error("Could not extract readable text from this legacy .DOC file. Please save it as .DOCX in Word and try again.");
  return text;
}

export function summariseText(text, maxSentences = 8) {
  const sentences = (text.match(/[^.!?\n]+[.!?]+/g) || [text]).map((s) => s.trim()).filter((s) => s.length > 25);
  if (sentences.length <= maxSentences) return sentences.join(" ") || text.slice(0, 1000);
  const freq = {};
  text.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/)
    .filter((w) => w.length > 3).forEach((w) => { freq[w] = (freq[w] || 0) + 1; });
  const scored = sentences.map((s, i) => ({
    s, i,
    score: s.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/)
      .reduce((a, w) => a + (freq[w] || 0), 0) / Math.max(1, s.split(/\s+/).length),
  }));
  return scored.sort((a, b) => b.score - a.score).slice(0, maxSentences)
    .sort((a, b) => a.i - b.i).map((x) => x.s).join(" ");
}

async function textLikeTo(file, text, to) {
  const base = baseOf(file.name);
  if (to === "txt") return { blob: blobOf(text, "txt"), name: `${base}.txt` };
  if (to === "pdf") return textToPdf(text, `${base}.pdf`);
  if (to === "docx") return textToDocx(text, `${base}.docx`);
  if (to === "html") return { blob: blobOf(markdownToHtml(text), "html"), name: `${base}.html` };
  if (to === "md") return { blob: blobOf(text, "md"), name: `${base}.md` };
  if (to === "summary-txt") return { blob: blobOf(summariseText(text), "txt"), name: `${base}-summary.txt` };
  throw new Error(`Cannot convert to ${to.toUpperCase()}.`);
}

/* ---------------- PDF extra: DOCX, compress, summary ---------------- */

async function pdfExtractText(file) {
  const pdfjs = await loadPdfJs();
  const data = new Uint8Array(await file.arrayBuffer());
  const pdf = await pdfjs.getDocument({ data }).promise;
  const pages = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();
    let text = "";
    let lastY = null;
    for (const item of content.items) {
      const y = item.transform?.[5];
      if (lastY !== null && y !== undefined && Math.abs(y - lastY) > 2) text += "\n";
      text += item.str + (item.hasEOL ? "\n" : " ");
      lastY = y;
    }
    pages.push(text.trim());
  }
  return pages;
}

export async function pdfCompress(file, { quality = 0.7 } = {}) {
  const { PDFDocument } = await import("pdf-lib");
  const original = await file.arrayBuffer();
  // Pass 1: structural re-save with object streams.
  let best = null;
  try {
    const doc = await PDFDocument.load(original, { ignoreEncryption: true });
    const bytes = await doc.save({ useObjectStreams: true });
    best = bytes;
  } catch { /* try render pass */ }
  // Pass 2: render pages to JPEG and rebuild (big win for scanned/image PDFs).
  try {
    const pdfjs = await loadPdfJs();
    const pdf = await pdfjs.getDocument({ data: new Uint8Array(original) }).promise;
    const out = await PDFDocument.create();
    for (let p = 1; p <= pdf.numPages; p++) {
      const page = await pdf.getPage(p);
      const viewport = page.getViewport({ scale: 1.4 });
      const canvas = document.createElement("canvas");
      canvas.width = viewport.width; canvas.height = viewport.height;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport }).promise;
      const jpgBlob = await new Promise((r) => canvas.toBlob(r, "image/jpeg", quality));
      const img = await out.embedJpg(await jpgBlob.arrayBuffer());
      const orig = page.getViewport({ scale: 1 });
      const newPage = out.addPage([orig.width, orig.height]);
      newPage.drawImage(img, { x: 0, y: 0, width: orig.width, height: orig.height });
    }
    const bytes = await out.save({ useObjectStreams: true });
    if (!best || bytes.length < best.length) best = bytes;
  } catch { /* keep pass 1 */ }
  if (!best) throw new Error("Could not compress this PDF.");
  return { blob: blobOf(best, "pdf"), name: `${baseOf(file.name)}-compressed.pdf` };
}

/* ---------------- Audio / video (browser-native, free) ---------------- */

export function encodeWav(channelData, sampleRate) {
  const numCh = channelData.length;
  const len = channelData[0].length;
  const buffer = new ArrayBuffer(44 + len * numCh * 2);
  const v = new DataView(buffer);
  const wstr = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  wstr(0, "RIFF"); v.setUint32(4, 36 + len * numCh * 2, true); wstr(8, "WAVEfmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, numCh, true);
  v.setUint32(24, sampleRate, true); v.setUint32(28, sampleRate * numCh * 2, true);
  v.setUint16(32, numCh * 2, true); v.setUint16(34, 16, true); wstr(36, "data");
  v.setUint32(40, len * numCh * 2, true);
  let offset = 44;
  for (let i = 0; i < len; i++) {
    for (let c = 0; c < numCh; c++) {
      const s = Math.max(-1, Math.min(1, channelData[c][i]));
      v.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      offset += 2;
    }
  }
  return buffer;
}

async function audioToWav(file) {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) throw new Error("Your browser does not support audio decoding.");
  const ctx = new AC();
  try {
    const audio = await ctx.decodeAudioData(await file.arrayBuffer());
    const channels = [];
    for (let c = 0; c < Math.min(2, audio.numberOfChannels); c++) channels.push(audio.getChannelData(c));
    const wav = encodeWav(channels, audio.sampleRate);
    return { blob: blobOf(wav, "wav"), name: `${baseOf(file.name)}.wav` };
  } catch {
    throw new Error(`Your browser could not decode this ${extOf(file.name).toUpperCase()} audio. Try Chrome or Safari, or a different file.`);
  } finally { ctx.close?.(); }
}

async function videoPoster(file, to, { quality = 0.9 } = {}) {
  const url = URL.createObjectURL(file);
  try {
    const video = document.createElement("video");
    video.muted = true; video.playsInline = true; video.src = url;
    await new Promise((resolve, reject) => {
      video.onloadedmetadata = resolve;
      video.onerror = () => reject(new Error(`Your browser could not play this ${extOf(file.name).toUpperCase()} video to extract a frame.`));
    });
    video.currentTime = Math.min(1, (video.duration || 2) / 2);
    await new Promise((resolve) => { video.onseeked = resolve; setTimeout(resolve, 3000); });
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    canvas.getContext("2d").drawImage(video, 0, 0, canvas.width, canvas.height);
    if (to === "pdf") {
      const { jsPDF } = await import("jspdf");
      const doc = new jsPDF({ orientation: canvas.width > canvas.height ? "landscape" : "portrait", unit: "pt", format: "a4" });
      const pw = doc.internal.pageSize.getWidth(), ph = doc.internal.pageSize.getHeight();
      const scale = Math.min((pw - 48) / canvas.width, (ph - 48) / canvas.height);
      doc.addImage(canvas.toDataURL("image/jpeg", quality), "JPEG",
        (pw - canvas.width * scale) / 2, (ph - canvas.height * scale) / 2, canvas.width * scale, canvas.height * scale);
      return { blob: doc.output("blob"), name: `${baseOf(file.name)}-poster.pdf` };
    }
    const blob = await new Promise((r) => canvas.toBlob(r, MIME[to], to === "png" ? undefined : quality));
    if (!blob) throw new Error("Could not extract a frame from this video.");
    return { blob, name: `${baseOf(file.name)}-poster.${to}` };
  } finally { setTimeout(() => URL.revokeObjectURL(url), 4000); }
}

async function imageOcr(file, to) {
  // Free on-device OCR where the browser provides it (Chrome/Android TextDetector).
  if (!("TextDetector" in window)) {
    throw new Error("OCR is not supported in this browser yet. It works in Chrome on Android; on iPhone, use Live Text in Photos, then paste into a TXT file to convert.");
  }
  const detector = new window.TextDetector();
  const { source } = await loadImage(file);
  const results = await detector.detect(source);
  const text = results.map((r) => r.rawValue).join("\n").trim();
  if (!text) throw new Error("No text was found in this image.");
  return textLikeTo(file, text, to === "ocr-docx" ? "docx" : "txt");
}

async function zipListing(file) {
  const JSZip = (await import("jszip")).default;
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const names = Object.keys(zip.files).sort();
  const text = names.map((n) => `${zip.files[n].dir ? "[folder] " : ""}${n}`).join("\n");
  return { blob: blobOf(text || "(empty archive)", "txt"), name: `${baseOf(file.name)}-contents.txt` };
}

/* ---------------- Router ---------------- */

const IMAGE_EXTS = ["png", "jpg", "jpeg", "webp", "gif", "bmp", "svg", "heic", "heif", "avif", "tif", "tiff", "ico"];
const AUDIO_EXTS = ["mp3", "wav", "m4a", "ogg", "aac", "flac"];
const VIDEO_EXTS = ["mp4", "mov", "webm", "m4v"];

export async function convertFile(file, to, options = {}) {
  const from = extOf(file.name);
  const base = baseOf(file.name);

  if (IMAGE_EXTS.includes(from)) {
    if (to === "pdf") return imageToPdf(file, options);
    if (to === "ocr-txt" || to === "ocr-docx") return imageOcr(file, to);
    return convertImage(file, to, options);
  }

  if (from === "docx") {
    if (to === "summary-txt") {
      const mammoth = (await import("mammoth")).default;
      const { value } = await mammoth.extractRawText(await mammothInput(file));
      return textLikeTo(file, value, to);
    }
    return convertDocx(file, to);
  }
  if (from === "pptx" || from === "ppt") {
    if (from === "ppt") throw new Error("Legacy .PPT is not supported in the browser. Please save it as .PPTX in PowerPoint and try again.");
    return textLikeTo(file, await pptxToText(await file.arrayBuffer()), to);
  }
  if (from === "odt") return textLikeTo(file, await odtToText(await file.arrayBuffer()), to);
  if (from === "epub") return textLikeTo(file, await epubToText(await file.arrayBuffer()), to);
  if (from === "rtf") return textLikeTo(file, rtfToText(await file.text()), to);
  if (from === "doc") return textLikeTo(file, legacyDocToText(await file.arrayBuffer()), to);
  if (from === "zip") return zipListing(file);

  if (from === "pdf") {
    if (to === "txt" || to === "docx" || to === "html" || to === "md" || to === "summary-txt") {
      const pages = await pdfExtractText(file);
      const joined = pages.join("\n\n");
      if (!joined.trim()) throw new Error("No selectable text found in this PDF (it may be a scanned image). Try PDF to JPG, then OCR the image.");
      if (to === "txt") return { blob: blobOf(pages.join("\n\n--- Page break ---\n\n"), "txt"), name: `${base}.txt` };
      return textLikeTo(file, joined, to);
    }
    if (to === "jpg" || to === "png") return pdfToImages(file, to, options);
    if (to === "rotate-pdf") return pdfRotate(file);
    if (to === "split-zip") return pdfSplit(file);
    if (to === "compress-pdf") return pdfCompress(file, options);
    throw new Error(`PDF to ${String(to).toUpperCase()} is not supported.`);
  }

  if (from === "xlsx" || from === "xls" || from === "ods") return convertSpreadsheet(file, to);
  if (AUDIO_EXTS.includes(from)) {
    if (to === "wav") return audioToWav(file);
    throw new Error(`Audio to ${String(to).toUpperCase()} is not supported in the browser. WAV export is free and works.`);
  }
  if (VIDEO_EXTS.includes(from)) {
    if (to === "wav") return audioToWav(file);
    if (to === "jpg" || to === "png" || to === "pdf") return videoPoster(file, to, options);
    throw new Error(`Video to ${String(to).toUpperCase()} needs a video encoder, which browsers do not provide. Free options here: extract audio (WAV) or a poster frame (JPG/PNG/PDF).`);
  }

  const text = await file.text();

  if (from === "txt" || from === "log") {
    if (to === "pdf") return textToPdf(text, `${base}.pdf`);
    if (to === "html") return { blob: blobOf(markdownToHtml(text), "html"), name: `${base}.html` };
    if (to === "md") return { blob: blobOf(text, "md"), name: `${base}.md` };
    if (to === "docx") return textToDocx(text, `${base}.docx`);
    if (to === "summary-txt") return textLikeTo(file, text, to);
  }
  if (from === "md" || from === "markdown") {
    if (to === "html") return { blob: blobOf(markdownToHtml(text), "html"), name: `${base}.html` };
    if (to === "txt") return { blob: blobOf(htmlToText(markdownToHtml(text)), "txt"), name: `${base}.txt` };
    if (to === "pdf") return textToPdf(htmlToText(markdownToHtml(text)), `${base}.pdf`);
    if (to === "docx") return textToDocx(htmlToText(markdownToHtml(text)), `${base}.docx`);
  }
  if (from === "html" || from === "htm") {
    const plain = htmlToText(text);
    if (to === "txt") return { blob: blobOf(plain, "txt"), name: `${base}.txt` };
    if (to === "md") return { blob: blobOf(plain, "md"), name: `${base}.md` };
    if (to === "pdf") return textToPdf(plain, `${base}.pdf`);
    if (to === "docx") return textToDocx(plain, `${base}.docx`);
  }
  if (from === "csv" || from === "tsv") {
    const csvText = from === "tsv" ? text.replace(/\t/g, ",") : text;
    if (to === "json") return { blob: blobOf(JSON.stringify(csvToObjects(csvText), null, 2), "json"), name: `${base}.json` };
    if (to === "xlsx") return csvToXlsx(csvText, `${base}.xlsx`);
    if (to === "html") {
      const rows = parseCsv(csvText);
      const table = rows.map((r, i) =>
        `<tr>${r.map((c) => `<${i === 0 ? "th" : "td"}>${escapeHtml(c)}</${i === 0 ? "th" : "td"}>`).join("")}</tr>`).join("\n");
      return { blob: blobOf(`<!DOCTYPE html>\n<html><head><meta charset="utf-8"><title>${escapeHtml(base)}</title></head><body><table border="1" cellspacing="0" cellpadding="6">\n${table}\n</table></body></html>`, "html"), name: `${base}.html` };
    }
    if (to === "pdf") return tableToPdf(parseCsv(csvText), `${base}.pdf`);
    if (to === "docx") return textToDocx(parseCsv(csvText).map((r) => r.join("\t")).join("\n"), `${base}.docx`);
    if (to === "txt") return { blob: blobOf(text, "txt"), name: `${base}.txt` };
  }
  if (from === "json") {
    let data;
    try { data = JSON.parse(text); } catch { throw new Error("This JSON file could not be parsed — check it is valid JSON."); }
    if (to === "csv") return { blob: blobOf(objectsToCsv(data), "csv"), name: `${base}.csv` };
    if (to === "xml") return { blob: blobOf(jsonToXml(data), "xml"), name: `${base}.xml` };
    if (to === "txt") return { blob: blobOf(JSON.stringify(data, null, 2), "txt"), name: `${base}.txt` };
    if (to === "xlsx") return csvToXlsx(objectsToCsv(data), `${base}.xlsx`);
    if (to === "pdf") return textToPdf(JSON.stringify(data, null, 2), `${base}.pdf`);
    if (to === "html") return { blob: blobOf(`<!DOCTYPE html>\n<html><head><meta charset="utf-8"><title>${escapeHtml(base)}</title></head><body><pre>${escapeHtml(JSON.stringify(data, null, 2))}</pre></body></html>`, "html"), name: `${base}.html` };
  }
  if (from === "xml") {
    if (to === "json") return { blob: blobOf(JSON.stringify(xmlToJson(text), null, 2), "json"), name: `${base}.json` };
    if (to === "txt") return { blob: blobOf(htmlToText(text), "txt"), name: `${base}.txt` };
    if (to === "csv") {
      const data = xmlToJson(text);
      const firstArray = Object.values(data).flatMap((v) => typeof v === "object" ? Object.values(v) : []).find(Array.isArray);
      return { blob: blobOf(objectsToCsv(firstArray || data), "csv"), name: `${base}.csv` };
    }
  }
  if (from === "yaml" || from === "yml") {
    if (to === "json" || to === "txt") {
      const obj = {};
      for (const line of text.split(/\r?\n/)) {
        const m = line.match(/^([\w-]+):\s*(.*)$/);
        if (m) obj[m[1]] = m[2].replace(/^["']|["']$/g, "");
      }
      return { blob: blobOf(JSON.stringify(obj, null, 2), to === "json" ? "json" : "txt"), name: `${base}.${to}` };
    }
  }

  throw new Error(
    `${from.toUpperCase() || "This format"} to ${String(to).toUpperCase()} is not supported in the browser yet. Try one of the free tools listed for this file type.`
  );
}

export async function zipResults(results) {
  const JSZip = (await import("jszip")).default;
  const zip = new JSZip();
  const used = new Set();
  for (const r of results) {
    let name = r.name;
    let n = 2;
    while (used.has(name)) {
      name = `${baseOf(r.name)}-${n}.${extOf(r.name)}`;
      n++;
    }
    used.add(name);
    zip.file(name, r.blob);
  }
  return zip.generateAsync({ type: "blob" });
}
