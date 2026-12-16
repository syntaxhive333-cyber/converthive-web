import { NextResponse } from "next/server";

/**
 * Server-side conversion endpoint (backend phase).
 *
 * Conversions that need exact layout fidelity — DOC/PPTX/XLSX -> PDF with
 * perfect formatting, PDF -> DOCX, HEIC decoding, OCR, audio/video — will
 * run on a dedicated worker (LibreOffice + FFmpeg + ImageMagick/libvips +
 * Tesseract) behind this route. The web, Android and iOS clients will all
 * call this same API.
 *
 * Until that worker is deployed this route honestly returns 501 instead of
 * pretending to convert. All conversions labelled "Working" in the UI run
 * entirely in the browser and never touch this endpoint.
 */
export async function POST(request) {
  let target = null;
  try {
    const body = await request.json();
    target = body?.to ?? null;
  } catch {
    // Non-JSON bodies are fine; we still return the same explanation.
  }

  return NextResponse.json(
    {
      ok: false,
      error: "server_engine_not_deployed",
      message:
        "This conversion needs the ConvertHive server engine (LibreOffice/FFmpeg worker), which arrives in the backend phase. Conversions marked 'Working' in the app run privately in your browser today.",
      requestedTarget: target,
      phase: "backend",
    },
    { status: 501 }
  );
}

export async function GET() {
  return NextResponse.json(
    {
      ok: false,
      error: "method_not_allowed",
      message: "POST a conversion request. See README.md for the API roadmap.",
    },
    { status: 405 }
  );
}
