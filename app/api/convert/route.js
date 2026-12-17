import { handleConvertRequest, handleDocsRequest } from "../../../lib/server-convert.js";

// ConvertHive conversion API.
//   GET  /api/convert  -> JSON documentation (supported conversions, usage)
//   POST /api/convert  -> multipart file + to, or JSON {text, from, to};
//                         returns the converted file as a download.
// Anonymous use is free; an optional x-api-key header is format-checked
// (ch_live_…) when present. All logic lives in lib/server-convert.js so it
// can be tested in plain Node — see tests/server.test.mjs.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return handleDocsRequest();
}

export async function POST(request) {
  return handleConvertRequest(request);
}
