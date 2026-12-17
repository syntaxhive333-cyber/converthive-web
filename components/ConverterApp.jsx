"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  CATALOGUE,
  CATEGORIES,
  OUTPUTS,
  OUTPUT_LABELS,
  SERVER_ONLY_EXTS,
  extOf,
  formatSize,
} from "../lib/catalogue";
import { convertFile, mergePdfs, zipResults } from "../lib/convert";
import { PdfEditor, ImageEditor, Utilities, AccountPanel, InstallPrompt } from "./Features";
import { parseShareParams } from "../lib/account";
import { FEATURE_TOOLS } from "../lib/catalogue";

const ACCEPT =
  ".png,.jpg,.jpeg,.webp,.gif,.bmp,.svg,.heic,.heif,.avif,.tif,.tiff,.ico,.txt,.log,.md,.html,.htm,.csv,.tsv,.json,.xml,.yaml,.yml,.docx,.doc,.pptx,.odt,.epub,.rtf,.pdf,.xlsx,.xls,.ods,.mp3,.wav,.m4a,.ogg,.aac,.flac,.mp4,.mov,.webm,.m4v,.zip";

// Same 8 popular conversions as the iOS + Android apps (approved design).
const POPULAR = [
  ["DOCX", "PDF", "Word to PDF", "Perfect layout, every time"],
  ["PDF", "DOCX", "PDF to Word", "Edit any PDF like a doc"],
  ["HEIC", "JPG", "HEIC to JPG", "iPhone photos, anywhere"],
  ["JPG", "PDF", "Image to PDF", "Photos into one document"],
  ["XLSX", "PDF", "Excel to PDF", "Sheets that print cleanly"],
  ["PPTX", "PDF", "PowerPoint to PDF", "Slides anyone can open"],
  ["PDF", "JPG", "PDF to Image", "Each page as a picture"],
  ["PNG", "WEBP", "PNG to WebP", "Smaller images for web"],
];

// Colour-coded format badges — exact map from the approved design (IosApp).
const FMT = {
  pdf: "#E5484D", docx: "#2B579A", doc: "#2B579A", xlsx: "#217346", xls: "#217346",
  csv: "#0E9F6E", pptx: "#D24726", ppt: "#D24726", jpg: "#E8871E", jpeg: "#E8871E",
  png: "#7C4DFF", webp: "#00A4A6", gif: "#C2185B", svg: "#FFB020", heic: "#3C4154",
  txt: "#5B6172", md: "#3C4154", html: "#E34C26", json: "#B58900", xml: "#0060AC",
  zip: "#8A6D00", odt: "#3465A4", bmp: "#5B6172", image: "#E8871E", scan: "#5B3DF0",
};
const fmtColor = (f) => FMT[String(f).toLowerCase()] || "#5B6172";

function FmtBadge({ children }) {
  return (
    <span className="fmt-badge" style={{ background: fmtColor(children) }}>
      {String(children).toUpperCase()}
    </span>
  );
}

let uid = 1;

