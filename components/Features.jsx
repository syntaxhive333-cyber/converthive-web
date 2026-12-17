"use client";
import { useEffect, useRef, useState } from "react";
import * as pdfEd from "../lib/pdf-editor";
import * as imgEd from "../lib/image-editor";
import * as util from "../lib/utilities";
import * as acct from "../lib/account";

export function downloadResult(r) {
  const url = URL.createObjectURL(r.blob);
  const a = document.createElement("a");
  a.href = url; a.download = r.name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
const kb = (n) => n < 1024 ? `${n} B` : n < 1048576 ? `${(n/1024).toFixed(1)} KB` : `${(n/1048576).toFixed(2)} MB`;

function useRunner() {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const run = async (fn, label) => {
    setBusy(true); setMsg("");
    try {
      const r = await fn();
      if (r?.blob) { downloadResult(r); setMsg(`✓ ${r.name} (${kb(r.blob.size)}) downloaded — free.`); }
      else if (typeof r === "string") setMsg(r);
      try { acct.recordUsage(label || "feature"); } catch {}
      return r;
    } catch (e) { setMsg(`⚠ ${e.message || "Something went wrong."}`); return null; }
    finally { setBusy(false); }
  };
  return { busy, msg, setMsg, run };
}

/* ---------------- PDF editor ---------------- */
export function PdfEditor() {
  const [file, setFile] = useState(null);
  const [info, setInfo] = useState(null);
  const [tool, setTool] = useState("sign");
  const [text, setText] = useState("");
  const [page, setPage] = useState(1);
  const [order, setOrder] = useState("");
  const [typedName, setTypedName] = useState("");
  const [sigPng, setSigPng] = useState(null);
  const [formValues, setFormValues] = useState({});
  const [meta, setMeta] = useState({ title: "", author: "" });
  const canvasRef = useRef(null);
  const drawing = useRef(false);
  const { busy, msg, setMsg, run } = useRunner();

  const pick = async (f) => {
    setFile(f); setInfo(null);
    if (!f) return;
    try { const i = await pdfEd.pdfInfo(f); setInfo(i); setOrder(i.pageSizes.map((_, n) => n + 1).join(",")); }
    catch (e) { setMsg(`⚠ ${e.message}`); }
  };
  const need = () => { if (!file) { setMsg("⚠ Choose a PDF first."); return true; } return false; };

  const sigPoint = (e) => {
    const c = canvasRef.current, r = c.getBoundingClientRect();
    const t = e.touches?.[0] || e;
    return [(t.clientX - r.left) * c.width / r.width, (t.clientY - r.top) * c.height / r.height];
  };
  const drawStart = (e) => { drawing.current = true; const ctx = canvasRef.current.getContext("2d"); const [x, y] = sigPoint(e); ctx.beginPath(); ctx.moveTo(x, y); };
  const drawMove = (e) => { if (!drawing.current) return; const ctx = canvasRef.current.getContext("2d"); ctx.lineWidth = 2.4; ctx.lineCap = "round"; ctx.strokeStyle = "#12141D"; const [x, y] = sigPoint(e); ctx.lineTo(x, y); ctx.stroke(); };
  const clearSig = () => { const c = canvasRef.current; c.getContext("2d").clearRect(0, 0, c.width, c.height); setSigPng(null); };
  const useDrawn = async () => {
    const blob = await new Promise((res) => canvasRef.current.toBlob(res, "image/png"));
    setSigPng(new Uint8Array(await blob.arrayBuffer())); setMsg("Signature captured — now tap Sign PDF.");
  };

  const tools = [["sign","✍️ Sign"],["text","T Add text"],["watermark","💧 Watermark"],["numbers","# Page numbers"],
    ["pages","⇅ Reorder / delete"],["rotate","↻ Rotate"],["form","▦ Fill form"],["meta","ⓘ Metadata"]];

  return (
    <div className="feat-panel">
      <h3>PDF editor — free</h3>
      <p className="muted">Sign, annotate, watermark, number, reorder and fill PDFs privately on your device.</p>
      <label className="feat-file">
        <input type="file" accept=".pdf,application/pdf" hidden onChange={(e) => pick(e.target.files?.[0])} />
        {file ? `📄 ${file.name} (${kb(file.size)})${info ? ` · ${info.pages} pages` : ""}` : "Choose a PDF"}
      </label>
      <div className="chips" role="tablist" aria-label="PDF tools">
        {tools.map(([id, label]) => (
          <button key={id} className={tool === id ? "chip active" : "chip"} onClick={() => setTool(id)}>{label}</button>
        ))}
      </div>

      {tool === "sign" && (<div className="feat-grid">
        <div>
          <p className="muted">Draw your signature:</p>
          <canvas ref={canvasRef} width={520} height={170} className="sig-pad"
            onMouseDown={drawStart} onMouseMove={drawMove} onMouseUp={() => drawing.current = false}
            onTouchStart={drawStart} onTouchMove={drawMove} onTouchEnd={() => drawing.current = false} />
          <div className="actions">
            <button className="btn btn-ghost btn-small" onClick={useDrawn}>Use drawn signature</button>
            <button className="btn btn-ghost btn-small" onClick={clearSig}>Clear</button>
          </div>
        </div>
        <label>Or type your name<input value={typedName} onChange={(e) => setTypedName(e.target.value)} placeholder="e.g. Hamza Tariq" /></label>
        <label>Page<input type="number" min="1" value={page} onChange={(e) => setPage(+e.target.value)} /></label>
        <button className="btn btn-primary" disabled={busy} onClick={() => !need() && run(() =>
          pdfEd.pdfSign(file, { signaturePng: sigPng, typedName: sigPng ? "" : typedName, page }), "pdf-sign")}>
          Sign PDF</button>
        <p className="muted">Visual signature stamp (not a cryptographic digital signature).</p>
      </div>)}

      {tool === "text" && (<div className="feat-grid">
        <label>Text<textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} placeholder="Text to add" /></label>
        <label>Page<input type="number" min="1" value={page} onChange={(e) => setPage(+e.target.value)} /></label>
        <button className="btn btn-primary" disabled={busy || !text} onClick={() => !need() && run(() =>
          pdfEd.pdfAddText(file, { text, page, y: 64, size: 14 }), "pdf-text")}>Add text &amp; download</button>
      </div>)}

      {tool === "watermark" && (<div className="feat-grid">
        <label>Watermark text<input value={text} onChange={(e) => setText(e.target.value)} placeholder="CONFIDENTIAL" /></label>
        <button className="btn btn-primary" disabled={busy || !text} onClick={() => !need() && run(() =>
          pdfEd.pdfWatermark(file, { text }), "pdf-watermark")}>Add watermark</button>
      </div>)}

      {tool === "numbers" && (<div className="feat-grid">
        <button className="btn btn-primary" disabled={busy} onClick={() => !need() && run(() =>
          pdfEd.pdfPageNumbers(file, {}), "pdf-numbers")}>Add page numbers</button>
      </div>)}

      {tool === "pages" && (<div className="feat-grid">
        <label>Pages to keep, in order (e.g. 3,1,2 — omit a page to delete it)
          <input value={order} onChange={(e) => setOrder(e.target.value)} /></label>
        <button className="btn btn-primary" disabled={busy || !order} onClick={() => !need() && run(() =>
          pdfEd.pdfReorderDelete(file, { order: order.split(/[,\s]+/).filter(Boolean).map(Number) }), "pdf-pages")}>
          Reorder / delete &amp; download</button>
      </div>)}

      {tool === "rotate" && (<div className="feat-grid">
        {[90, 180, 270].map((a) => (
          <button key={a} className="btn btn-ghost" disabled={busy} onClick={() => !need() && run(() =>
            pdfEd.pdfRotatePages(file, { angle: a }), "pdf-rotate")}>Rotate all {a}°</button>
        ))}
      </div>)}

      {tool === "form" && (<div className="feat-grid">
        {!info?.fields?.length && <p className="muted">{file ? "This PDF has no fillable form fields." : "Choose a PDF to see its form fields."}</p>}
        {info?.fields?.map((f) => (
          <label key={f.name}>{f.name} ({f.type})
            {f.type === "checkbox"
              ? <input type="checkbox" checked={!!formValues[f.name]} onChange={(e) => setFormValues({ ...formValues, [f.name]: e.target.checked })} />
              : <input value={formValues[f.name] ?? (typeof f.value === "string" ? f.value : "")}
                  onChange={(e) => setFormValues({ ...formValues, [f.name]: e.target.value })} />}
          </label>
        ))}
        {!!info?.fields?.length && (
          <button className="btn btn-primary" disabled={busy} onClick={() => !need() && run(() =>
            pdfEd.pdfFillForm(file, { values: formValues }), "pdf-form")}>Fill form &amp; download</button>)}
      </div>)}

      {tool === "meta" && (<div className="feat-grid">
        <label>Title<input value={meta.title} onChange={(e) => setMeta({ ...meta, title: e.target.value })} /></label>
        <label>Author<input value={meta.author} onChange={(e) => setMeta({ ...meta, author: e.target.value })} /></label>
        <button className="btn btn-primary" disabled={busy} onClick={() => !need() && run(() =>
          pdfEd.pdfSetMetadata(file, meta), "pdf-meta")}>Save metadata</button>
        <p className="muted">{pdfEd.PDF_ENCRYPTION_NOTE}</p>
      </div>)}
      {msg && <p className="notice" role="status">{msg}</p>}
    </div>
  );
}

