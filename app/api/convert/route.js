import { NextResponse } from "next/server";

/**
 * All ConvertHive conversions are free and run client-side in the browser
 * (web + iOS PWA), so this endpoint is not needed for conversion. It exists
 * only to answer API callers honestly instead of pretending to convert.
 */
export async function POST() {
  return NextResponse.json(
    {
      ok: false,
      error: "client_side_only",
      message:
        "ConvertHive conversions are free and run privately in your browser at / and /app — no upload or account needed.",
    },
    { status: 400 }
  );
}

export async function GET() {
  return NextResponse.json(
    { ok: true, message: "ConvertHive: every conversion is free and runs in your browser." },
    { status: 200 }
  );
}
