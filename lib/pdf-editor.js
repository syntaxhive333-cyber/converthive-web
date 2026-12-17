// ConvertHive PDF editor engine (pdf-lib only, no new dependencies).
//
// Every function takes a File/Blob-like object with `arrayBuffer()` and
// `name`, and (except pdfInfo) returns `{ name, blob }` with a PDF blob.
//
// COORDINATES: PDF natively measures from the bottom-left, but for UI
// friendliness this module measures `x` from the LEFT edge and `y` from the
// TOP edge of the page, in PDF points (1/72 inch). For pdfAddText, `y` is
// the distance from the top edge down to the TOP of the text; for pdfSign,
// `y` is the distance from the top edge down to the top of the signature.
// The conversion to PDF coordinates happens internally.
//
// PASSWORD PROTECTION: pdf-lib cannot encrypt PDFs. See PDF_ENCRYPTION_NOTE
// below — this module deliberately does not fake password protection.

import {
  PDFDocument, StandardFonts, rgb, degrees,
  PDFTextField, PDFCheckBox, PDFDropdown, PDFOptionList,
  PDFRadioGroup, PDFButton, PDFSignature,
} from "pdf-lib";

export const PDF_ENCRYPTION_NOTE =
  "Password protection (encryption) is not available in ConvertHive: the " +
  "PDF library used here (pdf-lib) cannot encrypt PDFs, so we do not offer " +
  "a fake 'protect' option that would leave your file unprotected. To add " +
  "a real password, open the PDF in a desktop PDF app (e.g. Adobe Acrobat) " +
  "and use its Protect/Encrypt feature, or put the file in a password-" +
  "protected ZIP archive before sharing it.";

// Alias so UI code can refer to the note by either name.
export const pdfProtectNote = PDF_ENCRYPTION_NOTE;

/* ---------------- helpers ---------------- */

function baseName(file) {
  const name = (file && file.name) || "document.pdf";
  return name.replace(/\.pdf$/i, "") || "document";
}

function out(file, suffix, bytes) {
  return {
    name: `${baseName(file)}-${suffix}.pdf`,
    blob: new Blob([bytes], { type: "application/pdf" }),
  };
}

async function loadPdf(file) {
  if (!file || typeof file.arrayBuffer !== "function") {
    throw new TypeError("Expected a File/Blob-like object with arrayBuffer().");
  }
  let bytes;
  try {
    bytes = await file.arrayBuffer();
  } catch {
    throw new Error("Could not read the selected file.");
  }
  try {
    return await PDFDocument.load(bytes);
  } catch (e) {
    throw new Error(
      "Could not open this PDF. It may be corrupt or password-protected " +
      "(password-protected PDFs cannot be edited here). " +
      (e && e.message ? `(${e.message})` : "")
    );
  }
}

// Accepts: undefined (black), "#rgb"/"#rrggbb", [r,g,b] (0-1 or 0-255),
// {r,g,b} (0-1 or 0-255), or a pdf-lib rgb() color (passed through).
function toColor(color) {
  if (color == null) return rgb(0, 0, 0);
  if (typeof color === "string") {
    const m = color.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
    if (!m) throw new Error(`Invalid color "${color}". Use a hex color like "#1a73e8".`);
    let hex = m[1];
    if (hex.length === 3) hex = [...hex].map((c) => c + c).join("");
    const n = parseInt(hex, 16);
    return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
  }
  const parts = Array.isArray(color) ? color : [color.r, color.g, color.b];
  if (parts.length === 3 && parts.every((v) => typeof v === "number")) {
    const scale = parts.some((v) => v > 1) ? 255 : 1;
    return rgb(...parts.map((v) => Math.min(1, Math.max(0, v / scale))));
  }
  if (typeof color === "object" && color.type === "RGB") return color; // pdf-lib rgb()
  throw new Error("Invalid color. Use a hex string, [r,g,b] array, or {r,g,b} object.");
}

function pageAt(doc, page1Based) {
  const total = doc.getPageCount();
  if (!Number.isInteger(page1Based) || page1Based < 1 || page1Based > total) {
    throw new Error(`Page ${page1Based} does not exist — this PDF has ${total} page(s).`);
  }
  return doc.getPage(page1Based - 1);
}

function fieldType(field) {
  if (field instanceof PDFTextField) return "text";
  if (field instanceof PDFCheckBox) return "checkbox";
  if (field instanceof PDFDropdown) return "dropdown";
  if (field instanceof PDFOptionList) return "option-list";
  if (field instanceof PDFRadioGroup) return "radio";
  if (field instanceof PDFButton) return "button";
  if (field instanceof PDFSignature) return "signature";
  return "unknown";
}