/* ---------------- Image editor ---------------- */
export function ImageEditor() {
  const [file, setFile] = useState(null);
  const [files, setFiles] = useState([]);
  const [crop, setCrop] = useState("free");
  const [resize, setResize] = useState("");
  const [filter, setFilter] = useState({ brightness: 0, contrast: 0, grayscale: false, sepia: false });
  const [targetKB, setTargetKB] = useState(100);
  const { busy, msg, setMsg, run } = useRunner();
  const need = () => { if (!file) { setMsg("⚠ Choose an image first."); return true; } return false; };
  const preset = imgEd.RESIZE_PRESETS.find((p) => p.id === resize);

  return (
    <div className="feat-panel">
      <h3>Image editor — free</h3>
      <p className="muted">Crop, resize presets, filters, compress to a target size, favicons and collages.</p>
      <label className="feat-file">
        <input type="file" accept="image/*,.heic,.heif" hidden onChange={(e) => setFile(e.target.files?.[0] || null)} />
        {file ? `🖼 ${file.name} (${kb(file.size)})` : "Choose an image"}
      </label>
      <div className="feat-grid">
        <label>Crop aspect
          <select value={crop} onChange={(e) => setCrop(e.target.value)}>
            {imgEd.CROP_PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
          </select></label>
        <label>Resize preset
          <select value={resize} onChange={(e) => setResize(e.target.value)}>
            <option value="">Original size</option>
            {imgEd.RESIZE_PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label} — {p.width}×{p.height}</option>)}
          </select></label>
        <label>Brightness {filter.brightness}
          <input type="range" min="-100" max="100" value={filter.brightness}
            onChange={(e) => setFilter({ ...filter, brightness: +e.target.value })} /></label>
        <label>Contrast {filter.contrast}
          <input type="range" min="-100" max="100" value={filter.contrast}
            onChange={(e) => setFilter({ ...filter, contrast: +e.target.value })} /></label>
        <label className="feat-check"><input type="checkbox" checked={filter.grayscale}
          onChange={(e) => setFilter({ ...filter, grayscale: e.target.checked })} /> Grayscale</label>
        <label className="feat-check"><input type="checkbox" checked={filter.sepia}
          onChange={(e) => setFilter({ ...filter, sepia: e.target.checked })} /> Sepia</label>
        <button className="btn btn-primary" disabled={busy} onClick={() => !need() && run(() =>
          imgEd.editImage(file, { cropAspect: crop === "free" ? undefined : crop,
            resize: preset ? { w: preset.width, h: preset.height } : undefined, filter }), "image-edit")}>
          Apply &amp; download JPG</button>
      </div>
      <div className="feat-grid">
        <label>Compress to under (KB)
          <input type="number" min="5" value={targetKB} onChange={(e) => setTargetKB(+e.target.value)} /></label>
        <button className="btn btn-ghost" disabled={busy} onClick={() => !need() && run(async () => {
          const r = await imgEd.compressToTarget(file, { targetKB });
          return r.withinTarget ? r : { ...r, name: r.name };
        }, "image-compress")}>Compress to {targetKB} KB</button>
        <button className="btn btn-ghost" disabled={busy} onClick={() => !need() && run(() =>
          imgEd.faviconPack(file), "favicon")}>Favicon pack (ICO + PNGs ZIP)</button>
      </div>
      <div className="feat-grid">
        <label className="feat-file">
          <input type="file" accept="image/*" multiple hidden
            onChange={(e) => setFiles([...e.target.files].slice(0, 4))} />
          {files.length ? `${files.length} images for collage` : "Choose 2–4 images for a collage"}
        </label>
        <button className="btn btn-ghost" disabled={busy || files.length < 2} onClick={() => run(() =>
          imgEd.collageImages(files, {}), "collage")}>Make collage</button>
      </div>
      {msg && <p className="notice" role="status">{msg}</p>}
    </div>
  );
}

