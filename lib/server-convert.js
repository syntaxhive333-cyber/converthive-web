// ConvertHive server-side conversion core for POST /api/convert.
//
// The route handler (app/api/convert/route.js) is a thin wrapper around
// handleConvertRequest() here so the whole API can be tested in plain Node
// (tests/server.test.mjs) without Next.js.
//
// WHAT RUNS ON THE SERVER: data/text/document conversions that the existing
// lib/convert.js engine can do without a browser canvas — CSV/JSON/XML/YAML,
// TXT/MD/HTML, DOCX/PPTX/ODT/EPUB/RTF/DOC text extraction, XLSX tables and
// PDF text extraction / rotate / split / structural compress (pdfjs legacy
// build + pdf-lib both run in Node; verified by tests/server.test.mjs).
//
// WHAT DOES NOT: image re-encoding, HEIC decode, PDF page rendering, OCR and
// audio/video decoding need a browser (canvas/WebAudio) — those return
// 422 {error: "browser_only"} pointing at the free in-browser converter.
// Exact-layout Office conversion and MP4/MP3 encoding need a LibreOffice /
// FFmpeg worker, which does not exist yet — those return
// 422 {error: "needs_worker"} instead of faking a result.
//
// AUTH: anonymous use is free. An x-api-key header is optional; when present
// it must match the ch_live_… format or the request is rejected with 401.
// Keys are generated locally in the browser (lib/account.js) and are NOT
// registered or verified against any server-side account store — the format
// check is all that happens today, and the docs say so.

import { convertFile } from "./convert.js";
import { extOf } from "./catalogue.js";
import { isValidApiKey } from "./account.js";

export const MAX_UPLOAD_BYTES = 4_500_000; // Vercel serverless request-body limit

/** Server-supported conversions: input extension -> output formats. */
export const SUPPORTED_SERVER_CONVERSIONS = {
  txt: ["pdf", "docx", "html", "md", "summary-txt"],
  log: ["pdf", "docx", "html", "md", "summary-txt"],
  md: ["pdf", "html", "txt", "docx"],
  markdown: ["pdf", "html", "txt", "docx"],
  html: ["pdf", "docx", "txt", "md"],
  htm: ["pdf", "docx", "txt", "md"],
  csv: ["json", "xlsx", "pdf", "html", "docx", "txt"],
  tsv: ["json", "xlsx", "pdf", "html", "docx", "txt"],
  json: ["csv", "xlsx", "xml", "pdf", "html", "txt"],
  xml: ["json", "csv", "txt"],
  yaml: ["json", "txt"],
  yml: ["json", "txt"],
  docx: ["pdf", "txt", "html", "summary-txt"],
  doc: ["pdf", "docx", "txt", "html", "md", "summary-txt"],
  pptx: ["pdf", "txt", "html", "docx", "md", "summary-txt"],
  odt: ["pdf", "docx", "txt", "html", "md", "summary-txt"],
  epub: ["pdf", "txt", "docx", "html", "md", "summary-txt"],
  rtf: ["pdf", "docx", "txt", "html", "md", "summary-txt"],
  pdf: ["txt", "docx", "html", "md", "summary-txt", "rotate-pdf", "split-zip", "compress-pdf"],
  xlsx: ["pdf", "csv", "json", "html", "docx", "txt"],
  xls: ["pdf", "csv", "json", "html", "docx", "txt"],
  ods: ["pdf", "csv", "json", "html", "docx", "txt"],
  zip: ["txt"],
};

// Inputs that need a real worker (LibreOffice / FFmpeg / archive tools).
const WORKER_INPUTS = new Set([
  "ppt", "mobi", "rar", "mkv", "avi", "mp4", "mov", "webm", "m4v",
  "mp3", "wav", "m4a", "ogg", "aac", "flac",
]);
const WORKER_OUTPUTS = new Set(["mp3", "mp4", "m4a", "pptx", "mobi", "rar", "mkv"]);

// Inputs/outputs the free in-browser converter handles via canvas/WebAudio.
const BROWSER_INPUTS = new Set([
  "png", "jpg", "jpeg", "webp", "gif", "bmp", "svg", "heic", "heif",
  "avif", "tif", "tiff", "ico",
]);
const BROWSER_OUTPUTS = new Set([
  "jpg", "jpeg", "png", "webp", "gif", "bmp", "remove-bg", "ocr-txt", "ocr-docx",
]);

const TEXT_INPUTS = new Set([
  "txt", "log", "md", "markdown", "html", "htm", "csv", "tsv",
  "json", "xml", "yaml", "yml", "rtf",
]);

