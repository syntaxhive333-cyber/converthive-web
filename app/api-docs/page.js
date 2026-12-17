import Link from "next/link";
import { getApiDocs } from "../../lib/server-convert.js";
import { SITE_URL } from "../../lib/seo.js";

// Developer documentation for POST /api/convert. Content is rendered from
// getApiDocs() — the same object GET /api/convert returns as JSON — so the
// page and the API can never drift apart.

export const metadata = {
  title: "ConvertHive API — Free File Conversion API Docs",
  description:
    "Convert documents and data files with the free ConvertHive API: POST /api/convert with a file or JSON text, get the converted file back. No sign-up required.",
  alternates: { canonical: `${SITE_URL}/api-docs` },
  openGraph: {
    title: "ConvertHive API Documentation",
    description:
      "Free server-side conversion for DOCX, PDF text, XLSX, CSV, JSON and more. Anonymous use, optional API key.",
    url: `${SITE_URL}/api-docs`,
    siteName: "ConvertHive",
    type: "website",
  },
};

const styles = {
  page: {
    minHeight: "100vh",
    background: "#F4F5F8",
    color: "#12141D",
    fontFamily: "Manrope, ui-sans-serif, system-ui, sans-serif",
  },
  container: { maxWidth: 880, margin: "0 auto", padding: "0 20px 72px" },
  header: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 16,
    padding: "20px 0",
  },
  brand: {
    display: "inline-flex",
    alignItems: "center",
    gap: 10,
    textDecoration: "none",
    color: "#12141D",
    fontFamily: "Sora, Manrope, sans-serif",
    fontWeight: 800,
    fontSize: 19,
  },
  logo: {
    width: 38,
    height: 38,
    borderRadius: 11,
    background: "linear-gradient(135deg, #5B3DF0, #FFB020)",
    color: "#FFFFFF",
    display: "grid",
    placeItems: "center",
    fontSize: 14,
    letterSpacing: 0.5,
  },
  navLink: { color: "#5B3DF0", fontWeight: 800, textDecoration: "none", fontSize: 15 },
  eyebrow: {
    textTransform: "uppercase",
    letterSpacing: "0.14em",
    fontSize: 12,
    fontWeight: 800,
    color: "#5B3DF0",
    margin: "28px 0 12px",
  },
  h1: {
    fontFamily: "Sora, Manrope, sans-serif",
    fontSize: "clamp(2rem, 5vw, 2.8rem)",
    lineHeight: 1.1,
    letterSpacing: "-0.02em",
    margin: "0 0 16px",
  },
  lead: { fontSize: 17.5, lineHeight: 1.65, color: "#3D4257", margin: "0 0 28px" },
  h2: {
    fontFamily: "Sora, Manrope, sans-serif",
    fontSize: 23,
    letterSpacing: "-0.01em",
    margin: "42px 0 14px",
  },
  p: { lineHeight: 1.65, color: "#3D4257", margin: "0 0 14px" },
  card: {
    background: "#FFFFFF",
    border: "1px solid #E2E5EE",
    borderRadius: 18,
    padding: "20px 22px",
    marginBottom: 16,
  },
  code: {
    background: "#12141D",
    color: "#F4F5F8",
    borderRadius: 14,
    padding: "16px 18px",
    overflowX: "auto",
    fontFamily: "'JetBrains Mono', ui-monospace, monospace",
    fontSize: 13.5,
    lineHeight: 1.6,
    whiteSpace: "pre",
    margin: "0 0 16px",
  },
  inlineCode: {
    fontFamily: "'JetBrains Mono', ui-monospace, monospace",
    fontSize: "0.92em",
    background: "#ECEEF4",
    padding: "2px 7px",
    borderRadius: 7,
    color: "#12141D",
  },
  tableWrap: { overflowX: "auto", border: "1px solid #E2E5EE", borderRadius: 18, background: "#FFFFFF" },
  table: { width: "100%", borderCollapse: "collapse", fontSize: 14.5 },
  th: {
    textAlign: "left",
    padding: "13px 18px",
    borderBottom: "1px solid #E2E5EE",
    fontFamily: "Sora, Manrope, sans-serif",
    fontSize: 13,
    textTransform: "uppercase",
    letterSpacing: "0.06em",
    color: "#5B6172",
  },
  td: { padding: "11px 18px", borderBottom: "1px solid #ECEEF4", verticalAlign: "top", lineHeight: 1.55 },
  badge: {
    fontWeight: 800,
    fontSize: 12.5,
    letterSpacing: "0.04em",
    padding: "4px 10px",
    borderRadius: 8,
    background: "#EFEAFF",
    color: "#5B3DF0",
    whiteSpace: "nowrap",
  },
  callout: {
    background: "#FFF3DA",
    border: "1px solid #FFB020",
    borderRadius: 18,
    padding: "18px 22px",
    lineHeight: 1.65,
    color: "#3D4257",
    marginBottom: 16,
  },
  footer: {
    marginTop: 56,
    paddingTop: 24,
    borderTop: "1px solid #E2E5EE",
    color: "#5B6172",
    fontSize: 14.5,
    display: "flex",
    flexWrap: "wrap",
    gap: "10px 24px",
    justifyContent: "space-between",
  },
};