/* ---------------- Utilities ---------------- */
export function Utilities() {
  const [tool, setTool] = useState("qr");
  const [qrText, setQrText] = useState("https://converthive-web.vercel.app");
  const [qrSvg, setQrSvg] = useState("");
  const [unit, setUnit] = useState({ cat: "length", from: "km", to: "mi", value: 1 });
  const [cur, setCur] = useState({ from: "USD", to: "PKR", amount: 100, rates: null, live: false, date: util.RATES_DATE });
  const [pw, setPw] = useState("");
  const [text, setText] = useState("");
  const [json, setJson] = useState('{"hello":"ConvertHive"}');
  const [b64, setB64] = useState("");
  const [colour, setColour] = useState("#5B3DF0");
  const [err, setErr] = useState("");
  const guard = (fn) => { try { setErr(""); return fn(); } catch (e) { setErr(e.message); return null; } };

  useEffect(() => { guard(() => setQrSvg(util.qrSvg(qrText || " ", { scale: 6 }))); }, [qrText]);
  useEffect(() => { util.fetchLiveRates().then((r) => setCur((c) => ({ ...c, rates: r.rates, live: r.live, date: r.date }))).catch(() => {}); }, []);

  const cats = Object.entries(util.UNIT_CATEGORIES);
  const unitsOf = (cat) => Object.entries(util.UNIT_CATEGORIES[cat].units);
  const wc = util.wordCount(text);
  const parsedColour = guard(() => util.parseColour(colour));
  const tools = [["qr","QR code"],["units","Units"],["currency","Currency"],["password","Password"],
    ["words","Word counter"],["json","JSON"],["base64","Base64"],["colour","Colour"]];

  return (
    <div className="feat-panel">
      <h3>Everyday utilities — free</h3>
      <div className="chips">
        {tools.map(([id, label]) => (
          <button key={id} className={tool === id ? "chip active" : "chip"} onClick={() => setTool(id)}>{label}</button>
        ))}
      </div>
      {err && <p className="error" role="alert">{err}</p>}

      {tool === "qr" && (<div className="feat-grid">
        <label>Text or URL<input value={qrText} onChange={(e) => setQrText(e.target.value)} /></label>
        {qrSvg && <div className="qr-box" dangerouslySetInnerHTML={{ __html: qrSvg }} />}
        <button className="btn btn-primary" onClick={() => downloadResult({
          name: "converthive-qr.svg", blob: new Blob([qrSvg], { type: "image/svg+xml" }) })}>Download QR (SVG)</button>
      </div>)}

      {tool === "units" && (<div className="feat-grid">
        <label>Category<select value={unit.cat} onChange={(e) => {
          const cat = e.target.value, keys = Object.keys(util.UNIT_CATEGORIES[cat].units);
          setUnit({ cat, from: keys[0], to: keys[1] || keys[0], value: unit.value }); }}>
          {cats.map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></label>
        <label>Value<input type="number" value={unit.value} onChange={(e) => setUnit({ ...unit, value: +e.target.value })} /></label>
        <label>From<select value={unit.from} onChange={(e) => setUnit({ ...unit, from: e.target.value })}>
          {unitsOf(unit.cat).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></label>
        <label>To<select value={unit.to} onChange={(e) => setUnit({ ...unit, to: e.target.value })}>
          {unitsOf(unit.cat).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></label>
        <p className="feat-result">{unit.value} {unit.from} = <strong>
          {guard(() => util.convertUnit(unit.value, unit.from, unit.to, unit.cat))?.toLocaleString(undefined, { maximumFractionDigits: 6 })} {unit.to}</strong></p>
      </div>)}

      {tool === "currency" && (<div className="feat-grid">
        <label>Amount<input type="number" value={cur.amount} onChange={(e) => setCur({ ...cur, amount: +e.target.value })} /></label>
        <label>From<select value={cur.from} onChange={(e) => setCur({ ...cur, from: e.target.value })}>
          {Object.keys(util.CURRENCY_RATES).map((k) => <option key={k}>{k}</option>)}</select></label>
        <label>To<select value={cur.to} onChange={(e) => setCur({ ...cur, to: e.target.value })}>
          {Object.keys(util.CURRENCY_RATES).map((k) => <option key={k}>{k}</option>)}</select></label>
        <p className="feat-result">{cur.amount} {cur.from} = <strong>
          {guard(() => util.convertCurrency(cur.amount, cur.from, cur.to, cur.rates || undefined))?.toLocaleString(undefined, { maximumFractionDigits: 2 })} {cur.to}</strong></p>
        <p className="muted">{cur.live ? `Live rates · ${cur.date}` : `Approximate offline rates · ${cur.date}`}</p>
      </div>)}

      {tool === "password" && (<div className="feat-grid">
        <button className="btn btn-primary" onClick={() => setPw(util.generatePassword({ length: 20 }))}>Generate strong password</button>
        {pw && <><p className="feat-result"><code>{pw}</code></p>
          <p className="muted">Strength: {util.passwordStrength(pw).label} · generated on your device, never sent anywhere.</p>
          <button className="btn btn-ghost" onClick={() => navigator.clipboard?.writeText(pw)}>Copy</button></>}
      </div>)}

      {tool === "words" && (<div className="feat-grid">
        <label>Your text<textarea rows={6} value={text} onChange={(e) => setText(e.target.value)} /></label>
        <p className="feat-result">{wc.words} words · {wc.chars} characters · {wc.sentences} sentences ·
          {wc.paragraphs} paragraphs · {wc.readingMinutes} min read</p>
      </div>)}

      {tool === "json" && (<div className="feat-grid">
        <label>JSON<textarea rows={8} value={json} onChange={(e) => setJson(e.target.value)} /></label>
        <div className="actions">
          <button className="btn btn-ghost" onClick={() => { const r = util.formatJson(json); r.ok ? setJson(r.output) : setErr(r.error); }}>Format</button>
          <button className="btn btn-ghost" onClick={() => { const r = util.minifyJson(json); r.ok ? setJson(r.output) : setErr(r.error); }}>Minify</button>
          <button className="btn btn-ghost" onClick={() => { const r = util.validateJson(json); setErr(r.ok ? "" : r.error); if (r.ok) alert("Valid JSON ✓"); }}>Validate</button>
        </div>
      </div>)}

      {tool === "base64" && (<div className="feat-grid">
        <label>Text<textarea rows={5} value={b64} onChange={(e) => setB64(e.target.value)} /></label>
        <div className="actions">
          <button className="btn btn-ghost" onClick={() => guard(() => setB64(util.base64Encode(b64)))}>Encode</button>
          <button className="btn btn-ghost" onClick={() => guard(() => setB64(util.base64Decode(b64)))}>Decode</button>
        </div>
      </div>)}

      {tool === "colour" && (<div className="feat-grid">
        <label>Colour<input type="color" value={/^#[0-9a-f]{6}$/i.test(colour) ? colour : "#5B3DF0"}
          onChange={(e) => setColour(e.target.value)} /></label>
        <label>HEX / RGB / HSL<input value={colour} onChange={(e) => setColour(e.target.value)} /></label>
        {parsedColour && <p className="feat-result">
          <span className="swatch" style={{ background: parsedColour.hex }} />
          {parsedColour.hex} · rgb({parsedColour.rgb.r}, {parsedColour.rgb.g}, {parsedColour.rgb.b}) ·
          hsl({parsedColour.hsl.h}, {parsedColour.hsl.s}%, {parsedColour.hsl.l}%)</p>}
      </div>)}
    </div>
  );
}

/* ---------------- Account + API ---------------- */
export function AccountPanel({ history = [], onImportHistory }) {
  const [account, setAccount] = useState(null);
  const [form, setForm] = useState({ name: "", email: "" });
  const [keys, setKeys] = useState([]);
  const [usage, setUsage] = useState(null);
  const [msg, setMsg] = useState("");
  const [share, setShare] = useState({ from: "DOCX", to: "PDF" });

  const refresh = () => { setAccount(acct.loadAccount()); setKeys(acct.loadApiKeys()); setUsage(acct.loadUsage()); };
  useEffect(refresh, []);

  return (
    <div className="feat-panel">
      <h3>Your account — free, local-first</h3>
      <p className="muted">Saved on this device only. True cloud sync needs a backend account service,
        which we will not fake — export/import moves your history between devices today.</p>
      {account ? (
        <div className="feat-grid">
          <p className="feat-result">👋 {account.name} · {account.email}</p>
          <button className="btn btn-ghost" onClick={() => { acct.clearAccount(); refresh(); }}>Sign out (this device)</button>
        </div>
      ) : (
        <div className="feat-grid">
          <label>Name<input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
          <label>Email<input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></label>
          <button className="btn btn-primary" disabled={!form.name || !form.email.includes("@")}
            onClick={() => { acct.saveAccount(form); refresh(); setMsg("Account saved on this device."); }}>
            Create free account</button>
        </div>
      )}

      <h4>History export / import</h4>
      <div className="actions">
        <button className="btn btn-ghost" onClick={() => downloadResult({
          name: "converthive-history.json",
          blob: new Blob([acct.exportHistory(history)], { type: "application/json" }) })}>Export history JSON</button>
        <label className="btn btn-ghost">Import
          <input type="file" accept=".json" hidden onChange={async (e) => {
            const f = e.target.files?.[0]; if (!f) return;
            try { const h = acct.importHistory(await f.text()); onImportHistory?.(h); setMsg(`Imported ${h.length} history entries.`); }
            catch (err) { setMsg(`⚠ ${err.message}`); }
          }} /></label>
      </div>

      <h4>Share a conversion link</h4>
      <div className="feat-grid">
        <label>From<input value={share.from} onChange={(e) => setShare({ ...share, from: e.target.value.toUpperCase() })} /></label>
        <label>To<input value={share.to} onChange={(e) => setShare({ ...share, to: e.target.value.toUpperCase() })} /></label>
        <button className="btn btn-ghost" onClick={() => {
          const link = acct.shareLink(share, window.location.origin + "/");
          navigator.clipboard?.writeText(link); setMsg(`Copied: ${link}`); }}>Copy share link</button>
      </div>

      <h4>Developer API</h4>
      <p className="muted">Free API at <code>/api/convert</code> — see <a href="/api-docs">API docs</a>.
        Keys are generated and stored on this device and format-checked by the API;
        server-side key registration comes with the backend phase.</p>
      <div className="actions">
        <button className="btn btn-primary" onClick={() => { acct.saveApiKey(acct.generateApiKey()); refresh(); }}>
          Generate API key</button>
      </div>
      {keys.map((k) => (
        <p key={k.key} className="feat-result"><code>{k.key}</code>{" "}
          <button className="link-btn" onClick={() => navigator.clipboard?.writeText(k.key)}>Copy</button>{" "}
          <button className="link-btn" onClick={() => { acct.revokeApiKey(k.key); refresh(); }}>Revoke</button></p>
      ))}
      {usage && <p className="muted">Usage on this device: {JSON.stringify(usage)}</p>}
      {msg && <p className="notice" role="status">{msg}</p>}
    </div>
  );
}

export function InstallPrompt() {
  const [prompt, setPrompt] = useState(null);
  useEffect(() => {
    const handler = (e) => { e.preventDefault(); setPrompt(e); };
    window.addEventListener("beforeinstallprompt", handler);
    return () => window.removeEventListener("beforeinstallprompt", handler);
  }, []);
  if (!prompt) return null;
  return (
    <div className="notice install-bar">
      Install ConvertHive as an app — free, works offline.
      <button className="btn btn-primary btn-small" onClick={async () => { prompt.prompt(); await prompt.userChoice; setPrompt(null); }}>
        Install</button>
    </div>
  );
}