function fieldValue(field) {
  switch (fieldType(field)) {
    case "text": return field.getText() ?? "";
    case "checkbox": return field.isChecked();
    case "dropdown":
    case "option-list": return field.getSelected();
    case "radio": return field.getSelected() ?? "";
    default: return "";
  }
}

/* ---------------- info ---------------- */

/**
 * Inspect a PDF.
 * @returns {Promise<{pages:number, width:number, height:number,
 *   pageSizes:{width:number,height:number}[],
 *   fields:{name:string,type:string,value:*}[]}>}
 * width/height are the FIRST page size in points. Field types: text,
 * checkbox, dropdown, option-list, radio, button, signature, unknown.
 * Values: string (text/radio), boolean (checkbox), string[] (dropdown/
 * option-list).
 */
export async function pdfInfo(file) {
  const doc = await loadPdf(file);
  const pageSizes = doc.getPages().map((p) => {
    const { width, height } = p.getSize();
    return { width, height };
  });
  let fields = [];
  try {
    fields = doc.getForm().getFields().map((f) => ({
      name: f.getName(),
      type: fieldType(f),
      value: fieldValue(f),
    }));
  } catch { /* no AcroForm — fields stays [] */ }
  return {
    pages: doc.getPageCount(),
    width: pageSizes[0]?.width ?? 0,
    height: pageSizes[0]?.height ?? 0,
    pageSizes,
    fields,
  };
}

/* ---------------- add text ---------------- */

/**
 * Draw text on one page. `x` from left edge, `y` from TOP edge to the top
 * of the text (points). Multi-line text (\n) is supported.
 */
export async function pdfAddText(file, { text, page = 1, x = 48, y = 48, size = 14, color } = {}) {
  if (!text || !String(text).trim()) throw new Error("Please enter some text to add.");
  if (!(size > 0)) throw new Error("Text size must be greater than 0.");
  const doc = await loadPdf(file);
  const target = pageAt(doc, page);
  const { height } = target.getSize();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const lines = String(text).split(/\r?\n/);
  const lineHeight = size * 1.25;
  lines.forEach((line, i) => {
    target.drawText(line, {
      x,
      // y is from the top to the top of the text; baseline sits ~0.8*size below that.
      y: height - y - size * 0.8 - i * lineHeight,
      size,
      font,
      color: toColor(color),
    });
  });
  return out(file, "edited", await doc.save());
}

/* ---------------- watermark ---------------- */

/** Diagonal watermark text centred on every page. */
export async function pdfWatermark(file, { text, opacity = 0.18, size = 48, angle = 45, color } = {}) {
  if (!text || !String(text).trim()) throw new Error("Please enter watermark text.");
  if (!(opacity >= 0 && opacity <= 1)) throw new Error("Watermark opacity must be between 0 and 1.");
  const doc = await loadPdf(file);
  const font = await doc.embedFont(StandardFonts.HelveticaBold);
  const label = String(text);
  const textWidth = font.widthOfTextAtSize(label, size);
  const rad = (angle * Math.PI) / 180;
  for (const page of doc.getPages()) {
    const { width, height } = page.getSize();
    // drawText rotates around the baseline start point, so offset by the
    // rotated half-text vector to keep the watermark centred.
    const dx = (textWidth / 2) * Math.cos(rad) - (size / 3) * Math.sin(rad);
    const dy = (textWidth / 2) * Math.sin(rad) + (size / 3) * Math.cos(rad);
    page.drawText(label, {
      x: width / 2 - dx,
      y: height / 2 - dy,
      size,
      font,
      color: color == null ? rgb(0.55, 0.55, 0.55) : toColor(color),
      opacity,
      rotate: degrees(angle),
    });
  }
  return out(file, "watermarked", await doc.save());
}

/* ---------------- page numbers ---------------- */

const NUMBER_POSITIONS = [
  "bottom-center", "bottom-left", "bottom-right",
  "top-center", "top-left", "top-right",
];

/**
 * Stamp page numbers on every page.
 * position: bottom-center (default) | bottom-left | bottom-right |
 *           top-center | top-left | top-right
 * format: may contain {n} and {total}, e.g. "Page {n} of {total}".
 * startAt: number shown on the first page.
 */
