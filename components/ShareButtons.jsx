"use client";

import { useState } from "react";

// Share buttons for SEO landing pages: X, Facebook, WhatsApp and copy link.
// Uses the page's canonical URL (passed in) so shares always point at the
// clean landing URL, not a URL with tracking parameters.

const buttonStyle = {
  display: "inline-flex",
  alignItems: "center",
  gap: 8,
  padding: "10px 16px",
  borderRadius: 999,
  border: "1px solid #E2E5EE",
  background: "#FFFFFF",
  color: "#12141D",
  fontFamily: "Manrope, ui-sans-serif, system-ui, sans-serif",
  fontWeight: 700,
  fontSize: 14,
  textDecoration: "none",
  cursor: "pointer",
};

export default function ShareButtons({ url, title }) {
  const [copied, setCopied] = useState(false);
  const text = encodeURIComponent(title || "ConvertHive — free file converter");
  const link = encodeURIComponent(url);

  const targets = [
    { label: "Share on X", href: `https://twitter.com/intent/tweet?text=${text}&url=${link}` },
    { label: "Facebook", href: `https://www.facebook.com/sharer/sharer.php?u=${link}` },
    { label: "WhatsApp", href: `https://wa.me/?text=${text}%20${link}` },
  ];

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard unavailable (permissions/insecure context): fall back to a
      // prompt-free selection trick is overkill — show the URL to copy.
      window.prompt("Copy this link:", url);
    }
  }

  return (
    <div
      aria-label="Share this tool"
      style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center" }}
    >
      <span style={{ fontWeight: 800, fontSize: 14, color: "#5B6172" }}>Share:</span>
      {targets.map((target) => (
        <a
          key={target.label}
          href={target.href}
          target="_blank"
          rel="noopener noreferrer"
          style={buttonStyle}
        >
          {target.label}
        </a>
      ))}
      <button type="button" onClick={copyLink} style={buttonStyle}>
        {copied ? "Link copied ✓" : "Copy link"}
      </button>
    </div>
  );
}