const TO_ALIASES = {
  jpeg: "jpg",
  word: "docx",
  excel: "xlsx",
  powerpoint: "pptx",
  text: "txt",
  markdown: "md",
  summary: "summary-txt",
  rotate: "rotate-pdf",
  split: "split-zip",
  compress: "compress-pdf",
};

const MIME_FALLBACK = {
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
};

export class ServerConvertError extends Error {
  constructor(status, error, message, extra = {}) {
    super(message);
    this.status = status;
    this.error = error;
    this.extra = extra;
  }
}

export function normaliseTarget(to) {
  if (typeof to !== "string") return "";
  const clean = to.trim().toLowerCase().replace(/^\./, "");
  return TO_ALIASES[clean] || clean;
}

function workerError(from, to) {
  return new ServerConvertError(
    422,
    "needs_worker",
    `${from.toUpperCase()} to ${to.toUpperCase()} needs a LibreOffice/FFmpeg conversion worker, ` +
      "which ConvertHive does not run yet, so the API cannot do it honestly. " +
      "Text-faithful document conversion is available via this API, and the free " +
      "in-browser converter at / covers images, audio extraction and PDF tools.",
    { browserUrl: "/" }
  );
}

function browserError(from, to) {
  return new ServerConvertError(
    422,
    "browser_only",
    `${from.toUpperCase()} to ${to.toUpperCase()} runs in the browser (canvas/image decoding), ` +
      "not on the server. Use the free converter at / — your file never leaves your device there.",
    { browserUrl: `/?from=${encodeURIComponent(from.toUpperCase())}&to=${encodeURIComponent(to.toUpperCase())}` }
  );
}

/**
 * Convert one file on the server.
 * @param {{fileName: string, data: Blob|ArrayBuffer|Uint8Array|string,
 *          to: string, exactLayout?: boolean}} input
 * @returns {Promise<{blob: Blob, name: string, contentType: string, from: string, to: string}>}
 * @throws {ServerConvertError} with .status/.error for every honest refusal
 */
export async function convertOnServer({ fileName, data, to, exactLayout = false } = {}) {
  const from = extOf(String(fileName || ""));
  const target = normaliseTarget(to);

  if (!from) {
    throw new ServerConvertError(400, "bad_request", "The uploaded file needs a filename with an extension (e.g. report.docx) so the format can be detected.");
  }
  if (!target) {
    throw new ServerConvertError(400, "bad_request", "Missing target format: send a 'to' field such as \"pdf\", \"json\" or \"txt\".");
  }
  if (exactLayout) throw workerError(from, target);
  if (WORKER_INPUTS.has(from) || WORKER_OUTPUTS.has(target)) throw workerError(from, target);
  if (BROWSER_INPUTS.has(from) || BROWSER_OUTPUTS.has(target)) throw browserError(from, target);

  const supported = SUPPORTED_SERVER_CONVERSIONS[from];
  if (!supported) {
    throw new ServerConvertError(
      422,
      "unsupported_conversion",
      `${from.toUpperCase()} files cannot be converted by the server API. Supported inputs: ${Object.keys(SUPPORTED_SERVER_CONVERSIONS).join(", ")}.`,
      { supportedConversions: SUPPORTED_SERVER_CONVERSIONS }
    );
  }
  if (!supported.includes(target)) {
    throw new ServerConvertError(
      422,
      "unsupported_conversion",
      `${from.toUpperCase()} to ${target.toUpperCase()} is not supported on the server. ` +
        `Supported outputs for ${from.toUpperCase()}: ${supported.join(", ")}.`,
      { supportedOutputs: supported }
    );
  }

  const blob = data instanceof Blob ? data : new Blob([data]);
  if (blob.size === 0) {
    throw new ServerConvertError(400, "bad_request", "The uploaded file is empty.");
  }
  if (blob.size > MAX_UPLOAD_BYTES) {
    throw new ServerConvertError(
      413,
      "file_too_large",
      `Server conversions are limited to ${(MAX_UPLOAD_BYTES / 1_000_000).toFixed(1)} MB per file. ` +
        "Larger files convert free in the browser at / with no upload at all.",
      { maxBytes: MAX_UPLOAD_BYTES, browserUrl: "/" }
    );
  }

  // convertFile() reads file.name / .text() / .arrayBuffer(); a plain Blob
  // with a name property satisfies it in Node and in the Next.js runtime.
  const file = new Blob([await blob.arrayBuffer()], { type: blob.type });
  Object.defineProperty(file, "name", { value: String(fileName) });

  let result;
  try {
    result = await convertFile(file, target);
  } catch (err) {
    // e.g. pdfjs failing on a malformed/encrypted PDF, mammoth on a corrupt
    // DOCX: report honestly and point at the browser alternative.
    throw new ServerConvertError(
      422,
      "conversion_failed",
      `Could not convert this ${from.toUpperCase()} file on the server: ${err?.message || "unknown error"} ` +
        "Try the free in-browser converter at /, which handles some files the server cannot.",
      { browserUrl: `/?from=${encodeURIComponent(from.toUpperCase())}&to=${encodeURIComponent(target.toUpperCase())}` }
    );
  }

  const outExt = extOf(result.name);
  return {
    blob: result.blob,
    name: result.name,
    contentType: result.blob.type || MIME_FALLBACK[outExt] || "application/octet-stream",
    from,
    to: target,
  };
}