export async function pdfPageNumbers(file, {
  position = "bottom-center", startAt = 1,
  format = "Page {n} of {total}", size = 11, color, margin = 36,
} = {}) {
  if (!NUMBER_POSITIONS.includes(position)) {
    throw new Error(`Invalid position "${position}". Use one of: ${NUMBER_POSITIONS.join(", ")}.`);
  }
  if (!Number.isInteger(startAt)) throw new Error("startAt must be a whole number.");
  const doc = await loadPdf(file);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const total = doc.getPageCount();
  doc.getPages().forEach((page, i) => {
    const { width, height } = page.getSize();
    const label = String(format)
      .replaceAll("{n}", String(startAt + i))
      .replaceAll("{total}", String(total));
    const textWidth = font.widthOfTextAtSize(label, size);
    const x = position.endsWith("left") ? margin
      : position.endsWith("right") ? width - margin - textWidth
      : (width - textWidth) / 2;
    const y = position.startsWith("top") ? height - margin : margin;
    page.drawText(label, { x, y, size, font, color: toColor(color) });
  });
  return out(file, "numbered", await doc.save());
}

/* ---------------- reorder / delete ---------------- */

/**
 * Reorder and/or delete pages. `order` is the list of 1-based page numbers
 * to keep, in the desired order (omit a page to delete it).
 * Example: order [3,1] on a 3-page PDF -> pages 3 then 1 (page 2 deleted).
 */
export async function pdfReorderDelete(file, { order } = {}) {
  const doc = await loadPdf(file);
  const total = doc.getPageCount();
  if (!Array.isArray(order) || order.length === 0) {
    throw new Error("Choose at least one page to keep (order must be a non-empty list).");
  }
  const seen = new Set();
  for (const n of order) {
    if (!Number.isInteger(n) || n < 1 || n > total) {
      throw new Error(`Page ${n} does not exist — this PDF has ${total} page(s).`);
    }
    if (seen.has(n)) throw new Error(`Page ${n} appears twice in the new order.`);
    seen.add(n);
  }
  const next = await PDFDocument.create();
  const copied = await next.copyPages(doc, order.map((n) => n - 1));
  copied.forEach((p) => next.addPage(p));
  // Preserve document metadata across the rebuild.
  if (doc.getTitle()) next.setTitle(doc.getTitle());
  if (doc.getAuthor()) next.setAuthor(doc.getAuthor());
  if (doc.getSubject()) next.setSubject(doc.getSubject());
  if (doc.getKeywords()) next.setKeywords(doc.getKeywords().split(/,\s*/));
  return out(file, "reordered", await next.save());
}

/* ---------------- rotate ---------------- */

/**
 * Rotate pages by `angle` degrees (multiple of 90, added to any existing
 * rotation). `pages`: "all" (default) or an array of 1-based page numbers.
 */
export async function pdfRotatePages(file, { pages = "all", angle = 90 } = {}) {
  if (!Number.isFinite(angle) || angle % 90 !== 0) {
    throw new Error("Rotation angle must be a multiple of 90 degrees (90, 180, 270…).");
  }
  const doc = await loadPdf(file);
  const targets = pages === "all"
    ? doc.getPages()
    : (Array.isArray(pages) ? pages : [pages]).map((n) => pageAt(doc, n));
  if (targets.length === 0) throw new Error("Choose at least one page to rotate.");
  for (const page of targets) {
    const current = page.getRotation().angle || 0;
    page.setRotation(degrees(((current + angle) % 360 + 360) % 360));
  }
  return out(file, "rotated", await doc.save());
}

/* ---------------- sign ---------------- */

/**
 * Sign a page. Provide `signaturePng` (Uint8Array/ArrayBuffer of PNG bytes,
 * e.g. from a signature pad canvas) OR `typedName` (drawn in
 * TimesRomanItalic as a script-like signature). `x` from left, `y` from TOP
 * to the top of the signature (points); defaults place it near the
 * bottom-left. A signature line and the date are drawn underneath
 * (pass showDate:false to omit, or date:"2026-12-17" to override).
 */