export default function ConverterApp() {
  const [view, setView] = useState("home");
  const [queue, setQueue] = useState([]);
  const [dragging, setDragging] = useState(false);
  const [history, setHistory] = useState([]);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("All");
  const [notice, setNotice] = useState("");
  const fileInput = useRef(null);
  const preferredRef = useRef(null); // output preselected by a tool/popular card
  const openPickerFor = (output) => { preferredRef.current = output || null; fileInput.current?.click(); };

  useEffect(() => {
    try {
      const raw = JSON.parse(localStorage.getItem("converthive-history") || "[]");
      setHistory(raw.flatMap((h) => h.items
        ? h.items.map((it) => ({ name: it.name, from: "FILE", to: "CONVERTED", size: it.size, at: h.at }))
        : [h]));
    } catch { /* ignore */ }
    const shared = parseShareParams(window.location.search);
    if (shared.to) { preferredRef.current = shared.to.toLowerCase(); setNotice(`Ready: choose a ${shared.from || ""} file to convert to ${shared.to}.`); }
  }, []);

  const saveHistory = (entry) => {
    setHistory((prev) => {
      const next = [entry, ...prev].slice(0, 50);
      try { localStorage.setItem("converthive-history", JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  };

  const addFiles = (fileList) => {
    const files = [...fileList];
    if (!files.length) return;
    const entries = files.map((file) => {
      const ext = extOf(file.name);
      const outputs = OUTPUTS[ext] || [];
      const serverOnly = !outputs.length && SERVER_ONLY_EXTS.includes(ext);
      return {
        id: uid++,
        file,
        ext,
        outputs,
        output: (preferredRef.current && outputs.includes(preferredRef.current))
          ? preferredRef.current : outputs[0] || "",
        quality: 0.9,
        maxWidth: 0,
        status: outputs.length ? "ready" : "unsupported",
        progress: 0,
        result: null,
        error: outputs.length ? "" : "This format is not supported in the browser yet. Every supported conversion is free.",
        preview: file.type.startsWith("image/") ? URL.createObjectURL(file) : null,
      };
    });
    setQueue((prev) => [...prev, ...entries]);
    setView("convert");
    setNotice("");
  };

  const update = (id, patch) =>
    setQueue((prev) => prev.map((e) => (e.id === id ? { ...e, ...patch } : e)));

  const removeEntry = (id) =>
    setQueue((prev) => prev.filter((e) => e.id !== id));

  const runConvert = async (entry) => {
    update(entry.id, { status: "converting", progress: 12, error: "", result: null });
    const timer = setInterval(() => {
      setQueue((prev) =>
        prev.map((e) =>
          e.id === entry.id && e.status === "converting"
            ? { ...e, progress: Math.min(92, e.progress + 9) }
            : e
        )
      );
    }, 180);
    try {
      const result = await convertFile(entry.file, entry.output, {
        quality: entry.quality,
        maxWidth: entry.maxWidth,
      });
      clearInterval(timer);
      const done = {
        ...result,
        url: URL.createObjectURL(result.blob),
        size: result.blob.size,
      };
      update(entry.id, { status: "done", progress: 100, result: done });
      saveHistory({
        name: entry.file.name,
        from: entry.ext.toUpperCase(),
        to: (OUTPUT_LABELS[entry.output] || entry.output).toUpperCase(),
        size: done.size,
        at: new Date().toISOString(),
      });
      return done;
    } catch (err) {
      clearInterval(timer);
      update(entry.id, {
        status: "error",
        progress: 0,
        error: err?.message || "Conversion failed. Please try another file.",
      });
      return null;
    }
  };

  const convertAll = async () => {
    for (const entry of queue) {
      if (entry.status === "ready" || entry.status === "error") {
        // Sequential keeps memory sane for large files.
        await runConvert(entry);
      }
    }
  };

  const downloadAll = async () => {
    const results = queue.filter((e) => e.result).map((e) => e.result);
    if (!results.length) return;
    const blob = await zipResults(results);
    triggerDownload(URL.createObjectURL(blob), "converthive-files.zip");
  };

  const mergeAllPdfs = async () => {
    const pdfs = queue.filter((e) => e.ext === "pdf").map((e) => e.file);
    if (pdfs.length < 2) return;
    setNotice("Merging PDFs…");
    try {
      const result = await mergePdfs(pdfs);
      triggerDownload(URL.createObjectURL(result.blob), result.name);
      setNotice(`Merged ${pdfs.length} PDFs into ${result.name} (${formatSize(result.blob.size)}).`);
      saveHistory({ name: `${pdfs.length} PDFs`, from: "PDF", to: "MERGE", size: result.blob.size, at: new Date().toISOString() });
    } catch (err) {
      setNotice(err?.message || "Merge failed.");
    }
  };

  const filteredTools = useMemo(
    () =>
      CATALOGUE.filter((t) => {
        const inCategory = category === "All" || t.category === category;
        const q = search.trim().toLowerCase();
        const inSearch =
          !q ||
          `${t.from} to ${t.to} ${t.note} ${t.category}`.toLowerCase().includes(q);
        return inCategory && inSearch;
      }),
    [search, category]
  );

  const pdfCount = queue.filter((e) => e.ext === "pdf").length;
  const doneCount = queue.filter((e) => e.result).length;
  const workingCount = CATALOGUE.filter((t) => t.status === "working").length;

  const openPicker = () => fileInput.current?.click();

  return (
    <div className="shell">
      <input
        ref={fileInput}
        type="file"
        multiple
        accept={ACCEPT}
        hidden
        aria-label="Choose files to convert"
        onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }}
      />

      <header className="topbar">
        <button className="brand" onClick={() => setView("home")} aria-label="ConvertHive home">
          <span className="logo" aria-hidden="true">CH</span>
          <span className="brand-text">
            <strong>ConvertHive</strong>
            <small>by Syntax Hive</small>
          </span>
        </button>
        <nav className="nav" aria-label="Main">
          {[
            ["home", "Home"],
            ["convert", "Convert"],
            ["tools", "All Tools"],
            ["editors", "Editors"],
            ["utilities", "Utilities"],
            ["account", "Account & API"],
            ["history", "History"],
            ["pricing", "Free"],
          ].map(([key, label]) => (
            <button
              key={key}
              className={view === key ? "nav-link active" : "nav-link"}
              onClick={() => setView(key)}
              aria-current={view === key ? "page" : undefined}
            >
              {label}
              {key === "convert" && queue.length > 0 && (
                <span className="badge">{queue.length}</span>
              )}
            </button>
          ))}
        </nav>
        <button className="btn btn-primary btn-small" onClick={openPicker}>
          Convert a file
        </button>
      </header>

      <main>
        {view === "home" && (
          <>
            <section className="hero">
              <p className="eyebrow">Document · Image · PDF · Data converter</p>
              <h1>Convert any file to the format you need.</h1>
              <p className="hero-sub">
                Upload a Word document, PDF, image or spreadsheet and convert it in
                seconds — privately, right in your browser. No sign-up, no uploads
                to a server for supported tools.
              </p>

              <div
                className={dragging ? "dropzone dragging" : "dropzone"}
                role="button"
                tabIndex={0}
                aria-label="Drop files here or press Enter to choose files"
                onClick={openPicker}
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") openPicker(); }}
                onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => { e.preventDefault(); setDragging(false); addFiles(e.dataTransfer.files); }}
              >
                <span className="drop-icon" aria-hidden="true">⇪</span>
                <strong>Drag &amp; drop your files here</strong>
                <span>or click to browse — multiple files supported</span>
                <span className="drop-formats">
                  DOCX · PDF · PPTX · HEIC · PNG · JPG · XLSX · CSV · JSON · EPUB · MP4 · MP3 + more — all free
                </span>
              </div>

              <div className="trust-row" aria-label="Trust highlights">
                <span>🔒 Files stay on your device</span>
                <span>⚡ {workingCount} free conversions working now</span>
                <span>✓ No account needed</span>
                <span>⬇ Batch download as ZIP</span>
              </div>
            </section>

            <section className="section">
              <div className="section-head">
                <h2>Popular conversions</h2>
                <button className="link-btn" onClick={() => setView("tools")}>
                  See all tools →
                </button>
              </div>
              <div className="tool-grid pop-grid">
                {POPULAR.map(([from, to, title, sub], i) => (
                  <button
                    key={title}
                    className="tool-card pop-card"
                    style={{ animationDelay: `${i * 40}ms` }}
                    onClick={() => openPickerFor(to.toLowerCase())}
                    aria-label={`${title} — free`}
                  >
                    <span className="pop-top">
                      <span className="tool-route">
                        <FmtBadge>{from}</FmtBadge>
                        <span className="arrow" aria-hidden="true">→</span>
                        <FmtBadge>{to}</FmtBadge>
                      </span>
                      <span className="pill pill-working">Free</span>
                    </span>
                    <span className="pop-title">{title}</span>
                    <span className="pop-sub">{sub}</span>
                    <span className="pop-cta" aria-hidden="true">Convert <span className="pop-cta-arrow">→</span></span>
                  </button>
                ))}
              </div>
            </section>

            <InstallPrompt />
            <section className="section">
              <div className="section-head"><h2>Editors &amp; utilities</h2></div>
              <div className="tool-grid pop-grid">
                {FEATURE_TOOLS.map((f) => (
                  <button key={f.id} className="tool-card pop-card" onClick={() => setView(f.id === "utilities" ? "utilities" : f.id === "account" ? "account" : "editors")}>
                    <span className="pop-title">{f.name}</span>
                    <span className="pop-sub">{f.note}</span>
                    <span className="pill pill-working">Free</span>
                  </button>
                ))}
              </div>
            </section>
            <section className="section">
              <h2>How it works</h2>
              <ol className="steps">
                <li><strong>1. Upload</strong><span>Drop one file or a whole batch.</span></li>
                <li><strong>2. Pick format</strong><span>We detect the type and show valid outputs.</span></li>
                <li><strong>3. Convert</strong><span>Adjust quality or size where it matters.</span></li>
                <li><strong>4. Download</strong><span>One file, or everything as a ZIP.</span></li>
              </ol>
            </section>

            <PrivacySection />
          </>
        )}

        {view === "convert" && (
          <section className="section page">
            <div className="section-head">
              <div>
                <h2>Convert workspace</h2>
                <p className="muted">
                  {queue.length
                    ? `${queue.length} file${queue.length > 1 ? "s" : ""} in queue · ${doneCount} converted`
                    : "Add files to start converting."}
                </p>
              </div>
              <div className="actions">
                <button className="btn btn-ghost" onClick={openPicker}>+ Add files</button>
                {pdfCount >= 2 && (
                  <button className="btn btn-ghost" onClick={mergeAllPdfs}>
                    Merge {pdfCount} PDFs
                  </button>
                )}
                {doneCount > 1 && (
                  <button className="btn btn-ghost" onClick={downloadAll}>
                    Download all (ZIP)
                  </button>
                )}
                <button
                  className="btn btn-primary"
                  onClick={convertAll}
                  disabled={!queue.some((e) => e.status === "ready" || e.status === "error")}
                >
                  Convert all
                </button>
              </div>
            </div>

            {notice && <p className="notice" role="status">{notice}</p>}

            {!queue.length && (
              <div
                className={dragging ? "dropzone dragging" : "dropzone"}
                role="button"
                tabIndex={0}
                aria-label="Drop files here or press Enter to choose files"
                onClick={openPicker}
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") openPicker(); }}
                onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => { e.preventDefault(); setDragging(false); addFiles(e.dataTransfer.files); }}
              >
                <span className="drop-icon" aria-hidden="true">⇪</span>
                <strong>Your queue is empty</strong>
                <span>Drop files here or click to browse</span>
              </div>
            )}

            <ul className="queue">
              {queue.map((entry) => (
                <li key={entry.id} className="queue-item">
                  <div className="file-cell">
                    {entry.preview ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={entry.preview} alt="" className="thumb" />
                    ) : (
                      <span className="file-badge">{(entry.ext || "?").toUpperCase()}</span>
                    )}
                    <div className="file-meta">
                      <strong title={entry.file.name}>{entry.file.name}</strong>
                      <span>{formatSize(entry.file.size)}</span>
                    </div>
                  </div>

                  {entry.outputs.length > 0 ? (
                    <div className="options">
                      <label>
                        Convert to
                        <select
                          value={entry.output}
                          aria-label={`Output format for ${entry.file.name}`}
                          onChange={(e) => update(entry.id, { output: e.target.value, status: "ready", result: null })}
                        >
                          {entry.outputs.map((o) => (
                            <option key={o} value={o}>
                              {OUTPUT_LABELS[o] || o.toUpperCase()}
                            </option>
                          ))}
                        </select>
                      </label>

                      {["png", "jpg", "jpeg", "webp", "gif", "bmp"].includes(entry.ext) && (
                        <>
                          <label>
                            Quality {Math.round(entry.quality * 100)}%
                            <input
                              type="range" min="0.3" max="1" step="0.05"
                              value={entry.quality}
                              aria-label="Image quality"
                              onChange={(e) => update(entry.id, { quality: Number(e.target.value) })}
                            />
                          </label>
                          <label>
                            Max width
                            <select
                              value={entry.maxWidth}
                              aria-label="Maximum image width"
                              onChange={(e) => update(entry.id, { maxWidth: Number(e.target.value) })}
                            >
                              <option value={0}>Original</option>
                              <option value={1920}>1920 px</option>
                              <option value={1280}>1280 px</option>
                              <option value={800}>800 px</option>
                              <option value={400}>400 px</option>
                            </select>
                          </label>
                        </>
                      )}
                    </div>
                  ) : (
                    <p className="server-note">
                      <span className="pill pill-server">Unsupported</span>
                      This format cannot be converted in a browser yet — everything else is free.
                    </p>
                  )}

                  <div className="queue-actions">
                    {entry.status === "converting" && (
                      <div className="progress" aria-label={`Converting, ${entry.progress}%`}>
                        <div className="progress-bar" style={{ width: `${entry.progress}%` }} />
                        <span>{entry.progress}%</span>
                      </div>
                    )}
                    {entry.status === "done" && entry.result && (
                      <>
                        <span className="done-note">
                          ✓ {entry.result.name} · {formatSize(entry.result.size)}
                        </span>
                        <a className="btn btn-primary btn-small" href={entry.result.url} download={entry.result.name}>
                          Download
                        </a>
                      </>
                    )}
                    {(entry.status === "ready" || entry.status === "error") && (
                      <button className="btn btn-primary btn-small" onClick={() => runConvert(entry)}>
                        Convert
                      </button>
                    )}
                    <button
                      className="icon-btn"
                      aria-label={`Remove ${entry.file.name}`}
                      onClick={() => removeEntry(entry.id)}
                    >
                      ✕
                    </button>
                  </div>

                  {entry.error && (
                    <p className="error" role="alert">{entry.error}</p>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}

        {view === "tools" && (
          <section className="section page">
            <h2>All conversion tools</h2>
            <p className="muted">
              <strong>Every tool is free for everyone</strong> and converts privately in your
              browser. A few depend on your browser (HEIC in Safari, OCR in Chrome) — the app
              tells you clearly if yours cannot do it.
            </p>
            <div className="tools-controls">
              <input
                type="search"
                placeholder="Search tools — try “HEIC”, “merge”, “CSV”…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label="Search conversion tools"
              />
              <div className="chips" role="group" aria-label="Filter by category">
                {CATEGORIES.map((c) => (
                  <button
                    key={c}
                    className={category === c ? "chip active" : "chip"}
                    onClick={() => setCategory(c)}
                    aria-pressed={category === c}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>
            {(category === "Editors" || category === "Utilities") && (
              <div className="tool-grid" style={{ marginBottom: 16 }}>
                {FEATURE_TOOLS.filter((f) => f.category === category).map((f) => (
                  <button key={f.id} className="tool-card pop-card" onClick={() => setView(f.id === "utilities" ? "utilities" : f.id === "account" ? "account" : "editors")}>
                    <span className="pop-title">{f.name}</span>
                    <span className="pop-sub">{f.note}</span>
                    <span className="pill pill-working">Free</span>
                  </button>
                ))}
              </div>
            )}
            <div className="tool-grid">
              {filteredTools.map((t) => (
                <button
                  key={`${t.from}-${t.to}`}
                  className="tool-card"
                  onClick={() => openPickerFor(
                    { Merge: null, Split: "split-zip", Rotate: "rotate-pdf", Compress: "compress-pdf",
                      "Remove BG": "remove-bg", "Text (OCR)": "ocr-txt", "Word (OCR)": "ocr-docx",
                      Summary: "summary-txt", "Summary (AI)": "summary-txt" }[t.to] ?? t.to.toLowerCase()
                  )}
                >
                  <span className="tool-route">
                    <FmtBadge>{t.from}</FmtBadge>
                    <span className="arrow" aria-hidden="true">→</span>
                    <FmtBadge>{t.to}</FmtBadge>
                  </span>
                  <span className="tool-note">{t.note}</span>
                  <span className="pill pill-working">
                    {t.status === "browser" ? "Free · browser-dependent" : "Free · working"}
                  </span>
                </button>
              ))}
              {!filteredTools.length && category !== "Editors" && category !== "Utilities" && <p className="muted">No tools match that search.</p>}
            </div>
            {notice && <p className="notice" role="status">{notice}</p>}
          </section>
        )}

        {view === "history" && (
          <section className="section page">
            <div className="section-head">
              <h2>Conversion history</h2>
              {history.length > 0 && (
                <button
                  className="btn btn-ghost btn-small"
                  onClick={() => { setHistory([]); localStorage.removeItem("converthive-history"); }}
                >
                  Clear history
                </button>
              )}
            </div>
            <p className="muted">Stored only in this browser (localStorage). Files themselves are never kept.</p>
            {!history.length ? (
              <p className="empty">No conversions yet. Convert your first file and it will appear here.</p>
            ) : (
              <ul className="history-list">
                {history.map((h, i) => (
                  <li key={`${h.at}-${i}`}>
                    <strong>{h.name}</strong>
                    <span>{h.from} → {h.to}</span>
                    <span>{formatSize(h.size)}</span>
                    <span>{new Date(h.at).toLocaleString()}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {view === "editors" && (
          <section className="section page"><h2>Editors</h2><PdfEditor /><ImageEditor /></section>
        )}
        {view === "utilities" && (
          <section className="section page"><h2>Utilities</h2><Utilities /></section>
        )}
        {view === "account" && (
          <section className="section page"><h2>Account &amp; API</h2>
            <AccountPanel history={history} onImportHistory={(h) => { setHistory(h); try { localStorage.setItem("converthive-history", JSON.stringify(h)); } catch {} }} />
          </section>
        )}
        {view === "pricing" && (
          <section className="section page">
            <h2>Everything is free</h2>
            <p className="muted">Every conversion on ConvertHive is free for every user — no account, no paywall, no limits on the tools.</p>
            <div className="pricing-grid">
              <article className="price-card featured">
                <span className="pill pill-working">For everyone</span>
                <h3>Free — everything included</h3>
                <p className="price">$0</p>
                <ul>
                  <li>All document, PDF, image, Excel &amp; data conversions</li>
                  <li>PDF merge, split, rotate &amp; compress</li>
                  <li>Batch queue + ZIP download</li>
                  <li>Audio extraction, OCR &amp; summaries where your browser supports them</li>
                  <li>No account needed</li>
                </ul>
                <button className="btn btn-primary" onClick={openPicker}>Start converting</button>
              </article>
            </div>
            <PrivacySection />
          </section>
        )}
      </main>

      <footer className="footer">
        <div>
          <strong>ConvertHive</strong> by{" "}
          <a href="https://www.syntaxhive.site/" target="_blank" rel="noreferrer">Syntax Hive</a>
          <span> — AI development &amp; automation agency</span>
        </div>
        <div className="footer-links">
          <button className="link-btn" onClick={() => setView("tools")}>All tools</button>
          <button className="link-btn" onClick={() => setView("pricing")}>Free for everyone</button>
          <a href="/api-docs">Developer API</a>
          <a href="/word-to-pdf">Word to PDF</a>
          <a href="mailto:syntaxhive333@gmail.com">syntaxhive333@gmail.com</a>
        </div>
        <small>Web first · Android next · iOS after — one shared conversion API.</small>
      </footer>
    </div>
  );
}

function PrivacySection() {
  return (
    <section className="section privacy">
      <h2>Private by design</h2>
      <div className="privacy-grid">
        <article>
          <h3>Files stay on your device</h3>
          <p>Every conversion marked “Working” runs in your browser. Your documents are never uploaded to our servers.</p>
        </article>
        <article>
          <h3>Honest labelling</h3>
          <p>Every conversion is free. The few that depend on your browser (HEIC, OCR, audio/video decode) say so clearly — we never fake a result.</p>
        </article>
        <article>
          <h3>Nothing to delete</h3>
          <p>Because files never leave your device, there is nothing stored on a server to delete.</p>
        </article>
      </div>
    </section>
  );
}

function triggerDownload(url, name) {
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
}
