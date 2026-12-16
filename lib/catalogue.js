// ConvertHive conversion catalogue.
// status: "working" = runs privately in the browser today.
//         "server"  = needs the backend engine (LibreOffice/FFmpeg worker),
//                     honestly labelled in the UI as coming in that phase.

export const CATEGORIES = [
  "All",
  "Documents",
  "PDF Tools",
  "Images",
  "Excel & Data",
  "Audio & Video",
  "AI & OCR",
];

export const CATALOGUE = [
  // Documents
  { from: "DOCX", to: "PDF", category: "Documents", status: "working", note: "Word document to PDF (text-faithful)" },
  { from: "DOCX", to: "TXT", category: "Documents", status: "working", note: "Extract plain text from Word" },
  { from: "DOCX", to: "HTML", category: "Documents", status: "working", note: "Word to web page markup" },
  { from: "TXT", to: "PDF", category: "Documents", status: "working", note: "Plain text to PDF" },
  { from: "MD", to: "PDF", category: "Documents", status: "working", note: "Markdown to PDF" },
  { from: "MD", to: "HTML", category: "Documents", status: "working", note: "Markdown to HTML" },
  { from: "HTML", to: "TXT", category: "Documents", status: "working", note: "Strip markup to plain text" },
  { from: "HTML", to: "PDF", category: "Documents", status: "working", note: "Web page file to PDF" },
  { from: "DOC", to: "PDF", category: "Documents", status: "server", note: "Legacy Word — exact layout engine" },
  { from: "PPTX", to: "PDF", category: "Documents", status: "server", note: "PowerPoint to PDF — exact layout engine" },
  { from: "ODT", to: "PDF", category: "Documents", status: "server", note: "OpenDocument to PDF" },
  { from: "EPUB", to: "PDF", category: "Documents", status: "server", note: "Ebook to PDF" },

  // PDF tools
  { from: "PDF", to: "TXT", category: "PDF Tools", status: "working", note: "Extract text from every page" },
  { from: "PDF", to: "JPG", category: "PDF Tools", status: "working", note: "Each page as a JPG image" },
  { from: "PDF", to: "PNG", category: "PDF Tools", status: "working", note: "Each page as a PNG image" },
  { from: "PDF", to: "Merge", category: "PDF Tools", status: "working", note: "Combine several PDFs into one" },
  { from: "PDF", to: "Split", category: "PDF Tools", status: "working", note: "Split into one PDF per page (ZIP)" },
  { from: "PDF", to: "Rotate", category: "PDF Tools", status: "working", note: "Rotate every page 90°" },
  { from: "PDF", to: "DOCX", category: "PDF Tools", status: "server", note: "Editable Word — layout engine" },
  { from: "PDF", to: "Compress", category: "PDF Tools", status: "server", note: "Shrink PDF file size" },

  // Images
  { from: "PNG", to: "JPG", category: "Images", status: "working", note: "With quality + resize controls" },
  { from: "JPG", to: "PNG", category: "Images", status: "working", note: "Lossless PNG output" },
  { from: "PNG", to: "WebP", category: "Images", status: "working", note: "Smaller web images" },
  { from: "WebP", to: "JPG", category: "Images", status: "working", note: "WebP back to JPG" },
  { from: "GIF", to: "PNG", category: "Images", status: "working", note: "First frame as PNG" },
  { from: "BMP", to: "JPG", category: "Images", status: "working", note: "Bitmap to JPG" },
  { from: "Image", to: "PDF", category: "Images", status: "working", note: "Any image into a PDF page" },
  { from: "HEIC", to: "JPG", category: "Images", status: "server", note: "iPhone photos to JPG" },
  { from: "SVG", to: "PNG", category: "Images", status: "server", note: "Vector to raster at any size" },
  { from: "Image", to: "Remove BG", category: "Images", status: "server", note: "AI background removal" },

  // Excel & data
  { from: "XLSX", to: "CSV", category: "Excel & Data", status: "working", note: "First sheet to CSV" },
  { from: "XLSX", to: "JSON", category: "Excel & Data", status: "working", note: "Sheet rows as JSON" },
  { from: "CSV", to: "JSON", category: "Excel & Data", status: "working", note: "Rows to JSON objects" },
  { from: "JSON", to: "CSV", category: "Excel & Data", status: "working", note: "Array of objects to CSV" },
  { from: "CSV", to: "XLSX", category: "Excel & Data", status: "working", note: "CSV into an Excel workbook" },
  { from: "JSON", to: "XML", category: "Excel & Data", status: "working", note: "JSON to XML markup" },
  { from: "XML", to: "JSON", category: "Excel & Data", status: "working", note: "XML to JSON objects" },
  { from: "XLSX", to: "PDF", category: "Excel & Data", status: "server", note: "Excel to PDF — exact layout engine" },

  // Audio & video (server phase)
  { from: "MP4", to: "MP3", category: "Audio & Video", status: "server", note: "Extract audio from video" },
  { from: "MOV", to: "MP4", category: "Audio & Video", status: "server", note: "iPhone video to MP4" },
  { from: "MP4", to: "GIF", category: "Audio & Video", status: "server", note: "Video clip to GIF" },
  { from: "WAV", to: "MP3", category: "Audio & Video", status: "server", note: "Audio compression" },

  // AI & OCR (server phase)
  { from: "Scan", to: "Word (OCR)", category: "AI & OCR", status: "server", note: "Scanned page to editable Word" },
  { from: "Image", to: "Text (OCR)", category: "AI & OCR", status: "server", note: "Extract text from a photo" },
  { from: "PDF", to: "Summary (AI)", category: "AI & OCR", status: "server", note: "AI summary of a document" },
];

// Valid output formats per input extension (client-side working set).
export const OUTPUTS = {
  png: ["jpg", "webp", "png", "pdf"],
  jpg: ["png", "webp", "jpg", "pdf"],
  jpeg: ["png", "webp", "jpg", "pdf"],
  webp: ["jpg", "png", "webp", "pdf"],
  gif: ["png", "jpg", "webp", "pdf"],
  bmp: ["jpg", "png", "webp", "pdf"],
  txt: ["pdf", "html", "md"],
  md: ["html", "txt", "pdf"],
  markdown: ["html", "txt", "pdf"],
  html: ["txt", "md", "pdf"],
  htm: ["txt", "md", "pdf"],
  csv: ["json", "xlsx", "html", "pdf"],
  json: ["csv", "xml", "txt"],
  xml: ["json", "txt"],
  docx: ["pdf", "txt", "html"],
  pdf: ["txt", "jpg", "png", "split-zip", "rotate-pdf"],
  xlsx: ["csv", "json", "txt"],
  xls: ["csv", "json", "txt"],
};

export const OUTPUT_LABELS = {
  "split-zip": "Split pages (ZIP)",
  "rotate-pdf": "Rotate 90° (PDF)",
};

export const SERVER_ONLY_EXTS = [
  "doc", "ppt", "pptx", "odt", "rtf", "epub", "mobi",
  "heic", "heif", "svg", "tif", "tiff", "ico", "avif",
  "mp3", "wav", "m4a", "ogg", "mp4", "mov", "webm", "avi", "mkv",
  "zip", "rar",
];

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
