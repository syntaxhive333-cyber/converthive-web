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

const ACCEPT =
  ".png,.jpg,.jpeg,.webp,.gif,.bmp,.txt,.md,.html,.htm,.csv,.json,.xml,.docx,.pdf,.xlsx,.xls,.doc,.pptx,.heic,.mp4,.mp3";

const POPULAR = [
  ["DOCX", "PDF"], ["PDF", "JPG"], ["PNG", "JPG"], ["JPG", "PNG"],
  ["XLSX", "CSV"], ["CSV", "JSON"], ["PDF", "TXT"], ["Image", "PDF"],
];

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

  useEffect(() => {
    try {
      setHistory(JSON.parse(localStorage.getItem("converthive-history") || "[]"));
    } catch { /* ignore */ }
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
        output: outputs[0] || "",
        quality: 0.9,
        maxWidth: 0,
        status: serverOnly ? "server" : outputs.length ? "ready" : "unsupported",
        progress: 0,
        result: null,
        error: serverOnly
          ? "Server engine — coming in the backend phase. This file was not uploaded anywhere."
          : outputs.length
            ? ""
            : "This format is not supported yet.",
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
            ["history", "History"],
            ["pricing", "Pricing"],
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
                  DOCX · PDF · PNG · JPG · WebP · XLSX · CSV · JSON · MD · HTML · TXT
                </span>
              </div>

              <div className="trust-row" aria-label="Trust highlights">
                <span>🔒 Files stay on your device</span>
                <span>⚡ {workingCount} conversions working now</span>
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
              <div className="tool-grid">
                {POPULAR.map(([from, to]) => (
                  <button key={`${from}-${to}`} className="tool-card" onClick={openPicker}>
                    <span className="tool-route">
                      <span className="fmt">{from}</span>
                      <span className="arrow" aria-hidden="true">→</span>
                      <span className="fmt fmt-to">{to}</span>
                    </span>
                    <span className="tool-note">Working now · in-browser</span>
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
                      <span className="pill pill-server">Server engine</span>
                      Coming in the backend phase — not faked, not uploaded.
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

                  {entry.error && entry.status !== "server" && (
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
              Tools marked <strong>Working</strong> convert privately in your browser today.
              Tools marked <strong>Server engine</strong> need exact-layout or heavy processing
              and arrive with the backend phase — we label them honestly instead of faking them.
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
            <div className="tool-grid">
              {filteredTools.map((t) => (
                <button
                  key={`${t.from}-${t.to}`}
                  className="tool-card"
                  onClick={() => {
                    if (t.status === "working") openPicker();
                    else setNotice(`${t.from} → ${t.to} needs the server engine (backend phase).`);
                  }}
                >
                  <span className="tool-route">
                    <span className="fmt">{t.from}</span>
                    <span className="arrow" aria-hidden="true">→</span>
                    <span className="fmt fmt-to">{t.to}</span>
                  </span>
                  <span className="tool-note">{t.note}</span>
                  <span className={t.status === "working" ? "pill pill-working" : "pill pill-server"}>
                    {t.status === "working" ? "Working" : "Server engine — backend phase"}
                  </span>
                </button>
              ))}
              {!filteredTools.length && <p className="muted">No tools match that search.</p>}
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

        {view === "pricing" && (
          <section className="section page">
            <h2>Simple pricing</h2>
            <p className="muted">Start free. Upgrade when you need batch power, bigger files and the server engine.</p>
            <div className="pricing-grid">
              <article className="price-card">
                <h3>Free</h3>
                <p className="price">$0</p>
                <ul>
                  <li>All in-browser conversions</li>
                  <li>Batch queue + ZIP download</li>
                  <li>PDF merge, split &amp; rotate</li>
                  <li>No account needed</li>
                </ul>
                <button className="btn btn-primary" onClick={openPicker}>Start converting</button>
              </article>
              <article className="price-card featured">
                <span className="pill pill-working">Most popular</span>
                <h3>Pro</h3>
                <p className="price">$6<span>/month</span></p>
                <ul>
                  <li>Server-engine conversions (PPTX→PDF, PDF→Word, HEIC)</li>
                  <li>Larger files &amp; priority queue</li>
                  <li>OCR: scan/photo to editable text</li>
                  <li>Cloud history across web, Android &amp; iOS</li>
                </ul>
                <a className="btn btn-primary" href="mailto:syntaxhive333@gmail.com?subject=ConvertHive%20Pro">
                  Join Pro waitlist
                </a>
              </article>
              <article className="price-card">
                <h3>Business / API</h3>
                <p className="price">Custom</p>
                <ul>
                  <li>Conversion API for your app or website</li>
                  <li>Team workspace &amp; shared history</li>
                  <li>SLA + dedicated support</li>
                  <li>Built by Syntax Hive</li>
                </ul>
                <a className="btn btn-ghost" href="mailto:syntaxhive333@gmail.com?subject=ConvertHive%20Business%20API">
                  Talk to Syntax Hive
                </a>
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
          <button className="link-btn" onClick={() => setView("pricing")}>Pricing</button>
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
          <p>Conversions that need a server engine are clearly marked as backend-phase. We never fake a result.</p>
        </article>
        <article>
          <h3>Auto-delete promise</h3>
          <p>When the server engine launches, uploaded files will be virus-scanned, encrypted in transit and auto-deleted within 1 hour.</p>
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
