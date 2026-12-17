"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { CATALOGUE, OUTPUTS, OUTPUT_LABELS, extOf, formatSize } from "../lib/catalogue";
import { convertFile, mergePdfs, zipResults } from "../lib/convert";

import { PdfEditor, ImageEditor, Utilities, AccountPanel } from "./Features";
const FMT = {
  pdf: "#E5484D", docx: "#2B579A", doc: "#2B579A", xlsx: "#217346", xls: "#217346",
  csv: "#0E9F6E", pptx: "#D24726", ppt: "#D24726", jpg: "#E8871E", jpeg: "#E8871E",
  png: "#7C4DFF", webp: "#00A4A6", gif: "#C2185B", svg: "#FFB020", heic: "#3C4154",
  txt: "#5B6172", md: "#3C4154", html: "#E34C26", json: "#B58900", xml: "#0060AC",
  zip: "#8A6D00", odt: "#3465A4", bmp: "#5B6172",
};
const fmtColor = (f) => FMT[String(f).toLowerCase()] || "#5B6172";

function Badge({ children }) {
  return (
    <span className="ch-badge" style={{ background: fmtColor(children) }}>
      {String(children).toUpperCase()}
    </span>
  );
}

function Logo({ size = 38 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      <path d="M24 3 42 13.5v21L24 45 6 34.5v-21Z" fill="#5B3DF0" stroke="#FFB020" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M17 20h11l-3.5-3.5M31 28H20l3.5 3.5" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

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

const CATEGORIES = [
  ["DOC", "Documents", "Word, PDF, ODT, RTF, TXT, Markdown, HTML", "14 tools"],
  ["PDF", "PDF tools", "Merge, split, compress, sign, protect", "11 tools"],
  ["JPG", "Images", "JPG, PNG, WebP, HEIC, GIF, SVG, resize", "12 tools"],
  ["XLSX", "Excel & data", "XLSX, CSV, JSON, XML, YAML", "8 tools"],
  ["PPTX", "Presentations", "PowerPoint to PDF & images", "4 tools"],
  ["OCR", "AI & OCR", "Scan to Word, translate, summarise", "6 tools"],
  ["PDF", "PDF & image editors", "Sign PDF, watermark, crop, filters, collage", "Free"],
  ["QR", "Utilities & account", "QR, currency, password, JSON, API keys", "Free"],
];

export default function IosApp() {
  const [tab, setTab] = useState("home");
  const [files, setFiles] = useState([]);
  const [targets, setTargets] = useState({});
  const [quality, setQuality] = useState("balanced");
  const [results, setResults] = useState([]);
  const [phase, setPhase] = useState("idle"); // idle | converting | done
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [history, setHistory] = useState([]);
  const [standalone, setStandalone] = useState(true);
  const [online, setOnline] = useState(true);
  const [toast, setToast] = useState("");
  const [drag, setDrag] = useState(false);
  const inputRef = useRef(null);
  const cameraRef = useRef(null);
  const preferredRef = useRef(null);
  const openPickerFor = (output) => { preferredRef.current = output || null; inputRef.current?.click(); };

  useEffect(() => {
    setStandalone(window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true);
    setOnline(navigator.onLine);
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    try {
      const raw = JSON.parse(localStorage.getItem("converthive-history") || "[]");
      setHistory(raw.map((h) => h.items ? h : { at: h.at, items: [{ name: h.name, size: h.size }] }));
    } catch {}
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); };
  }, []);

  const greeting = useMemo(() => {
    const h = new Date().getHours();
    return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
  }, []);

  const tools = useMemo(
    () => CATALOGUE.filter((t) => `${t.from} ${t.to} ${t.note} ${t.category}`.toLowerCase().includes(query.toLowerCase())),
    [query]
  );

  const todayCount = useMemo(() => {
    const today = new Date().toDateString();
    return history.filter((h) => new Date(h.at).toDateString() === today)
      .reduce((n, h) => n + (h.items?.length || 0), 0);
  }, [history]);

  function showToast(msg) {
    setToast(msg);
    setTimeout(() => setToast(""), 2600);
  }

  function addFiles(list) {
    const picked = Array.from(list || []);
    if (!picked.length) return;
    setError("");
    setResults([]);
    setPhase("idle");
    setFiles(picked);
    const next = {};
    picked.forEach((f, i) => {
      const outs = OUTPUTS[extOf(f.name)];
      if (outs?.length) next[i] = (preferredRef.current && outs.includes(preferredRef.current))
        ? preferredRef.current : outs[0];
    });
    preferredRef.current = null;
    setTargets(next);
    setTab("convert");
  }

  async function convertAll() {
    if (!files.length) { inputRef.current?.click(); return; }
    setPhase("converting");
    setProgress(0);
    setError("");
    const timer = setInterval(() => setProgress((p) => Math.min(p + Math.random() * 14, 92)), 220);
    const out = [];
    try {
      const q = quality === "smaller" ? 0.65 : quality === "best" ? 0.98 : 0.85;
      if (files.length > 1 && files.every((f) => extOf(f.name) === "pdf") && targets.merge) {
        out.push(await mergePdfs(files));
      } else {
        for (let i = 0; i < files.length; i++) {
          const to = targets[i];
          if (!to) throw new Error(`${files[i].name}: this format is not supported in the browser yet. Every supported conversion is free.`);
          out.push(await convertFile(files[i], to, { quality: q }));
        }
      }
      clearInterval(timer);
      setProgress(100);
      setResults(out);
      const entry = { at: new Date().toISOString(), items: out.map((r) => ({ name: r.name, size: r.blob.size })) };
      const nextHistory = [entry, ...history].slice(0, 30);
      setHistory(nextHistory);
      try { localStorage.setItem("converthive-history", JSON.stringify(nextHistory)); } catch {}
      setTimeout(() => setPhase("done"), 350);
    } catch (e) {
      clearInterval(timer);
      setPhase("idle");
      setError(e.message || "Conversion failed.");
    }
  }

  function download(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  async function shareResult(r) {
    const file = new File([r.blob], r.name, { type: r.blob.type || "application/octet-stream" });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: r.name }); return; } catch {}
    }
    download(r.blob, r.name);
  }

  async function downloadAll() {
    if (results.length === 1) return download(results[0].blob, results[0].name);
    download(await zipResults(results), "converthive-files.zip");
  }

  const allPdf = files.length > 1 && files.every((f) => extOf(f.name) === "pdf");
  const firstTarget = targets[0] ? (OUTPUT_LABELS[targets[0]] || targets[0].toUpperCase()) : "PDF";

  const header = (eyebrow, title, right) => (
    <header className="ch-header">
      <div>
        <p className="ch-eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
      </div>
      {right || <div className="ch-avatar">SH</div>}
    </header>
  );

  const recentRows = history.flatMap((h) => h.items.map((it) => ({ ...it, at: h.at }))).slice(0, 3);

  return (
    <div className="ch-app">
      <input ref={inputRef} type="file" multiple hidden
        onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />
      <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden
        aria-label="Take a photo to convert"
        onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />

      <main className="ch-main" key={tab}>
        {tab === "home" && (
          <section className="ch-screen">
            <header className="ch-header">
              <div>
                <p className="ch-eyebrow">{greeting}{online ? "" : " · Offline"}</p>
                <h1>What are we converting?</h1>
              </div>
              <div className="ch-header-actions">
                <button className="ch-icon-btn" aria-label="Notifications" onClick={() => showToast("No new notifications")}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0" /></svg>
                  <span className="ch-dot" />
                </button>
                <div className="ch-avatar">SH</div>
              </div>
            </header>

            {!standalone && (
              <div className="ch-install">
                <Logo size={34} />
                <p><strong>Install ConvertHive:</strong> tap Share in Safari, then <b>Add to Home Screen</b>.</p>
              </div>
            )}

            <button className="ch-search" onClick={() => setTab("tools")}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="m21 21-4.3-4.3" /></svg>
              Search 40+ tools — try “HEIC to JPG”
            </button>

            <div
              className={drag ? "ch-drop drag" : "ch-drop"}
              onClick={() => inputRef.current?.click()}
              onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
              onDragLeave={() => setDrag(false)}
              onDrop={(e) => { e.preventDefault(); setDrag(false); addFiles(e.dataTransfer.files); }}
              role="button" tabIndex={0} aria-label="Add files to convert"
            >
              <div className="ch-drop-icon">
                <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 16V4m0 0 4 4m-4-4L8 8" /><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" /></svg>
              </div>
              <strong>Drop files here, or tap to browse</strong>
              <small>Word, PDF, Excel, PowerPoint, images &amp; more</small>
              <span className="ch-choose">Choose files</span>
              <div className="ch-source-chips">
                <span role="button" tabIndex={0} onClick={(e) => { e.stopPropagation(); showToast("Pick your Drive file in the file picker"); inputRef.current?.click(); }}>Google Drive</span>
                <span role="button" tabIndex={0} onClick={(e) => { e.stopPropagation(); showToast("Pick your Dropbox file in the file picker"); inputRef.current?.click(); }}>Dropbox</span>
                <span role="button" tabIndex={0} onClick={(e) => { e.stopPropagation(); cameraRef.current?.click(); }}>Camera scan</span>
              </div>
            </div>

            <div className="ch-section-row">
              <h2>Popular conversions</h2>
              <button onClick={() => setTab("tools")}>See all</button>
            </div>
            <div className="ch-pop-grid">
              {POPULAR.map(([from, to, title, sub], i) => (
                <button className="ch-pop-card" key={title} style={{ animationDelay: `${i * 40}ms` }}
                  onClick={() => openPickerFor(to.toLowerCase())} aria-label={`${title} — free`}>
                  <span className="ch-pop-top">
                    <span className="ch-badge-pair"><Badge>{from}</Badge><span className="ch-arrow">→</span><Badge>{to}</Badge></span>
                    <span className="ch-pill ready">Free</span>
                  </span>
                  <strong>{title}</strong>
                  <small>{sub}</small>
                  <span className="ch-pop-cta" aria-hidden="true">Convert <span>→</span></span>
                </button>
              ))}
            </div>

            <div className="ch-section-row">
              <h2>Recent files</h2>
              <button onClick={() => setTab("history")}>History</button>
            </div>
            {recentRows.length === 0 ? (
              <p className="ch-empty">Nothing converted yet — your files will appear here.</p>
            ) : (
              <div className="ch-list">
                {recentRows.map((r, i) => (
                  <div className="ch-file-row" key={i}>
                    <span className="ch-file-tile" style={{ background: fmtColor(extOf(r.name)) }}>{extOf(r.name).toUpperCase().slice(0, 4)}</span>
                    <span className="ch-file-main"><strong>{r.name}</strong><small>{formatSize(r.size)} · {new Date(r.at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</small></span>
                    <span className="ch-pill ready">Ready</span>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {tab === "tools" && (
          <section className="ch-screen">
            {header("Every tool, one place", "All tools")}
            <label className="ch-search-input">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="m21 21-4.3-4.3" /></svg>
              <input placeholder="Search tools & formats…" value={query} onChange={(e) => setQuery(e.target.value)} />
            </label>
            {!query && (
              <div className="ch-cat-stack">
                {CATEGORIES.map(([tag, name, sub, count], i) => (
                  <button className="ch-cat-card" key={name} style={{ animationDelay: `${i * 40}ms` }}
                    onClick={() => name.includes("editors") || name.includes("Utilities") ? setTab(name.includes("editors") ? "editors" : "utilities") : setQuery(name === "AI & OCR" ? "OCR" : name.split(" ")[0])}>
                    <span className="ch-file-tile" style={{ background: fmtColor(tag) }}>{tag}</span>
                    <span className="ch-file-main"><strong>{name}</strong><small>{sub}</small></span>
                    <span className="ch-count">{count}</span>
                  </button>
                ))}
              </div>
            )}
            {query && (
              <div className="ch-list">
                {tools.map((t, i) => (
                  <button className="ch-file-row ch-row-btn" key={i} onClick={() => openPickerFor(
                    { Merge: null, Split: "split-zip", Rotate: "rotate-pdf", Compress: "compress-pdf",
                      "Remove BG": "remove-bg", "Text (OCR)": "ocr-txt", "Word (OCR)": "ocr-docx",
                      Summary: "summary-txt", "Summary (AI)": "summary-txt" }[t.to] ?? t.to.toLowerCase())}>
                    <span className="ch-file-main">
                      <span className="ch-badge-pair"><Badge>{t.from}</Badge><span className="ch-arrow">→</span><Badge>{t.to}</Badge></span>
                      <small>{t.note}</small>
                    </span>
                    <span className="ch-pill ready">
                      {t.status === "browser" ? "Free · browser" : "Free"}
                    </span>
                  </button>
                ))}
                {tools.length === 0 && <p className="ch-empty">No tools match “{query}”.</p>}
              </div>
            )}
          </section>
        )}

        {tab === "convert" && (
          <section className="ch-screen">
            <header className="ch-header ch-convert-head">
              <button className="ch-icon-btn" aria-label="Back" onClick={() => setTab("home")}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="m15 5-7 7 7 7" /></svg>
              </button>
              <div>
                <h1 className="ch-convert-title">{files.length ? `${extOf(files[0].name).toUpperCase()} to ${firstTarget}` : "Convert"}</h1>
                <p className="ch-convert-sub">Keeps fonts, layout &amp; images exactly</p>
              </div>
            </header>

            {phase === "converting" && (
              <div className="ch-progress-wrap">
                <svg className="ch-ring" width="150" height="150" viewBox="0 0 150 150">
                  <circle cx="75" cy="75" r="64" fill="none" stroke="#EFEAFF" strokeWidth="12" />
                  <circle cx="75" cy="75" r="64" fill="none" stroke="#5B3DF0" strokeWidth="12" strokeLinecap="round"
                    strokeDasharray={2 * Math.PI * 64}
                    strokeDashoffset={2 * Math.PI * 64 * (1 - progress / 100)}
                    transform="rotate(-90 75 75)" />
                </svg>
                <strong className="ch-percent">{Math.round(progress)}%</strong>
                <p className="ch-progress-label">{progress < 45 ? "Preparing…" : "Converting your file"}</p>
                <small>Usually done in under 10 seconds. You can keep using the app.</small>
              </div>
            )}

            {phase === "done" && (
              <div className="ch-done">
                <div className="ch-check">
                  <svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="#0E9F6E" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path className="ch-check-path" d="m4.5 12.5 5 5 10-11" /></svg>
                </div>
                <h2>Your file is ready</h2>
                <p>Converted on your device · private by design</p>
                <div className="ch-list">
                  {results.map((r, i) => (
                    <div className="ch-file-row" key={i}>
                      <span className="ch-file-tile" style={{ background: fmtColor(extOf(r.name)) }}>{extOf(r.name).toUpperCase().slice(0, 4)}</span>
                      <span className="ch-file-main"><strong>{r.name}</strong><small>{formatSize(r.blob.size)}</small></span>
                      <span className="ch-pill ready">Ready</span>
                    </div>
                  ))}
                </div>
                <button className="ch-primary" onClick={downloadAll}>Download file{results.length > 1 ? "s (ZIP)" : ""}</button>
                <div className="ch-two-btns">
                  <button className="ch-ghost" onClick={() => results[0] && shareResult(results[0])}>Share</button>
                  <button className="ch-ghost" onClick={() => results[0] && shareResult(results[0])}>Save to Files</button>
                </div>
                <button className="ch-text-btn" onClick={() => { setFiles([]); setResults([]); setPhase("idle"); inputRef.current?.click(); }}>
                  Convert another file
                </button>
              </div>
            )}

            {phase === "idle" && (
              <>
                <p className="ch-step">1 · Your file</p>
                {files.length === 0 ? (
                  <div className="ch-drop" onClick={() => inputRef.current?.click()} role="button" tabIndex={0}>
                    <div className="ch-drop-icon">
                      <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 16V4m0 0 4 4m-4-4L8 8" /><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" /></svg>
                    </div>
                    <strong>Choose a file to convert</strong>
                    <small>Word, PDF, Excel, images &amp; more</small>
                    <span className="ch-choose">Choose files</span>
                  </div>
                ) : (
                  <div className="ch-list">
                    {files.map((f, i) => (
                      <div className="ch-file-row" key={i}>
                        <span className="ch-file-tile" style={{ background: fmtColor(extOf(f.name)) }}>{extOf(f.name).toUpperCase().slice(0, 4) || "FILE"}</span>
                        <span className="ch-file-main">
                          <strong>{f.name}</strong>
                          <small>{formatSize(f.size)} · detected automatically · free</small>
                        </span>
                        <button className="ch-remove" aria-label={`Remove ${f.name}`}
                          onClick={() => setFiles(files.filter((_, j) => j !== i))}>×</button>
                      </div>
                    ))}
                  </div>
                )}

                {files.length > 0 && (
                  <>
                    <p className="ch-step">2 · Convert to</p>
                    {files.map((f, i) => {
                      const outs = OUTPUTS[extOf(f.name)] || [];
                      if (!outs.length) return null;
                      return (
                        <div className="ch-format-chips" key={i}>
                          {outs.map((o) => (
                            <button key={o}
                              className={targets[i] === o && !targets.merge ? "ch-format-chip selected" : "ch-format-chip"}
                              onClick={() => setTargets({ ...targets, [i]: o, merge: false })}>
                              <Badge>{OUTPUT_LABELS[o] ? o.split("-")[0] : o}</Badge>
                              <strong>{OUTPUT_LABELS[o] || o.toUpperCase()}</strong>
                            </button>
                          ))}
                        </div>
                      );
                    })}
                    {allPdf && (
                      <button className={targets.merge ? "ch-format-chip selected ch-merge" : "ch-format-chip ch-merge"}
                        onClick={() => setTargets({ ...targets, merge: !targets.merge })}>
                        <Badge>PDF</Badge><strong>Merge into one PDF</strong>
                      </button>
                    )}

                    <p className="ch-step">3 · Quality</p>
                    <div className="ch-segmented">
                      {[["smaller", "Smaller file"], ["balanced", "Balanced"], ["best", "Best quality"]].map(([v, label]) => (
                        <button key={v} className={quality === v ? "selected" : ""} onClick={() => setQuality(v)}>{label}</button>
                      ))}
                    </div>

                    {error && <p className="ch-error">{error}</p>}
                    <button className="ch-primary" onClick={convertAll}>Convert to {targets.merge ? "merged PDF" : firstTarget}</button>
                    <p className="ch-privacy">
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>
                      Private by design — conversion runs on your iPhone, your file is never uploaded.
                    </p>
                  </>
                )}
              </>
            )}
          </section>
        )}

        {tab === "history" && (
          <section className="ch-screen">
            {header("Saved on this device", "History",
              history.length ? (
                <button className="ch-icon-btn" aria-label="Clear history"
                  onClick={() => { setHistory([]); try { localStorage.removeItem("converthive-history"); } catch {} showToast("History cleared"); }}>
                  <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M3 6h18M8 6V4h8v2m1 0-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" /></svg>
                </button>
              ) : <div className="ch-avatar">SH</div>)}
            {history.length === 0 ? (
              <p className="ch-empty">No conversions yet. Convert a file and it will appear here.</p>
            ) : (
              <>
                {["Today", "Earlier"].map((label) => {
                  const rows = history
                    .filter((h) => (new Date(h.at).toDateString() === new Date().toDateString()) === (label === "Today"))
                    .flatMap((h) => h.items.map((it) => ({ ...it, at: h.at })));
                  if (!rows.length) return null;
                  return (
                    <div key={label}>
                      <p className="ch-step">{label}</p>
                      <div className="ch-list">
                        {rows.map((r, i) => (
                          <div className="ch-file-row" key={i} style={{ animationDelay: `${i * 40}ms` }}>
                            <span className="ch-file-tile" style={{ background: fmtColor(extOf(r.name)) }}>{extOf(r.name).toUpperCase().slice(0, 4)}</span>
                            <span className="ch-file-main"><strong>{r.name}</strong><small>{formatSize(r.size)} · {new Date(r.at).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</small></span>
                            <span className="ch-pill ready">Ready</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
                <p className="ch-note">Nothing here leaves your phone. History is stored only on this device.</p>
              </>
            )}
          </section>
        )}

        {tab === "editors" && (
          <section className="ch-screen">
            {header("Edit on your device", "Editors")}
            <PdfEditor /><ImageEditor />
          </section>
        )}
        {tab === "utilities" && (
          <section className="ch-screen">
            {header("Everyday tools", "Utilities")}
            <Utilities /><AccountPanel history={history.flatMap((h) => h.items || [])} />
          </section>
        )}
        {tab === "pro" && (
          <section className="ch-screen">
            {header("Your plan", "Everything free")}
            <div className="ch-usage-card">
              <strong>Today&apos;s usage</strong>
              <p>{todayCount} conversion{todayCount === 1 ? "" : "s"} today · every tool is free for everyone</p>
              <div className="ch-meter"><span style={{ width: `${Math.min(todayCount * 20, 100)}%` }} /></div>
            </div>
            <div className="ch-pro-card">
              <p className="ch-pro-eyebrow">ConvertHive — all free</p>
              <p className="ch-price">$0 <span>/ forever</span></p>
              <p className="ch-pro-sub">Every feature and conversion, free for every user.</p>
              <ul>
                <li>Unlimited conversions, batch queue + ZIP</li>
                <li>Word, PDF, PowerPoint, Excel, images &amp; more</li>
                <li>OCR, summaries &amp; background removal</li>
                <li>No ads · no account · works offline</li>
              </ul>
              <button className="ch-amber" onClick={() => setTab("editors")}>
                Open PDF &amp; image editors — free
              </button>
              <button className="ch-amber" style={{ marginTop: 10 }} onClick={() => setTab("utilities")}>
                Utilities, account &amp; API — free
              </button>
              <button className="ch-amber" style={{ marginTop: 10 }} onClick={() => setTab("convert")}>
                Start converting — free
              </button>
              <p className="ch-pro-foot">No trial, no card, no paywall</p>
            </div>
            <div className="ch-brand-row">
              <Logo size={34} />
              <div><strong>ConvertHive</strong><small>BY SYNTAX HIVE</small></div>
            </div>
          </section>
        )}
      </main>

      {toast && <div className="ch-toast">{toast}</div>}

      <nav className="ch-tabbar" aria-label="ConvertHive">
        {[
          ["home", "Home", <path key="i" d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1Z" />],
          ["tools", "Tools", <><rect key="a" x="3" y="3" width="7" height="7" rx="2" /><rect key="b" x="14" y="3" width="7" height="7" rx="2" /><rect key="c" x="3" y="14" width="7" height="7" rx="2" /><rect key="d" x="14" y="14" width="7" height="7" rx="2" /></>],
        ].map(([id, label, icon]) => (
          <button key={id} className={tab === id ? "ch-tab active" : "ch-tab"} onClick={() => setTab(id)}>
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{icon}</svg>
            <small>{label}</small>
          </button>
        ))}
        <button className="ch-center-btn" aria-label="Convert" onClick={() => setTab("convert")}>
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 8h13l-3.5-3.5M20 16H7l3.5 3.5" />
          </svg>
        </button>
        {[
          ["history", "History", <><path key="a" d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path key="b" d="M3 3v5h5M12 7v5l3 3" /></>],
          ["pro", "Pro", <path key="i" d="m3 8 4.5 4L12 5l4.5 7L21 8l-1.5 10h-15Z" />],
        ].map(([id, label, icon]) => (
          <button key={id} className={tab === id ? "ch-tab active" : "ch-tab"} onClick={() => setTab(id)}>
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{icon}</svg>
            <small>{label}</small>
          </button>
        ))}
      </nav>
    </div>
  );
}