/* ---------------- HTTP layer (web-standard Request/Response) ---------------- */

function jsonResponse(status, payload, extraHeaders = {}) {
  return new Response(JSON.stringify(payload, null, 2), {
    status,
    headers: { "content-type": "application/json;charset=utf-8", ...extraHeaders },
  });
}

function errorResponse(err) {
  if (err instanceof ServerConvertError) {
    return jsonResponse(err.status, {
      ok: false,
      error: err.error,
      message: err.message,
      ...err.extra,
    });
  }
  return jsonResponse(500, {
    ok: false,
    error: "server_error",
    message: "Something went wrong converting that file. Please try again, or use the free in-browser converter at /.",
  });
}

function checkApiKey(request) {
  const headerKey = request.headers.get("x-api-key");
  const auth = request.headers.get("authorization") || "";
  const bearerKey = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : null;
  const key = headerKey ?? bearerKey;
  if (key == null || key === "") return { authenticated: false };
  if (!isValidApiKey(key.trim())) {
    throw new ServerConvertError(
      401,
      "invalid_api_key",
      "The x-api-key header is not in the expected format (ch_live_ followed by 32 hex characters). " +
        "Generate a key on the ConvertHive home page, or omit the header — anonymous use is free."
    );
  }
  return { authenticated: true };
}

