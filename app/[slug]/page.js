import Link from "next/link";
import { notFound } from "next/navigation";
import ShareButtons from "../../components/ShareButtons.jsx";
import {
  LANDING_PAGES,
  converterDeepLink,
  getLandingPage,
  landingUrl,
} from "../../lib/seo.js";

// SEO landing pages (word-to-pdf, heic-to-jpg, …) generated from
// lib/seo.js. Unknown slugs 404 via notFound().

export function generateStaticParams() {
  return LANDING_PAGES.map((page) => ({ slug: page.slug }));
}

export async function generateMetadata({ params }) {
  const { slug } = await params;
  const page = getLandingPage(slug);
  if (!page) return {};
  const url = landingUrl(page.slug);
  return {
    title: page.title,
    description: page.description,
    alternates: { canonical: url },
    openGraph: {
      title: page.title,
      description: page.description,
      url,
      siteName: "ConvertHive",
      type: "website",
    },
    twitter: {
      card: "summary",
      title: page.title,
      description: page.description,
    },
  };
}

// Approved design tokens: Mist bg, violet, amber, ink; Sora headings,
// Manrope body (fonts loaded in app/layout.js). Inline styles keep this
// page independent of globals.css, which the main app owns.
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
    fontSize: "clamp(2rem, 5vw, 3rem)",
    lineHeight: 1.08,
    letterSpacing: "-0.02em",
    margin: "0 0 18px",
  },
  intro: { fontSize: 17.5, lineHeight: 1.65, color: "#3D4257", margin: "0 0 28px" },
  route: { display: "flex", alignItems: "center", gap: 8, marginBottom: 22 },
  badge: {
    fontWeight: 800,
    fontSize: 13,
    letterSpacing: "0.04em",
    padding: "6px 12px",
    borderRadius: 9,
    background: "#ECEEF4",
    color: "#12141D",
  },
  badgeTo: { background: "#EFEAFF", color: "#5B3DF0" },
  ctaRow: { display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center", marginBottom: 36 },
  cta: {
    display: "inline-flex",
    alignItems: "center",
    gap: 8,
    background: "#5B3DF0",
    color: "#FFFFFF",
    fontWeight: 800,
    fontSize: 16,
    padding: "15px 28px",
    borderRadius: 14,
    textDecoration: "none",
    boxShadow: "0 12px 26px rgba(91, 61, 240, 0.32)",
  },
  ctaNote: { color: "#5B6172", fontWeight: 600, fontSize: 14.5 },
  h2: {
    fontFamily: "Sora, Manrope, sans-serif",
    fontSize: 24,
    letterSpacing: "-0.01em",
    margin: "44px 0 16px",
  },
  steps: {
    listStyle: "none",
    padding: 0,
    margin: 0,
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
    gap: 14,
  },
  step: {
    background: "#FFFFFF",
    border: "1px solid #E2E5EE",
    borderRadius: 18,
    padding: 20,
    lineHeight: 1.55,
    color: "#3D4257",
  },
  stepNumber: {
    display: "grid",
    placeItems: "center",
    width: 30,
    height: 30,
    borderRadius: "50%",
    background: "#FFB020",
    color: "#231A00",
    fontWeight: 800,
    marginBottom: 12,
  },
  faq: {
    background: "#FFFFFF",
    border: "1px solid #E2E5EE",
    borderRadius: 18,
    padding: "6px 22px",
  },
  faqItem: { padding: "16px 0", borderBottom: "1px solid #ECEEF4" },
  faqQ: { fontWeight: 800, fontSize: 16.5, margin: "0 0 6px" },
  faqA: { margin: 0, color: "#3D4257", lineHeight: 1.6 },
  relatedGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
    gap: 14,
  },
  relatedCard: {
    background: "#FFFFFF",
    border: "1px solid #E2E5EE",
    borderTop: "3px solid #5B3DF0",
    borderRadius: 18,
    padding: 20,
    textDecoration: "none",
    color: "#12141D",
    display: "flex",
    flexDirection: "column",
    gap: 6,
  },
  relatedTitle: { fontFamily: "Sora, Manrope, sans-serif", fontWeight: 800, fontSize: 16.5 },
  relatedNote: { color: "#5B6172", fontSize: 14, lineHeight: 1.5 },
  share: { marginTop: 44 },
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

export default async function LandingPage({ params }) {
  const { slug } = await params;
  const page = getLandingPage(slug);
  if (!page) notFound();

  const related = page.related
    .map((relatedSlug) => getLandingPage(relatedSlug))
    .filter(Boolean);
  const url = landingUrl(page.slug);

  const faqJsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: page.faqs.map((faq) => ({
      "@type": "Question",
      name: faq.q,
      acceptedAnswer: { "@type": "Answer", text: faq.a },
    })),
  };

  return (
    <div style={styles.page}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(faqJsonLd).replace(/</g, "\\u003c"),
        }}
      />
      <div style={styles.container}>
        <header style={styles.header}>
          <Link href="/" style={styles.brand}>
            <span style={styles.logo}>CH</span>
            ConvertHive
          </Link>
          <nav style={{ display: "flex", gap: 20 }}>
            <Link href="/api-docs" style={styles.navLink}>API</Link>
            <Link href="/app" style={styles.navLink}>iPhone app</Link>
          </nav>
        </header>

        <p style={styles.eyebrow}>Free online converter · by Syntax Hive</p>
        <h1 style={styles.h1}>{page.h1}</h1>
        <div style={styles.route} aria-label={`Convert ${page.from} to ${page.to}`}>
          <span style={styles.badge}>{page.from}</span>
          <span aria-hidden="true" style={{ color: "#5B6172", fontWeight: 800 }}>→</span>
          <span style={{ ...styles.badge, ...styles.badgeTo }}>{page.to}</span>
        </div>
        <p style={styles.intro}>{page.intro}</p>

        <div style={styles.ctaRow}>
          <Link href={converterDeepLink(page)} style={styles.cta}>
            Convert {page.from} to {page.to} — free
          </Link>
          <span style={styles.ctaNote}>
            No sign-up · no watermark · files stay on your device
          </span>
        </div>

        <h2 style={styles.h2}>How it works</h2>
        <ol style={styles.steps}>
          {page.steps.map((step, index) => (
            <li key={step} style={styles.step}>
              <span style={styles.stepNumber}>{index + 1}</span>
              {step}
            </li>
          ))}
        </ol>

        <h2 style={styles.h2}>Frequently asked questions</h2>
        <div style={styles.faq}>
          {page.faqs.map((faq, index) => (
            <div
              key={faq.q}
              style={
                index === page.faqs.length - 1
                  ? { ...styles.faqItem, borderBottom: "none" }
                  : styles.faqItem
              }
            >
              <h3 style={styles.faqQ}>{faq.q}</h3>
              <p style={styles.faqA}>{faq.a}</p>
            </div>
          ))}
        </div>

        <h2 style={styles.h2}>Related tools</h2>
        <div style={styles.relatedGrid}>
          {related.map((tool) => (
            <Link key={tool.slug} href={`/${tool.slug}`} style={styles.relatedCard}>
              <span style={styles.relatedTitle}>{tool.h1}</span>
              <span style={styles.relatedNote}>
                {tool.from} → {tool.to}, free in your browser.
              </span>
            </Link>
          ))}
        </div>

        <div style={styles.share}>
          <ShareButtons url={url} title={`${page.h1} — free with ConvertHive`} />
        </div>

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
            <Link href="/api-docs" style={styles.navLink}>Developer API</Link>
          </span>
        </footer>
      </div>
    </div>
  );
}
