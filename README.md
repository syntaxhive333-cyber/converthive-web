# ConvertHive — Web

Universal document / image / PDF / data converter by **Syntax Hive**.
Web first, then Android, then iOS — all three clients will share one
conversion API.

Built with **Next.js (App Router) + React + JavaScript**.

## Run locally

```bash
cd converthive-web
npm install
npm run dev
```

Open http://localhost:3000

Production build:

```bash
npm run build
npm run start
```

Health check: `GET /api/health`

## What works today (in-browser, private)

These conversions run entirely on the user's device — files are never
uploaded:

- **Images:** PNG / JPG / WebP / GIF / BMP → PNG / JPG / WebP (quality +
  max-width resize/compress), image → PDF
- **Documents:** DOCX → PDF / TXT / HTML, TXT / MD / HTML → PDF,
  MD → HTML, HTML → TXT / MD
- **PDF tools:** PDF → TXT, PDF pages → JPG / PNG (ZIP for multi-page),
  merge multiple PDFs, split into one PDF per page (ZIP), rotate 90°
- **Excel & data:** XLSX/XLS → CSV / JSON / TXT, CSV → JSON / XLSX / HTML /
  PDF, JSON → CSV / XML / TXT, XML → JSON / TXT
- Batch queue, per-file output format + options, progress, individual
  download or **Download all as ZIP**, localStorage history

Libraries: `jspdf`, `mammoth`, `pdf-lib`, `pdfjs-dist`, `xlsx` (SheetJS),
`jszip` — all dynamically imported in client components so the first page
load stays light. Note: the PDF.js worker is loaded from the unpkg CDN
matching the installed `pdfjs-dist` version; self-host it before a strict
offline/CSP deployment.

## Server-engine phase (labelled honestly in the UI)

Conversions needing exact layout fidelity or heavy processing are shown in
the catalogue as **"Server engine — coming in the backend phase"** and are
never faked:

- DOC / PPTX / ODT / XLSX → PDF with perfect formatting
- PDF → DOCX, PDF compression
- HEIC / SVG / TIFF / AVIF image decoding, AI background removal
- Audio/video (MP4→MP3, MOV→MP4, MP4→GIF, WAV→MP3)
- OCR (scan/photo → editable Word/text), AI document summary

`POST /api/convert` currently returns **501** with a JSON explanation.
In the backend phase it will accept an upload + target format and dispatch
to a worker running LibreOffice (Office formats), FFmpeg (audio/video),
ImageMagick/libvips (images) and Tesseract (OCR), with virus scanning,
signed download URLs and auto-delete within 1 hour.

## Architecture

```
app/
  layout.js            Metadata / SEO, root layout
  page.js              Home route (renders the app)
  globals.css          Design system (light premium UI)
  api/health/route.js  GET  /api/health
  api/convert/route.js POST /api/convert (501 until server engine ships)
components/
  ConverterApp.jsx     Home / Convert / All Tools / History / Pricing views
lib/
  catalogue.js         Conversion catalogue, output-format map, helpers
  convert.js           Client-side conversion engine (dynamic imports)
```

## Deploy

- **Vercel:** import the repo, framework preset "Next.js", no env vars
  needed for the web MVP. `npm run build` is the build command.
- **VPS:** `npm install && npm run build && npm run start` behind
  Nginx/Caddy (proxy to port 3000), or run with PM2/systemd.
- The server-engine worker (LibreOffice/FFmpeg) should run as a separate
  service/container, not inside the Next.js process.

## Roadmap

1. **Web (this app)** — in-browser conversions + catalogue + pricing.
2. **Backend engine** — `/api/convert` worker for exact-layout Office,
   HEIC, OCR, audio/video; accounts, Pro billing, cloud history.
3. **Android** — Flutter app calling the same API (share-sheet intake,
   offline image conversion).
4. **iOS** — same Flutter codebase, App Store release.
5. **Business API** — API keys, usage metering, team workspaces.

## Contact

Syntax Hive — https://www.syntaxhive.site/ — syntaxhive333@gmail.com