export async function pdfSign(file, {
  signaturePng = null, typedName = "", page = 1,
  x = 48, y, width = 180, showDate = true, date,
} = {}) {
  if (!signaturePng && !(typedName && String(typedName).trim())) {
    throw new Error("Draw a signature or type your name to sign.");
  }
  if (!(width > 0)) throw new Error("Signature width must be greater than 0.");
  const doc = await loadPdf(file);
  const target = pageAt(doc, page);
  const { height: pageHeight } = target.getSize();

  let sigHeight;
  if (signaturePng) {
    let image;
    try {
      image = await doc.embedPng(signaturePng);
    } catch {
      throw new Error("The signature image could not be read — please draw it again (PNG expected).");
    }
    sigHeight = width * (image.height / image.width);
    const top = y ?? Math.max(48, pageHeight - 110 - sigHeight);
    target.drawImage(image, { x, y: pageHeight - top - sigHeight, width, height: sigHeight });
    await drawSignLine(target, doc, x, pageHeight - top - sigHeight, width, showDate, date);
  } else {
    const font = await doc.embedFont(StandardFonts.TimesRomanItalic);
    const name = String(typedName).trim();
    // Fit the typed name into the signature width (cap the size for short names).
    let size = 30;
    while (size > 10 && font.widthOfTextAtSize(name, size) > width) size -= 2;
    sigHeight = size * 1.2;
    const top = y ?? Math.max(48, pageHeight - 110 - sigHeight);
    target.drawText(name, {
      x, y: pageHeight - top - size * 0.8, size, font, color: rgb(0.05, 0.05, 0.35),
    });
    await drawSignLine(target, doc, x, pageHeight - top - sigHeight, width, showDate, date);
  }
  return out(file, "signed", await doc.save());
}

async function drawSignLine(page, doc, x, baselineY, width, showDate, date) {
  page.drawLine({
    start: { x, y: baselineY - 6 },
    end: { x: x + width, y: baselineY - 6 },
    thickness: 0.75,
    color: rgb(0.35, 0.35, 0.35),
  });
  if (showDate) {
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const label = date || new Date().toISOString().slice(0, 10);
    page.drawText(`Signed: ${label}`, {
      x, y: baselineY - 20, size: 9, font, color: rgb(0.35, 0.35, 0.35),
    });
  }
}

/* ---------------- fill form ---------------- */

/**
 * Fill AcroForm fields. `values` maps field name -> value:
 * text fields take a string, checkboxes a boolean (or "true"/"yes"/"on"),
 * dropdown/option-list/radio take the option string (or string[] for
 * multi-select option lists). Set flatten:true to bake values into the page
 * and remove the form fields. Unknown field names throw a clear error
 * listing the fields that do exist.
 */
export async function pdfFillForm(file, { values = {}, flatten = false } = {}) {
  const entries = Object.entries(values || {});
  if (entries.length === 0) throw new Error("No form values were provided.");
  const doc = await loadPdf(file);
  const form = doc.getForm();
  const known = form.getFields().map((f) => f.getName());
  if (known.length === 0) throw new Error("This PDF has no fillable form fields.");
  for (const [name, value] of entries) {
    if (!known.includes(name)) {
      throw new Error(`Form field "${name}" does not exist. Available fields: ${known.join(", ")}.`);
    }
    const field = form.getField(name);
    const type = fieldType(field);
    try {
      if (type === "text") field.setText(value == null ? "" : String(value));
      else if (type === "checkbox") {
        const on = value === true || ["true", "yes", "on", "1"].includes(String(value).toLowerCase());
        if (on) field.check(); else field.uncheck();
      } else if (type === "dropdown" || type === "option-list" || type === "radio") {
        field.select(value);
      } else {
        throw new Error(`Field "${name}" is a ${type} field and cannot be filled this way.`);
      }
    } catch (e) {
      if (e.message.includes("cannot be filled")) throw e;
      throw new Error(`Could not fill field "${name}" (${type}): ${e.message}`);
    }
  }
  try { form.updateFieldAppearances(); } catch { /* appearances regenerate in readers */ }
  if (flatten) form.flatten();
  return out(file, "filled", await doc.save());
}

/* ---------------- metadata ---------------- */

/**
 * Set document metadata. Only provided fields change; `keywords` may be an
 * array or a comma-separated string.
 */
export async function pdfSetMetadata(file, { title, author, subject, keywords } = {}) {
  if (title === undefined && author === undefined && subject === undefined && keywords === undefined) {
    throw new Error("Provide at least one of title, author, subject, or keywords.");
  }
  const doc = await loadPdf(file);
  if (title !== undefined) doc.setTitle(String(title));
  if (author !== undefined) doc.setAuthor(String(author));
  if (subject !== undefined) doc.setSubject(String(subject));
  if (keywords !== undefined) {
    const list = Array.isArray(keywords)
      ? keywords.map(String)
      : String(keywords).split(",").map((k) => k.trim()).filter(Boolean);
    doc.setKeywords(list);
  }
  doc.setModificationDate(new Date());
  return out(file, "metadata", await doc.save());
}
