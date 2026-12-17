// ConvertHive conversion catalogue — EVERYTHING is free.
// status: "working" = runs privately in the browser today, free for everyone.
//         "browser" = free, but depends on browser support (HEIC decode, OCR,
//                     audio/video decode); the UI explains clearly if unsupported.

export const CATEGORIES = [
  "All",
  "Documents",
  "PDF Tools",
  "Images",
  "Excel & Data",
  "Audio & Video",
  "AI & OCR",
  "Editors",
  "Utilities",
];

// Non-conversion feature tools (editors / utilities / account) — all free.
export const FEATURE_TOOLS = [
  { id: "pdf-editor", name: "PDF editor", category: "Editors", note: "Sign, watermark, page numbers, reorder, fill forms — free" },
  { id: "image-editor", name: "Image editor", category: "Editors", note: "Crop, resize presets, filters, compress to KB, favicon, collage — free" },
  { id: "utilities", name: "Everyday utilities", category: "Utilities", note: "QR code, units, currency, password, word counter, JSON, Base64, colour — free" },
  { id: "account", name: "Account & API", category: "Utilities", note: "Local account, history export/import, share links, API keys — free" },
];

const W = "working";
const B = "browser";

export const CATALOGUE = [
  // Documents
  { from: "DOCX", to: "PDF", category: "Documents", status: W, note: "Word document to PDF — free" },
  { from: "DOCX", to: "TXT", category: "Documents", status: W, note: "Extract plain text from Word — free" },
  { from: "DOCX", to: "HTML", category: "Documents", status: W, note: "Word to web page markup — free" },
  { from: "TXT", to: "PDF", category: "Documents", status: W, note: "Plain text to PDF — free" },
  { from: "TXT", to: "DOCX", category: "Documents", status: W, note: "Plain text to Word — free" },
  { from: "MD", to: "PDF", category: "Documents", status: W, note: "Markdown to PDF — free" },
  { from: "MD", to: "HTML", category: "Documents", status: W, note: "Markdown to HTML — free" },
  { from: "HTML", to: "TXT", category: "Documents", status: W, note: "Strip markup to plain text — free" },
  { from: "HTML", to: "PDF", category: "Documents", status: W, note: "Web page file to PDF — free" },
  { from: "HTML", to: "DOCX", category: "Documents", status: W, note: "Web page file to Word — free" },
  { from: "DOC", to: "PDF", category: "Documents", status: W, note: "Legacy Word text to PDF — free" },
  { from: "DOC", to: "DOCX", category: "Documents", status: W, note: "Legacy Word text to modern Word — free" },
  { from: "PPTX", to: "PDF", category: "Documents", status: W, note: "PowerPoint slides to PDF — free" },
  { from: "PPTX", to: "TXT", category: "Documents", status: W, note: "Slide text extraction — free" },
  { from: "ODT", to: "PDF", category: "Documents", status: W, note: "OpenDocument to PDF — free" },
  { from: "ODT", to: "DOCX", category: "Documents", status: W, note: "OpenDocument to Word — free" },
  { from: "EPUB", to: "PDF", category: "Documents", status: W, note: "Ebook to PDF — free" },
  { from: "EPUB", to: "TXT", category: "Documents", status: W, note: "Ebook text extraction — free" },
  { from: "RTF", to: "PDF", category: "Documents", status: W, note: "Rich text to PDF — free" },
  { from: "RTF", to: "DOCX", category: "Documents", status: W, note: "Rich text to Word — free" },

  // PDF tools
  { from: "PDF", to: "TXT", category: "PDF Tools", status: W, note: "Extract text from every page — free" },
  { from: "PDF", to: "DOCX", category: "PDF Tools", status: W, note: "Editable Word document — free" },
  { from: "PDF", to: "JPG", category: "PDF Tools", status: W, note: "Each page as a JPG image — free" },
  { from: "PDF", to: "PNG", category: "PDF Tools", status: W, note: "Each page as a PNG image — free" },
  { from: "PDF", to: "Merge", category: "PDF Tools", status: W, note: "Combine several PDFs into one — free" },
  { from: "PDF", to: "Split", category: "PDF Tools", status: W, note: "Split into one PDF per page (ZIP) — free" },
  { from: "PDF", to: "Rotate", category: "PDF Tools", status: W, note: "Rotate every page 90° — free" },
  { from: "PDF", to: "Compress", category: "PDF Tools", status: W, note: "Shrink PDF file size — free" },
  { from: "PDF", to: "Summary", category: "PDF Tools", status: W, note: "Instant on-device summary — free" },

  // Images
  { from: "PNG", to: "JPG", category: "Images", status: W, note: "With quality + resize controls — free" },
  { from: "JPG", to: "PNG", category: "Images", status: W, note: "Lossless PNG output — free" },
  { from: "PNG", to: "WebP", category: "Images", status: W, note: "Smaller web images — free" },
  { from: "WebP", to: "JPG", category: "Images", status: W, note: "WebP back to JPG — free" },
  { from: "GIF", to: "PNG", category: "Images", status: W, note: "First frame as PNG — free" },
  { from: "BMP", to: "JPG", category: "Images", status: W, note: "Bitmap to JPG — free" },
  { from: "Image", to: "PDF", category: "Images", status: W, note: "Any image into a PDF page — free" },
  { from: "HEIC", to: "JPG", category: "Images", status: B, note: "iPhone photos to JPG — free (Safari/iOS)" },
  { from: "HEIC", to: "PNG", category: "Images", status: B, note: "iPhone photos to PNG — free (Safari/iOS)" },
  { from: "SVG", to: "PNG", category: "Images", status: W, note: "Vector to PNG image — free" },
  { from: "SVG", to: "JPG", category: "Images", status: W, note: "Vector to JPG image — free" },
  { from: "AVIF", to: "JPG", category: "Images", status: B, note: "AVIF to JPG — free" },
  { from: "Image", to: "Remove BG", category: "Images", status: W, note: "Remove plain background → PNG — free" },

  // Excel & data
  { from: "XLSX", to: "PDF", category: "Excel & Data", status: W, note: "Excel sheet to PDF table — free" },
  { from: "XLSX", to: "CSV", category: "Excel & Data", status: W, note: "First sheet to CSV — free" },
  { from: "XLSX", to: "JSON", category: "Excel & Data", status: W, note: "Sheet rows as JSON — free" },
  { from: "XLSX", to: "HTML", category: "Excel & Data", status: W, note: "Sheet as web table — free" },
  { from: "CSV", to: "JSON", category: "Excel & Data", status: W, note: "Rows to JSON objects — free" },
  { from: "CSV", to: "XLSX", category: "Excel & Data", status: W, note: "CSV into an Excel workbook — free" },
  { from: "CSV", to: "PDF", category: "Excel & Data", status: W, note: "CSV table to PDF — free" },
  { from: "JSON", to: "CSV", category: "Excel & Data", status: W, note: "Array of objects to CSV — free" },
  { from: "JSON", to: "XLSX", category: "Excel & Data", status: W, note: "JSON into an Excel workbook — free" },
  { from: "JSON", to: "XML", category: "Excel & Data", status: W, note: "JSON to XML markup — free" },
  { from: "XML", to: "JSON", category: "Excel & Data", status: W, note: "XML to JSON objects — free" },
  { from: "XML", to: "CSV", category: "Excel & Data", status: W, note: "XML records to CSV — free" },
  { from: "YAML", to: "JSON", category: "Excel & Data", status: W, note: "YAML keys to JSON — free" },

  // Audio & video (browser-native decode, free)
  { from: "MP4", to: "WAV", category: "Audio & Video", status: B, note: "Extract audio from video — free" },
  { from: "MOV", to: "WAV", category: "Audio & Video", status: B, note: "Extract audio from iPhone video — free" },
  { from: "MP4", to: "JPG", category: "Audio & Video", status: B, note: "Video poster frame as JPG — free" },
  { from: "MOV", to: "JPG", category: "Audio & Video", status: B, note: "Video poster frame as JPG — free" },
  { from: "MP3", to: "WAV", category: "Audio & Video", status: B, note: "MP3 to uncompressed WAV — free" },
  { from: "M4A", to: "WAV", category: "Audio & Video", status: B, note: "M4A to WAV — free" },
  { from: "OGG", to: "WAV", category: "Audio & Video", status: B, note: "OGG to WAV — free" },
  { from: "WAV", to: "WAV", category: "Audio & Video", status: B, note: "Re-encode / normalise WAV — free" },

  // AI & OCR (on-device, free)
  { from: "Image", to: "Text (OCR)", category: "AI & OCR", status: B, note: "Extract text from a photo — free (Chrome/Android)" },
  { from: "Scan", to: "Word (OCR)", category: "AI & OCR", status: B, note: "Scanned page to editable Word — free (Chrome/Android)" },
  { from: "PDF", to: "Summary (AI)", category: "AI & OCR", status: W, note: "Instant on-device summary — free" },
  { from: "DOCX", to: "Summary", category: "AI & OCR", status: W, note: "Instant on-device summary — free" },
  { from: "TXT", to: "Summary", category: "AI & OCR", status: W, note: "Instant on-device summary — free" },
];

