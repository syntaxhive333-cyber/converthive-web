// ConvertHive client-side conversion engine.
// Everything here runs in the browser. Heavy libraries are dynamically
// imported so the initial page stays light.

import { extOf, baseOf } from "./catalogue";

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
};

function blobOf(content, ext) {
  return new Blob([content], { type: MIME[ext] || "application/octet-stream" });
}

/* ---------------- Images (canvas) ---------------- */

async function loadImage(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = () => reject(new Error("Could not read this image."));
      img.src = url;
    });
    return img;
  } finally {
    // Keep URL alive until draw completes; revoke in caller via setTimeout.
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
}

export async function convertImage(file, to, { quality = 0.9, maxWidth = 0 } = {}) {
  const img = await loadImage(file);
  let { naturalWidth: w, naturalHeight: h } = img;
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
  ctx.drawImage(img, 0, 0, w, h);
  const blob = await new Promise((resolve) =>
    canvas.toBlob(resolve, MIME[to], to === "png" ? undefined : quality)
  );
  if (!blob) throw new Error(`Your browser could not encode ${to.toUpperCase()}.`);
  return { blob, name: `${baseOf(file.name)}.${to}` };
}

export async function imageToPdf(file, { quality = 0.92, maxWidth = 0 } = {}) {
  const img = await loadImage(file);
  let { naturalWidth: w, naturalHeight: h } = img;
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
  ctx.drawImage(img, 0, 0, w, h);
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

export function htmlToText(html) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc.querySelectorAll("script,style").forEach((n) => n.remove());
  return (doc.body?.innerText || doc.body?.textContent || "").trim();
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
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  if (doc.querySelector("parsererror")) throw new Error("This XML file could not be parsed.");
  const walk = (node) => {
    const children = [...node.children];
    if (!children.length) return node.textContent.trim();
    const obj = {};
    for (const child of children) {
      const value = walk(child);
      if (obj[child.tagName] === undefined) obj[child.tagName] = value;
      else if (Array.isArray(obj[child.tagName])) obj[child.tagName].push(value);
      else obj[child.tagName] = [obj[child.tagName], value];
    }
    return obj;
  };
  return { [doc.documentElement.tagName]: walk(doc.documentElement) };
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

async function convertDocx(file, to) {
  const mammoth = (await import("mammoth")).default;
  const arrayBuffer = await file.arrayBuffer();
  if (to === "html") {
    const { value } = await mammoth.convertToHtml({ arrayBuffer });
    const full = `<!DOCTYPE html>\n<html lang="en">\n<head><meta charset="utf-8"><title>${escapeHtml(baseOf(file.name))}</title></head>\n<body>\n${value}\n</body>\n</html>`;
    return { blob: blobOf(full, "html"), name: `${baseOf(file.name)}.html` };
  }
  const { value: text } = await mammoth.extractRawText({ arrayBuffer });
  if (to === "txt") return { blob: blobOf(text, "txt"), name: `${baseOf(file.name)}.txt` };
  if (to === "pdf") return textToPdf(text, `${baseOf(file.name)}.pdf`);
  throw new Error(`DOCX to ${to.toUpperCase()} is not supported in the browser.`);
}

/* ---------------- PDF (pdfjs + pdf-lib) ---------------- */

async function loadPdfJs() {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc =
    `https://unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs`;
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
    return { blob: blobOf(XLSX.utils.sheet_to_txt(sheet), "txt"), name: `${baseOf(file.name)}.txt` };
  }
  throw new Error(`Spreadsheet to ${to.toUpperCase()} needs the server engine.`);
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

/* ---------------- Router ---------------- */

const IMAGE_EXTS = ["png", "jpg", "jpeg", "webp", "gif", "bmp"];

export async function convertFile(file, to, options = {}) {
  const from = extOf(file.name);

  if (IMAGE_EXTS.includes(from)) {
    if (to === "pdf") return imageToPdf(file, options);
    return convertImage(file, to, options);
  }

  if (from === "docx") return convertDocx(file, to);

  if (from === "pdf") {
    if (to === "txt") return pdfToText(file);
    if (to === "jpg" || to === "png") return pdfToImages(file, to, options);
    if (to === "rotate-pdf") return pdfRotate(file);
    if (to === "split-zip") return pdfSplit(file);
    throw new Error("That PDF conversion needs the server engine.");
  }

  if (from === "xlsx" || from === "xls") return convertSpreadsheet(file, to);

  // Text-family formats
  const text = await file.text();

  if (from === "txt") {
    if (to === "pdf") return textToPdf(text, `${baseOf(file.name)}.pdf`);
    if (to === "html") return { blob: blobOf(markdownToHtml(text), "html"), name: `${baseOf(file.name)}.html` };
    if (to === "md") return { blob: blobOf(text, "md"), name: `${baseOf(file.name)}.md` };
  }
  if (from === "md" || from === "markdown") {
    if (to === "html") return { blob: blobOf(markdownToHtml(text), "html"), name: `${baseOf(file.name)}.html` };
    if (to === "txt") return { blob: blobOf(text.replace(/[#>*`]/g, ""), "txt"), name: `${baseOf(file.name)}.txt` };
    if (to === "pdf") return textToPdf(htmlToText(markdownToHtml(text)), `${baseOf(file.name)}.pdf`);
  }
  if (from === "html" || from === "htm") {
    const plain = htmlToText(text);
    if (to === "txt") return { blob: blobOf(plain, "txt"), name: `${baseOf(file.name)}.txt` };
    if (to === "md") return { blob: blobOf(plain, "md"), name: `${baseOf(file.name)}.md` };
    if (to === "pdf") return textToPdf(plain, `${baseOf(file.name)}.pdf`);
  }
  if (from === "csv") {
    if (to === "json") return { blob: blobOf(JSON.stringify(csvToObjects(text), null, 2), "json"), name: `${baseOf(file.name)}.json` };
    if (to === "xlsx") return csvToXlsx(text, `${baseOf(file.name)}.xlsx`);
    if (to === "html") {
      const rows = parseCsv(text);
      const table = rows.map((r, i) =>
        `<tr>${r.map((c) => `<${i === 0 ? "th" : "td"}>${escapeHtml(c)}</${i === 0 ? "th" : "td"}>`).join("")}</tr>`
      ).join("\n");
      return { blob: blobOf(`<!DOCTYPE html>\n<html><head><meta charset="utf-8"><title>${escapeHtml(baseOf(file.name))}</title></head><body><table border="1" cellspacing="0" cellpadding="6">\n${table}\n</table></body></html>`, "html"), name: `${baseOf(file.name)}.html` };
    }
    if (to === "pdf") return textToPdf(text, `${baseOf(file.name)}.pdf`);
  }
  if (from === "json") {
    const data = JSON.parse(text);
    if (to === "csv") return { blob: blobOf(objectsToCsv(data), "csv"), name: `${baseOf(file.name)}.csv` };
    if (to === "xml") return { blob: blobOf(jsonToXml(data), "xml"), name: `${baseOf(file.name)}.xml` };
    if (to === "txt") return { blob: blobOf(JSON.stringify(data, null, 2), "txt"), name: `${baseOf(file.name)}.txt` };
  }
  if (from === "xml") {
    if (to === "json") return { blob: blobOf(JSON.stringify(xmlToJson(text), null, 2), "json"), name: `${baseOf(file.name)}.json` };
    if (to === "txt") return { blob: blobOf(htmlToText(text), "txt"), name: `${baseOf(file.name)}.txt` };
  }

  throw new Error(
    `${from.toUpperCase() || "This format"} to ${String(to).toUpperCase()} needs the ConvertHive server engine — coming in the backend phase.`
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