function downloadResponse(result, authenticated) {
  const asciiName = result.name.replace(/[^\x20-\x7e]/g, "_").replace(/"/g, "'");
  return new Response(result.blob, {
    status: 200,
    headers: {
      "content-type": result.contentType,
      "content-disposition":
        `attachment; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(result.name)}`,
      "x-content-type-options": "nosniff",
      "x-converthive-from": result.from,
      "x-converthive-to": result.to,
      "x-converthive-auth": authenticated
        ? "api-key-format-checked"
        : "anonymous-free",
    },
  });
}

export function getApiDocs() {
  return {
    ok: true,
    name: "ConvertHive Conversion API",
    version: 1,
    endpoint: "/api/convert",
    description:
      "Free server-side conversion for data, text and document formats. " +
      "Document output is text-faithful (headings, paragraphs, tables as text), not pixel-exact layout. " +
      "Images, HEIC, PDF page rendering and OCR run free in the browser at / instead.",
    auth: {
      required: false,
      header: "x-api-key: ch_live_…",
      note:
        "Anonymous use is free. If you send an x-api-key it must match the ch_live_ + 32 hex format " +
        "or the request returns 401. Keys are generated locally in your browser and are not registered " +
        "server-side yet, so the key currently identifies format only — it does not unlock extra limits.",
    },
    usage: {
      multipart: {
        method: "POST",
        contentType: "multipart/form-data",
        fields: {
          file: "the file to convert (filename extension decides the input format)",
          to: "target format, e.g. pdf, json, txt, docx, xlsx",
          exactLayout: "optional \"true\" — always returns 422 needs_worker today (no LibreOffice worker yet)",
        },
        curl:
          "curl -X POST https://converthive-web.vercel.app/api/convert " +
          "-H \"x-api-key: ch_live_YOUR_KEY\" -F file=@report.docx -F to=pdf -o report.pdf",
      },
      json: {
        method: "POST",
        contentType: "application/json",
        body: { text: "name,score\\nAda,10", from: "csv", to: "json" },
        note: "JSON bodies work for text inputs only: txt, md, html, csv, tsv, json, xml, yaml, rtf.",
        curl:
          "curl -X POST https://converthive-web.vercel.app/api/convert " +
          "-H \"content-type: application/json\" " +
          "-d '{\"text\":\"name,score\\nAda,10\",\"from\":\"csv\",\"to\":\"json\"}'",
      },
      success:
        "200 with the converted file as the response body (Content-Disposition: attachment). " +
        "X-ConvertHive-From / X-ConvertHive-To / X-ConvertHive-Auth headers describe the conversion.",
    },
    limits: {
      maxFileBytes: MAX_UPLOAD_BYTES,
      note: "Larger files convert free in the browser at / with no upload.",
    },
    supportedConversions: SUPPORTED_SERVER_CONVERSIONS,
    notOnServer: {
      needs_worker:
        "Exact-layout Office conversion, legacy PPT/MOBI/RAR/MKV/AVI and MP4/MP3 (any audio/video) " +
        "need a LibreOffice/FFmpeg worker that does not exist yet — the API returns 422 needs_worker.",
      browser_only:
        "Image conversion (PNG/JPG/WebP/HEIC/SVG…), PDF to JPG/PNG, background removal and OCR " +
        "run free in the browser at / — the API returns 422 browser_only with a deep link.",
    },
    errors: [
      { status: 400, error: "bad_request", when: "missing file/to, empty file, invalid JSON body, non-text JSON input" },
      { status: 401, error: "invalid_api_key", when: "x-api-key present but not ch_live_ + 32 hex" },
      { status: 413, error: "file_too_large", when: `file over ${MAX_UPLOAD_BYTES} bytes` },
      { status: 422, error: "unsupported_conversion", when: "input/output pair not in supportedConversions" },
      { status: 422, error: "needs_worker", when: "exact-layout Office, MP4/MP3 and other worker-only conversions" },
      { status: 422, error: "browser_only", when: "image/PDF-render/OCR conversions that run in the browser" },
      { status: 422, error: "conversion_failed", when: "the file could not be parsed/converted on the server" },
    ],
  };
}

export function handleDocsRequest() {
  return jsonResponse(200, getApiDocs());
}

/** POST /api/convert — multipart file upload or JSON text body. */
export async function handleConvertRequest(request) {
  try {
    const { authenticated } = checkApiKey(request);
    const contentType = (request.headers.get("content-type") || "").toLowerCase();

    let result;
    if (contentType.includes("application/json")) {
      let body;
      try {
        body = await request.json();
      } catch {
        throw new ServerConvertError(400, "bad_request", "The request body is not valid JSON.");
      }
      const from = String(body?.from || "").trim().toLowerCase().replace(/^\./, "");
      if (typeof body?.text !== "string" || !from || !body?.to) {
        throw new ServerConvertError(
          400,
          "bad_request",
          "JSON requests need {text, from, to} — for example {\"text\":\"a,b\\n1,2\",\"from\":\"csv\",\"to\":\"json\"}."
        );
      }
      if (!TEXT_INPUTS.has(from)) {
        throw new ServerConvertError(
          400,
          "bad_request",
          `JSON text bodies only support text inputs (${[...TEXT_INPUTS].join(", ")}). ` +
            `Upload ${from.toUpperCase()} files as multipart form-data instead.`
        );
      }
      const fileName =
        typeof body.filename === "string" && extOf(body.filename) === from
          ? body.filename
          : `input.${from}`;
      result = await convertOnServer({
        fileName,
        data: body.text,
        to: body.to,
        exactLayout: body.exactLayout === true,
      });
    } else if (contentType.includes("multipart/form-data")) {
      let form;
      try {
        form = await request.formData();
      } catch {
        throw new ServerConvertError(400, "bad_request", "Could not read the multipart form data.");
      }
      const file = form.get("file");
      const to = form.get("to");
      if (!file || typeof file === "string" || typeof file.arrayBuffer !== "function") {
        throw new ServerConvertError(
          400,
          "bad_request",
          "Missing file: send multipart form-data with a 'file' field and a 'to' field, e.g. -F file=@report.docx -F to=pdf."
        );
      }
      if (!to || typeof to !== "string") {
        throw new ServerConvertError(400, "bad_request", "Missing target format: send a 'to' field such as \"pdf\", \"json\" or \"txt\".");
      }
      const exactRaw = form.get("exactLayout");
      result = await convertOnServer({
        fileName: file.name || "upload",
        data: file,
        to,
        exactLayout: exactRaw === "true" || exactRaw === "1",
      });
    } else {
      throw new ServerConvertError(
        400,
        "bad_request",
        "Send multipart/form-data with file + to fields, or application/json with {text, from, to}. GET /api/convert returns full documentation."
      );
    }

    return downloadResponse(result, authenticated);
  } catch (err) {
    return errorResponse(err);
  }
}
