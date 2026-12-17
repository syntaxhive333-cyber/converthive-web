// ConvertHive SEO landing pages — single source of truth for the eight
// keyword landing routes rendered by app/[slug]/page.js, the sitemap and
// internal "related tools" links.
//
// Copy is deliberately honest about what the free in-browser converter does:
// document conversions are text-faithful (headings, paragraphs, tables as
// text), not pixel-exact layout reproduction, and HEIC decoding depends on
// the browser (Safari/iOS decode it natively).

export const SITE_URL = "https://converthive-web.vercel.app";

export const LANDING_PAGES = [
  {
    slug: "word-to-pdf",
    from: "DOCX",
    to: "PDF",
    title: "Word to PDF Converter — Free DOCX to PDF Online | ConvertHive",
    description:
      "Convert Word (DOCX) documents to PDF free online with ConvertHive. Runs privately in your browser — no upload, no sign-up, no watermark.",
    h1: "Word to PDF Converter",
    intro:
      "Turn a Word document into a clean, shareable PDF in seconds. ConvertHive extracts your headings, paragraphs and lists and lays them out as a tidy A4 PDF — free, with no watermark and no account. The conversion runs entirely in your browser, so your document never leaves your device. Note: this is a text-faithful conversion, so complex layouts, floating images and exact Word styling may look simpler in the PDF.",
    steps: [
      "Open the converter and drop in your .docx file (or tap Choose file).",
      "Pick PDF as the output format — it is pre-selected when you arrive from this page.",
      "Tap Convert, then download your PDF. Everything happens on your device.",
    ],
    faqs: [
      {
        q: "Is the Word to PDF converter really free?",
        a: "Yes. Every ConvertHive conversion is free for all users, with no watermark, no page limit and no sign-up.",
      },
      {
        q: "Is my document uploaded to a server?",
        a: "No. DOCX to PDF runs privately in your browser. Your file is never uploaded, stored or shared.",
      },
      {
        q: "Will the PDF look exactly like my Word document?",
        a: "ConvertHive preserves your text, headings and reading order in a clean A4 layout. Very complex formatting — floating images, text boxes, exact fonts — may be simplified. For pixel-exact output, export to PDF from Word itself.",
      },
    ],
    related: ["pdf-to-word", "excel-to-pdf", "powerpoint-to-pdf"],
  },
  {
    slug: "pdf-to-word",
    from: "PDF",
    to: "DOCX",
    title: "PDF to Word Converter — Free PDF to DOCX Online | ConvertHive",
    description:
      "Convert PDF to an editable Word (DOCX) document free online. ConvertHive extracts the text page by page, privately in your browser — no upload or sign-up.",
    h1: "PDF to Word Converter",
    intro:
      "Get the text out of a PDF and into an editable Word document. ConvertHive reads the selectable text on every page and builds a .docx you can open in Word, Google Docs or LibreOffice and edit straight away. It is free, unlimited and runs in your browser, so the PDF stays on your device. Scanned PDFs with no selectable text need OCR first — convert those pages to images and use the OCR tool instead.",
    steps: [
      "Open the converter and drop in your PDF file.",
      "Choose DOCX (Word) as the output format.",
      "Tap Convert and download the editable Word document.",
    ],
    faqs: [
      {
        q: "Can I edit the converted Word document?",
        a: "Yes. The output is a real .docx file with the PDF's text as editable paragraphs, ready for Word, Google Docs or LibreOffice.",
      },
      {
        q: "What if my PDF is a scanned image?",
        a: "Scans contain pictures of text rather than selectable text, so there is nothing to extract. Convert the PDF to JPG first, then run the free OCR tool on the image to get editable text.",
      },
      {
        q: "Does the layout match the original PDF exactly?",
        a: "Text and reading order are preserved, but exact positioning, columns and fonts are simplified into normal Word paragraphs. That makes the result easy to edit, which is usually the point.",
      },
    ],
    related: ["word-to-pdf", "pdf-to-image", "image-to-pdf"],
  },
  {
    slug: "heic-to-jpg",
    from: "HEIC",
    to: "JPG",
    title: "HEIC to JPG Converter — Free iPhone Photo Converter | ConvertHive",
    description:
      "Convert iPhone HEIC photos to JPG free online with ConvertHive. Works in Safari on iPhone and Mac, privately in your browser — no upload, no sign-up.",
    h1: "HEIC to JPG Converter",
    intro:
      "iPhones save photos as HEIC, which many Windows PCs, websites and older apps still cannot open. ConvertHive turns HEIC photos into universally compatible JPGs for free, right in your browser — your photos are never uploaded. HEIC decoding uses your browser's built-in support, which Safari on iPhone, iPad and Mac provides natively; if your browser cannot decode HEIC, share the photo as JPG from the Photos app first, or open this page in Safari.",
    steps: [
      "Open the converter in Safari (iPhone, iPad or Mac) and add your .heic photo.",
      "Choose JPG as the output format and set the quality if you like.",
      "Tap Convert and download the JPG — ready to share anywhere.",
    ],
    faqs: [
      {
        q: "Why won't my HEIC photo open on Windows or a website?",
        a: "HEIC is Apple's high-efficiency photo format. It saves space on your iPhone, but lots of software still only accepts JPG or PNG — converting solves the compatibility problem.",
      },
      {
        q: "Which browsers can convert HEIC?",
        a: "Safari on iPhone, iPad and Mac decodes HEIC natively, so ConvertHive works there. Some other browsers cannot decode HEIC yet; in that case, use Share → Options → Most Compatible in the Photos app to get a JPG, or open ConvertHive in Safari.",
      },
      {
        q: "Are my photos uploaded anywhere?",
        a: "No. The conversion happens on your device in the browser. Your photos never leave it.",
      },
    ],
    related: ["png-to-webp", "image-to-pdf", "pdf-to-image"],
  },
  {
    slug: "image-to-pdf",
    from: "Image",
    to: "PDF",
    title: "Image to PDF Converter — Free JPG/PNG to PDF Online | ConvertHive",
    description:
      "Convert JPG, PNG, WebP and other images to PDF free online. ConvertHive fits your image onto a clean A4 page, privately in your browser — no upload needed.",
    h1: "Image to PDF Converter",
    intro:
      "Turn a photo, screenshot or scan into a proper PDF document. ConvertHive places your JPG, PNG, WebP, GIF, BMP or SVG image centred on an A4 page (landscape for wide images) and gives you a PDF that is easy to email, print or attach to a form. It is free, unlimited and private — the image is converted in your browser and never uploaded.",
    steps: [
      "Open the converter and drop in your image file.",
      "Choose PDF as the output format.",
      "Tap Convert and download your PDF document.",
    ],
    faqs: [
      {
        q: "Which image formats can I convert to PDF?",
        a: "JPG, PNG, WebP, GIF, BMP and SVG all work, plus HEIC in Safari on Apple devices. The image is fitted to an A4 page without cropping.",
      },
      {
        q: "Can I combine several images into one PDF?",
        a: "Convert each image to PDF, then use the free Merge PDF tool to combine them into a single document in the order you want.",
      },
      {
        q: "Is there a file-size or quality limit?",
        a: "No account and no watermark. You can adjust quality and maximum width before converting if you need a smaller PDF for email.",
      },
    ],
    related: ["heic-to-jpg", "pdf-to-image", "word-to-pdf"],
  },
  {
    slug: "excel-to-pdf",
    from: "XLSX",
    to: "PDF",
    title: "Excel to PDF Converter — Free XLSX to PDF Online | ConvertHive",
    description:
      "Convert Excel (XLSX) spreadsheets to PDF free online. ConvertHive renders your sheet as a clean table PDF, privately in your browser — no upload or sign-up.",
    h1: "Excel to PDF Converter",
    intro:
      "Share a spreadsheet as a PDF that anyone can open, even without Excel. ConvertHive reads the first sheet of your .xlsx (or .xls/.ods) workbook and renders it as a clean table PDF — portrait for narrow sheets, landscape automatically when there are many columns. It is free and runs in your browser, so your numbers never leave your device. Cell values are preserved; charts, conditional formatting and exact Excel styling are simplified into a readable table.",
    steps: [
      "Open the converter and drop in your .xlsx file.",
      "Choose PDF as the output format.",
      "Tap Convert and download the table PDF, ready to share or print.",
    ],
    faqs: [
      {
        q: "Which sheet gets converted?",
        a: "The first sheet of the workbook. If you need another sheet, move it to the front in Excel and convert again, or export that sheet to CSV and convert the CSV to PDF.",
      },
      {
        q: "Are formulas calculated in the PDF?",
        a: "The PDF shows the stored cell values from the file, the same values Excel last calculated and saved. ConvertHive does not recalculate formulas.",
      },
      {
        q: "Can I convert Excel to CSV or JSON instead?",
        a: "Yes — XLSX to CSV, JSON, HTML, TXT and DOCX are all free in the same converter.",
      },
    ],
    related: ["word-to-pdf", "powerpoint-to-pdf", "pdf-to-word"],
  },
  {
    slug: "powerpoint-to-pdf",
    from: "PPTX",
    to: "PDF",
    title: "PowerPoint to PDF Converter — Free PPTX to PDF Online | ConvertHive",
    description:
      "Convert PowerPoint (PPTX) presentations to PDF free online. ConvertHive extracts every slide's text into a clean PDF, privately in your browser.",
    h1: "PowerPoint to PDF Converter",
    intro:
      "Turn a PowerPoint deck into a PDF handout that opens on any device. ConvertHive reads the text from every slide of your .pptx file, in order, and lays it out as a clean, readable PDF — ideal for sharing notes, agendas and slide content by email. It is free and private: the file is processed in your browser and never uploaded. This is a text-faithful conversion, so slide backgrounds, images and exact design are not reproduced; for a pixel-exact deck PDF, export from PowerPoint itself.",
    steps: [
      "Open the converter and drop in your .pptx presentation.",
      "Choose PDF as the output format.",
      "Tap Convert and download the PDF with every slide's text in order.",
    ],
    faqs: [
      {
        q: "Will my slide design and images appear in the PDF?",
        a: "ConvertHive extracts the text of each slide into a clean document layout. Backgrounds, images and exact slide design are not reproduced — use PowerPoint's own Export to PDF if you need the visuals exactly.",
      },
      {
        q: "What about older .ppt files?",
        a: "Legacy .ppt is not supported in the browser. Open it in PowerPoint, save as .pptx, and convert that file instead.",
      },
      {
        q: "Can I get the slide text as a Word document or TXT?",
        a: "Yes — PPTX to TXT, DOCX and HTML are also free in the converter, handy for speaker notes and summaries.",
      },
    ],
    related: ["word-to-pdf", "excel-to-pdf", "pdf-to-word"],
  },
  {
    slug: "pdf-to-image",
    from: "PDF",
    to: "JPG",
    title: "PDF to Image Converter — Free PDF to JPG/PNG Online | ConvertHive",
    description:
      "Convert PDF pages to JPG or PNG images free online. ConvertHive renders every page at high resolution, privately in your browser — no upload or sign-up.",
    h1: "PDF to Image Converter",
    intro:
      "Turn PDF pages into images you can drop into slides, chats and documents. ConvertHive renders every page at twice its normal resolution and saves it as a JPG or PNG — a single page downloads as one image, multi-page PDFs come as a ZIP with one image per page. It is free, unlimited and private, because rendering happens in your browser and the PDF is never uploaded.",
    steps: [
      "Open the converter and drop in your PDF.",
      "Choose JPG (smaller files) or PNG (lossless) as the output format.",
      "Tap Convert and download the image, or the ZIP of page images.",
    ],
    faqs: [
      {
        q: "JPG or PNG — which should I choose?",
        a: "JPG gives much smaller files and suits photos and sharing. PNG is lossless and keeps text and line art crisp, at a larger file size.",
      },
      {
        q: "What happens with a multi-page PDF?",
        a: "Every page is rendered and bundled into a ZIP file, named page-1, page-2 and so on, so nothing is lost.",
      },
      {
        q: "Can I extract the text instead of images?",
        a: "Yes — PDF to TXT and PDF to Word (DOCX) are free in the same converter if the PDF has selectable text.",
      },
    ],
    related: ["image-to-pdf", "pdf-to-word", "png-to-webp"],
  },
  {
    slug: "png-to-webp",
    from: "PNG",
    to: "WebP",
    title: "PNG to WebP Converter — Free Online Image Converter | ConvertHive",
    description:
      "Convert PNG images to WebP free online for much smaller web images. ConvertHive converts privately in your browser with quality and resize controls.",
    h1: "PNG to WebP Converter",
    intro:
      "WebP images are typically 25–35% smaller than PNG at similar quality, which means faster-loading web pages and happier visitors. ConvertHive converts PNG to WebP free in your browser, with quality and maximum-width controls so you can hit the exact size you need. Nothing is uploaded and there is no sign-up or watermark — convert as many images as you like.",
    steps: [
      "Open the converter and drop in your PNG image.",
      "Choose WebP as the output format and adjust quality or width if needed.",
      "Tap Convert and download the smaller WebP file.",
    ],
    faqs: [
      {
        q: "Why convert PNG to WebP?",
        a: "WebP compresses much better than PNG, so pages load faster and use less bandwidth. All modern browsers support WebP, making it the default choice for website images.",
      },
      {
        q: "Does WebP keep transparency?",
        a: "Yes. Unlike JPG, WebP supports an alpha channel, so transparent PNG logos and graphics stay transparent after conversion.",
      },
      {
        q: "Can I convert WebP back to PNG or JPG?",
        a: "Yes — WebP to JPG and PNG are free in the same converter, along with resize and quality controls.",
      },
    ],
    related: ["heic-to-jpg", "image-to-pdf", "pdf-to-image"],
  },
];

export function getLandingPage(slug) {
  return LANDING_PAGES.find((page) => page.slug === slug) || null;
}

export function landingUrl(slug) {
  return `${SITE_URL}/${slug}`;
}

/** Deep link into the converter with the conversion pre-selected. */
export function converterDeepLink(page) {
  return `/?from=${encodeURIComponent(page.from)}&to=${encodeURIComponent(page.to)}`;
}