// Valid output formats per input extension — all free, all client-side.
const IMG_OUT = ["jpg", "png", "webp", "pdf", "remove-bg", "ocr-txt", "ocr-docx"];
export const OUTPUTS = {
  png: IMG_OUT, jpg: IMG_OUT, jpeg: IMG_OUT, webp: IMG_OUT, gif: IMG_OUT,
  bmp: IMG_OUT, svg: IMG_OUT, heic: IMG_OUT, heif: IMG_OUT, avif: IMG_OUT,
  tif: IMG_OUT, tiff: IMG_OUT, ico: IMG_OUT,
  txt: ["pdf", "docx", "html", "md", "summary-txt"],
  log: ["pdf", "docx", "html", "md", "summary-txt"],
  md: ["pdf", "html", "txt", "docx"],
  markdown: ["pdf", "html", "txt", "docx"],
  html: ["pdf", "docx", "txt", "md"],
  htm: ["pdf", "docx", "txt", "md"],
  csv: ["xlsx", "pdf", "json", "html", "docx", "txt"],
  tsv: ["xlsx", "pdf", "json", "html", "docx", "txt"],
  json: ["csv", "xlsx", "xml", "pdf", "html", "txt"],
  xml: ["json", "csv", "txt"],
  yaml: ["json", "txt"],
  yml: ["json", "txt"],
  docx: ["pdf", "txt", "html", "summary-txt"],
  doc: ["pdf", "docx", "txt", "html"],
  pptx: ["pdf", "txt", "html", "docx"],
  odt: ["pdf", "docx", "txt", "html"],
  epub: ["pdf", "txt", "docx", "html"],
  rtf: ["pdf", "docx", "txt", "html"],
  pdf: ["docx", "txt", "jpg", "png", "compress-pdf", "split-zip", "rotate-pdf", "html", "md", "summary-txt"],
  xlsx: ["pdf", "csv", "json", "html", "docx", "txt"],
  xls: ["pdf", "csv", "json", "html", "docx", "txt"],
  ods: ["pdf", "csv", "json", "html", "docx", "txt"],
  mp3: ["wav"], wav: ["wav"], m4a: ["wav"], ogg: ["wav"], aac: ["wav"], flac: ["wav"],
  mp4: ["wav", "jpg", "png", "pdf"],
  mov: ["wav", "jpg", "png", "pdf"],
  webm: ["wav", "jpg", "png", "pdf"],
  m4v: ["wav", "jpg", "png", "pdf"],
  zip: ["txt"],
};

export const OUTPUT_LABELS = {
  "split-zip": "Split pages (ZIP)",
  "rotate-pdf": "Rotate 90° (PDF)",
  "compress-pdf": "Compress (PDF)",
  "remove-bg": "Remove background (PNG)",
  "ocr-txt": "OCR text (TXT)",
  "ocr-docx": "OCR to Word (DOCX)",
  "summary-txt": "Summary (TXT)",
};

// Formats with no honest browser conversion path today.
export const SERVER_ONLY_EXTS = ["mobi", "rar", "ppt", "mkv", "avi"];

export function extOf(name) {
  const i = name.lastIndexOf(".");
  return i >= 0 ? name.slice(i + 1).toLowerCase() : "";
}

export function baseOf(name) {
  const i = name.lastIndexOf(".");
  return i >= 0 ? name.slice(0, i) : name;
}

export function formatSize(bytes) {
  if (!bytes && bytes !== 0) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