export default function ApiDocsPage() {
  const docs = getApiDocs();
  const supported = Object.entries(docs.supportedConversions);

  return (
    <div style={styles.page}>
      <div style={styles.container}>
        <header style={styles.header}>
          <Link href="/" style={styles.brand}>
            <span style={styles.logo}>CH</span>
            ConvertHive
          </Link>
          <nav style={{ display: "flex", gap: 20 }}>
            <Link href="/" style={styles.navLink}>Converter</Link>
            <Link href="/app" style={styles.navLink}>iPhone app</Link>
          </nav>
        </header>

        <p style={styles.eyebrow}>Developer API · free</p>
        <h1 style={styles.h1}>ConvertHive Conversion API</h1>
        <p style={styles.lead}>{docs.description}</p>

        <div style={styles.card}>
          <p style={{ ...styles.p, margin: 0 }}>
            <strong>Endpoint:</strong>{" "}
            <code style={styles.inlineCode}>POST {docs.endpoint}</code>
            <br />
            <strong>Docs as JSON:</strong>{" "}
            <code style={styles.inlineCode}>GET {docs.endpoint}</code>
            <br />
            <strong>Max file size:</strong>{" "}
            {(docs.limits.maxFileBytes / 1_000_000).toFixed(1)} MB per request.{" "}
            {docs.limits.note}
          </p>
        </div>

        <h2 style={styles.h2}>Convert a file (multipart)</h2>
        <p style={styles.p}>
          Send the file and a target format. The filename extension decides the
          input format, and the converted file comes back as the response body
          with a <code style={styles.inlineCode}>Content-Disposition: attachment</code>{" "}
          header.
        </p>
        <pre style={styles.code}>{docs.usage.multipart.curl}</pre>

        <h2 style={styles.h2}>Convert text (JSON)</h2>
        <p style={styles.p}>
          For text formats you can skip the upload and post JSON instead:{" "}
          <code style={styles.inlineCode}>{"{text, from, to}"}</code>.{" "}
          {docs.usage.json.note}
        </p>
        <pre style={styles.code}>{docs.usage.json.curl}</pre>

        <h2 style={styles.h2}>Authentication &amp; API keys</h2>
        <p style={styles.p}>
          No account is required — anonymous use is free. If you send an{" "}
          <code style={styles.inlineCode}>x-api-key</code> header it must be in
          the <code style={styles.inlineCode}>ch_live_</code> + 32 hex
          characters format, or the request is rejected with{" "}
          <code style={styles.inlineCode}>401 invalid_api_key</code>.
        </p>
        <div style={styles.callout}>
          <strong>Generating a key:</strong> keys are created locally in your
          browser on the{" "}
          <Link href="/" style={styles.navLink}>ConvertHive home page</Link>{" "}
          (account section) and stored only on your device. They are not
          registered on our server yet, so today a key identifies its format
          only — it does not unlock higher limits, and losing it loses nothing.
          We will say so here if that changes.
        </div>

        <h2 style={styles.h2}>Supported server conversions</h2>
        <p style={styles.p}>
          Document output is text-faithful — headings, paragraphs and tables as
          text in a clean layout — not pixel-exact reproduction of the original
          design.
        </p>
        <div style={styles.tableWrap}>
          <table style={styles.table}>
            <thead>
              <tr>
                <th style={styles.th}>Input</th>
                <th style={styles.th}>Outputs</th>
              </tr>
            </thead>
            <tbody>
              {supported.map(([from, outputs]) => (
                <tr key={from}>
                  <td style={styles.td}>
                    <span style={styles.badge}>{from.toUpperCase()}</span>
                  </td>
                  <td style={styles.td}>
                    {outputs.map((output) => output.toUpperCase()).join(", ")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <h2 style={styles.h2}>What the API does not do (yet)</h2>
        <div style={styles.card}>
          <p style={styles.p}>
            <strong>Needs a worker (422 <code style={styles.inlineCode}>needs_worker</code>):</strong>{" "}
            {docs.notOnServer.needs_worker}
          </p>
          <p style={{ ...styles.p, margin: 0 }}>
            <strong>Browser only (422 <code style={styles.inlineCode}>browser_only</code>):</strong>{" "}
            {docs.notOnServer.browser_only}
          </p>
        </div>

        <h2 style={styles.h2}>Errors</h2>
        <div style={styles.tableWrap}>
          <table style={styles.table}>
            <thead>
              <tr>
                <th style={styles.th}>Status</th>
                <th style={styles.th}>Error</th>
                <th style={styles.th}>When</th>
              </tr>
            </thead>
            <tbody>
              {docs.errors.map((entry) => (
                <tr key={entry.error}>
                  <td style={styles.td}>{entry.status}</td>
                  <td style={styles.td}>
                    <code style={styles.inlineCode}>{entry.error}</code>
                  </td>
                  <td style={styles.td}>{entry.when}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p style={{ ...styles.p, marginTop: 16 }}>
          Every error response is JSON:{" "}
          <code style={styles.inlineCode}>
            {"{ok: false, error, message, …}"}
          </code>{" "}
          with a human-readable message and, where relevant, a link to the
          free in-browser alternative. {docs.usage.success}
        </p>

        <footer style={styles.footer}>
          <span>
            ConvertHive by{" "}
            <a href="https://www.syntaxhive.site/" style={styles.navLink}>
              Syntax Hive
            </a>{" "}
            — every conversion free.
          </span>
          <span>
            <Link href="/" style={styles.navLink}>All tools</Link>
            {" · "}
            <Link href="/word-to-pdf" style={styles.navLink}>Word to PDF</Link>
          </span>
        </footer>
      </div>
    </div>
  );
}
