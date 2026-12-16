"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { CATALOGUE, OUTPUTS, OUTPUT_LABELS, SERVER_ONLY_EXTS, extOf, formatSize } from "../lib/catalogue";
import { convertFile, mergePdfs, zipResults } from "../lib/convert";

const TABS = [
  { id: "home", label: "Home", icon: "⌂" },
  { id: "tools", label: "Tools", icon: "▦" },
  { id: "history", label: "History", icon: "◷" },
  { id: "settings", label: "Settings", icon: "⚙" },
];

export default function IosApp() {
  const [tab, setTab] = useState("home");
  const [files, setFiles] = useState([]);
  const [targets, setTargets] = useState({});
  const [results, setResults] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [history, setHistory] = useState([]);
  const [standalone, setStandalone] = useState(true);
  const [online, setOnline] = useState(true);
  const inputRef = useRef(null);

  useEffect(() => {
    setStandalone(
      window.matchMedia("(display-mode: standalone)").matches ||
        window.navigator.standalone === true
    );
    setOnline(navigator.onLine);
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    try {
      setHistory(JSON.parse(localStorage.getItem("converthive-history") || "[]"));
    } catch {}
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  const tools = useMemo(
    () =>
      CATALOGUE.filter((t) =>
        `${t.from} ${t.to} ${t.note}`.toLowerCase().includes(query.toLowerCase())
      ),
    [query]
  );

  function addFiles(list) {
    const picked = Array.from(list || []);
    if (!picked.length) return;
    setError("");
    setResults([]);
    setFiles(picked);
    const next = {};
    picked.forEach((f, i) => {
      const outs = OUTPUTS[extOf(f.name)];
      if (outs?.length) next[i] = outs[0];
    });
    setTargets(next);
    setTab("home");
  }

  async function convertAll() {
    setBusy(true);
    setError("");
    const out = [];
    try {
      const pdfs = files.filter((f) => extOf(f.name) === "pdf");
      if (files.length > 1 && pdfs.length === files.length && targets.merge) {
        out.push(await mergePdfs(files));
      } else {
        for (let i = 0; i < files.length; i++) {
          const to = targets[i];
          if (!to) throw new Error(`${files[i].name}: this format needs the ConvertHive server engine (coming in the backend phase).`);
          out.push(await convertFile(files[i], to, { quality: 0.92 }));
        }
      }
      setResults(out);
      const entry = {
        at: new Date().toISOString(),
        items: out.map((r) => ({ name: r.name, size: r.blob.size })),
      };
      const nextHistory = [entry, ...history].slice(0, 30);
      setHistory(nextHistory);
      try { localStorage.setItem("converthive-history", JSON.stringify(nextHistory)); } catch {}
    } catch (e) {
      setError(e.message || "Conversion failed.");
    } finally {
      setBusy(false);
    }
  }

  async function shareResult(r) {
    const file = new File([r.blob], r.name, { type: r.blob.type || "application/octet-stream" });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: r.name }); return; } catch {}
    }
    download(r.blob, r.name);
  }

  function download(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  async function downloadAll() {
    if (results.length === 1) return shareResult(results[0]);
    const zip = await zipResults(results);
    download(zip, "converthive-files.zip");
  }

  const allPdf = files.length > 1 && files.every((f) => extOf(f.name) === "pdf");

  return (
    <div className="ios-app">
      <input
        ref={inputRef}
        type="file"
        multiple
        hidden
        onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }}
      />

      <main className="ios-main">
        {tab === "home" && (
          <>
            <header className="ios-large-title">
              <div>
                <p className="ios-eyebrow">Syntax Hive</p>
                <h1>ConvertHive</h1>
              </div>
              <span className={online ? "ios-badge ok" : "ios-badge"}>{online ? "Online" : "Offline"}</span>
            </header>

            {!standalone && (
              <section className="ios-card ios-install">
                <strong>Install on your iPhone</strong>
                <p>Tap the Share button in Safari, then <b>Add to Home Screen</b>. ConvertHive will open full-screen like an app — conversions run on your device, even offline.</p>
              </section>
            )}

            <button className="ios-drop" onClick={() => inputRef.current?.click()}>
              <span className="ios-drop-icon">＋</span>
              <strong>Add files</strong>
              <small>Word, PDF, images, Excel, CSV and more</small>
            </button>

            {files.length > 0 && (
              <section className="ios-group">
                <h2>Files</h2>
                <div className="ios-list">
                  {files.map((f, i) => {
                    const outs = OUTPUTS[extOf(f.name)] || [];
                    const server = SERVER_ONLY_EXTS.includes(extOf(f.name));
                    return (
                      <div className="ios-row" key={`${f.name}-${i}`}>
                        <div className="ios-file-badge">{extOf(f.name).toUpperCase().slice(0, 4) || "FILE"}</div>
                        <div className="ios-row-main">
                          <strong>{f.name}</strong>
                          <small>{formatSize(f.size)}{server ? " · server engine coming" : ""}</small>
                          {outs.length > 0 && (
                            <div className="ios-chips">
                              {outs.map((o) => (
                                <button
                                  key={o}
                                  className={targets[i] === o ? "ios-chip active" : "ios-chip"}
                                  onClick={() => setTargets({ ...targets, [i]: o, merge: false })}
                                >
                                  {OUTPUT_LABELS[o] || o.toUpperCase()}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
                {allPdf && (
                  <button
                    className={targets.merge ? "ios-secondary active" : "ios-secondary"}
                    onClick={() => setTargets({ ...targets, merge: !targets.merge })}
                  >
                    {targets.merge ? "✓ Merge into one PDF" : "Merge into one PDF instead"}
                  </button>
                )}
                <button className="ios-primary" disabled={busy} onClick={convertAll}>
                  {busy ? "Converting…" : `Convert ${files.length} file${files.length > 1 ? "s" : ""}`}
                </button>
              </section>
            )}

            {error && <p className="ios-error">{error}</p>}

            {results.length > 0 && (
              <section className="ios-group">
                <h2>Done</h2>
                <div className="ios-list">
                  {results.map((r, i) => (
                    <div className="ios-row" key={`${r.name}-${i}`}>
                      <div className="ios-file-badge done">✓</div>
                      <div className="ios-row-main">
                        <strong>{r.name}</strong>
                        <small>{formatSize(r.blob.size)}</small>
                      </div>
                      <button className="ios-share" onClick={() => shareResult(r)}>Save / Share</button>
                    </div>
                  ))}
                </div>
                {results.length > 1 && (
                  <button className="ios-secondary" onClick={downloadAll}>Download all as ZIP</button>
                )}
              </section>
            )}

            <section className="ios-group">
              <h2>Popular</h2>
              <div className="ios-list">
                {CATALOGUE.filter((t) => t.status === "working").slice(0, 6).map((t, i) => (
                  <button className="ios-row ios-row-btn" key={i} onClick={() => inputRef.current?.click()}>
                    <div className="ios-row-main">
                      <strong>{t.from} → {t.to}</strong>
                      <small>{t.note}</small>
                    </div>
                    <span className="ios-chevron">›</span>
                  </button>
                ))}
              </div>
            </section>
          </>
        )}

        {tab === "tools" && (
          <>
            <header className="ios-large-title"><h1>Tools</h1></header>
            <input
              className="ios-search"
              placeholder="Search conversions"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <div className="ios-list">
              {tools.map((t, i) => (
                <button className="ios-row ios-row-btn" key={i} onClick={() => inputRef.current?.click()}>
                  <div className="ios-row-main">
                    <strong>{t.from} → {t.to}</strong>
                    <small>{t.note}</small>
                  </div>
                  <span className={t.status === "working" ? "ios-tag ok" : "ios-tag"}>
                    {t.status === "working" ? "On device" : "Pro soon"}
                  </span>
                </button>
              ))}
            </div>
          </>
        )}

        {tab === "history" && (
          <>
            <header className="ios-large-title"><h1>History</h1></header>
            {history.length === 0 ? (
              <p className="ios-empty">No conversions yet. Convert a file and it will appear here.</p>
            ) : (
              <div className="ios-list">
                {history.flatMap((h, hi) =>
                  h.items.map((it, ii) => (
                    <div className="ios-row" key={`${hi}-${ii}`}>
                      <div className="ios-file-badge done">✓</div>
                      <div className="ios-row-main">
                        <strong>{it.name}</strong>
                        <small>{formatSize(it.size)} · {new Date(h.at).toLocaleString()}</small>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}
          </>
        )}

        {tab === "settings" && (
          <>
            <header className="ios-large-title"><h1>Settings</h1></header>
            <div className="ios-list">
              <div className="ios-row"><div className="ios-row-main"><strong>App</strong><small>ConvertHive for iOS (web app) · by Syntax Hive</small></div></div>
              <div className="ios-row"><div className="ios-row-main"><strong>Privacy</strong><small>Supported conversions run on your iPhone. Files are not uploaded.</small></div></div>
              <div className="ios-row"><div className="ios-row-main"><strong>Offline</strong><small>After the first open, the app and on-device tools work without internet.</small></div></div>
              <div className="ios-row"><div className="ios-row-main"><strong>Pro engine</strong><small>Exact-layout Office, HEIC, OCR and audio/video arrive with the server phase.</small></div></div>
              <a className="ios-row ios-row-btn" href="https://www.syntaxhive.site/"><div className="ios-row-main"><strong>Syntax Hive</strong><small>syntaxhive.site</small></div><span className="ios-chevron">›</span></a>
            </div>
          </>
        )}
      </main>

      <nav className="ios-tabbar">
        {TABS.map((t) => (
          <button key={t.id} className={tab === t.id ? "ios-tab active" : "ios-tab"} onClick={() => setTab(t.id)}>
            <span>{t.icon}</span>
            <small>{t.label}</small>
          </button>
        ))}
      </nav>
    </div>
  );
}
