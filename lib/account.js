// ConvertHive local-first account, history, share-link and API-key helpers.
//
// HONEST SCOPE: there is no ConvertHive account backend yet. Everything here
// is stored in the browser's localStorage on this device only — no cloud
// sync, no cross-device account, and API keys generated here are NOT
// registered on any server (the /api/convert endpoint only format-checks a
// key; see lib/server-convert.js). If a real backend is added later, these
// helpers are the seam to swap storage for API calls.
//
// Every function is Node-safe: with no localStorage (SSR, tests) reads return
// empty defaults and writes are best-effort no-ops that still return the
// normalised value, so callers never need environment checks.

const ACCOUNT_KEY = "converthive:account";
const HISTORY_KEY = "converthive:history";
const API_KEYS_KEY = "converthive:api-keys";
const USAGE_KEY = "converthive:usage";

export const API_KEY_PATTERN = /^ch_live_[0-9a-f]{32}$/;

function storage() {
  try {
    if (typeof localStorage === "undefined") return null;
    // Touch it: some browsers expose localStorage but throw on access
    // (private mode, blocked cookies).
    const probe = "__converthive_probe__";
    localStorage.setItem(probe, "1");
    localStorage.removeItem(probe);
    return localStorage;
  } catch {
    return null;
  }
}

function readJson(key, fallback) {
  const store = storage();
  if (!store) return fallback;
  try {
    const raw = store.getItem(key);
    if (!raw) return fallback;
    const value = JSON.parse(raw);
    return value ?? fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key, value) {
  const store = storage();
  if (!store) return false;
  try {
    store.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false; // quota / private mode — local-first is best-effort
  }
}

function removeKey(key) {
  const store = storage();
  if (!store) return false;
  try {
    store.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

/* ---------------- Account (local profile) ---------------- */

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function normaliseAccount(input) {
  if (!input || typeof input !== "object") return null;
  const name = typeof input.name === "string" ? input.name.trim().slice(0, 80) : "";
  const email = typeof input.email === "string" ? input.email.trim().toLowerCase().slice(0, 254) : "";
  if (!name && !email) return null;
  if (email && !EMAIL_PATTERN.test(email)) return null;
  const createdAt =
    typeof input.createdAt === "string" && !Number.isNaN(Date.parse(input.createdAt))
      ? input.createdAt
      : new Date().toISOString();
  return { name, email, createdAt };
}

/** @returns {{name: string, email: string, createdAt: string} | null} */
export function loadAccount() {
  return normaliseAccount(readJson(ACCOUNT_KEY, null));
}

/**
 * Save the local profile. Preserves the original createdAt when updating.
 * Throws on an invalid email so the UI can show a real error.
 * @returns the saved account object (persisted only when storage exists)
 */
export function saveAccount(input) {
  if (input?.email && !EMAIL_PATTERN.test(String(input.email).trim())) {
    throw new Error("Please enter a valid email address.");
  }
  const existing = loadAccount();
  const account = normaliseAccount({
    ...input,
    createdAt: input?.createdAt || existing?.createdAt,
  });
  if (!account) throw new Error("Please enter a name or email.");
  writeJson(ACCOUNT_KEY, account);
  return account;
}

export function clearAccount() {
  return removeKey(ACCOUNT_KEY);
}

/* ---------------- Conversion history export / import ---------------- */

// History entries are intentionally flexible (the UI owns their shape), but
// each entry must be an object carrying at least one recognisable field.
const HISTORY_STRING_FIELDS = ["id", "name", "fileName", "from", "to", "status", "at", "createdAt"];
const HISTORY_NUMBER_FIELDS = ["size", "outputSize", "bytes"];

function normaliseHistoryEntry(entry) {
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) return null;
  const out = {};
  for (const field of HISTORY_STRING_FIELDS) {
    if (typeof entry[field] === "string" && entry[field].trim()) {
      out[field] = entry[field].trim().slice(0, 300);
    }
  }
  for (const field of HISTORY_NUMBER_FIELDS) {
    if (typeof entry[field] === "number" && Number.isFinite(entry[field]) && entry[field] >= 0) {
      out[field] = entry[field];
    }
  }
  const recognisable = out.name || out.fileName || out.from || out.to;
  return recognisable ? out : null;
}

export function loadHistory() {
  const raw = readJson(HISTORY_KEY, []);
  if (!Array.isArray(raw)) return [];
  return raw.map(normaliseHistoryEntry).filter(Boolean);
}

export function saveHistory(history) {
  const entries = (Array.isArray(history) ? history : [])
    .map(normaliseHistoryEntry)
    .filter(Boolean);
  writeJson(HISTORY_KEY, entries);
  return entries;
}

/**
 * Serialise history for backup/sharing. Pass an entries array, or omit it to
 * export whatever is stored locally. Returns a JSON string.
 */
export function exportHistory(history) {
  const entries = (Array.isArray(history) ? history : loadHistory())
    .map(normaliseHistoryEntry)
    .filter(Boolean);
  return JSON.stringify(
    {
      app: "converthive",
      kind: "conversion-history",
      version: 1,
      exportedAt: new Date().toISOString(),
      history: entries,
    },
    null,
    2
  );
}

/**
 * Validate and import a history export (JSON string, parsed object, or a bare
 * entries array). Invalid entries are dropped; a wholly invalid payload
 * throws. Valid entries are saved to local storage (best-effort) and returned.
 */
export function importHistory(json) {
  let data = json;
  if (typeof json === "string") {
    try {
      data = JSON.parse(json);
    } catch {
      throw new Error("That file is not valid JSON — please choose a ConvertHive history export.");
    }
  }
  const list = Array.isArray(data) ? data : data?.history;
  if (!Array.isArray(list)) {
    throw new Error("No conversion history found in that file.");
  }
  if (!Array.isArray(data) && data?.app && data.app !== "converthive") {
    throw new Error("That export belongs to a different app.");
  }
  const entries = list.map(normaliseHistoryEntry).filter(Boolean);
  if (list.length > 0 && entries.length === 0) {
    throw new Error("None of the entries in that file look like ConvertHive history.");
  }
  writeJson(HISTORY_KEY, entries);
  return entries;
}

/* ---------------- Share links ---------------- */

const FORMAT_PATTERN = /^[A-Za-z0-9][A-Za-z0-9 _-]{0,31}$/;

function cleanFormat(value) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return FORMAT_PATTERN.test(trimmed) ? trimmed : null;
}

/**
 * Build a converter deep link, e.g. shareLink({from: "DOCX", to: "PDF"})
 * -> "/?from=DOCX&to=PDF". Pass an absolute base to get a full URL.
 */
export function shareLink({ from, to } = {}, base = "/") {
  const params = new URLSearchParams();
  const cleanFrom = cleanFormat(from);
  const cleanTo = cleanFormat(to);
  if (cleanFrom) params.set("from", cleanFrom);
  if (cleanTo) params.set("to", cleanTo);
  const query = params.toString();
  if (!query) return base;
  const separator = base.includes("?") ? "&" : "?";
  return `${base}${separator}${query}`;
}

/**
 * Parse converter settings from a query string ("?from=DOCX&to=PDF"), a full
 * URL, a URL instance or URLSearchParams. Unknown/invalid values come back
 * as null so the UI can fall back to its defaults.
 * @returns {{from: string|null, to: string|null}}
 */
export function parseShareParams(search) {
  let params;
  try {
    if (search instanceof URLSearchParams) params = search;
    else if (search instanceof URL) params = search.searchParams;
    else if (typeof search === "string" && /^https?:\/\//i.test(search)) {
      params = new URL(search).searchParams;
    } else {
      // Accept "?from=…", "from=…" and path-plus-query "/?from=…".
      const raw = String(search ?? "");
      params = new URLSearchParams(raw.includes("?") ? raw.slice(raw.indexOf("?") + 1) : raw);
    }
  } catch {
    return { from: null, to: null };
  }
  return {
    from: cleanFormat(params.get("from")),
    to: cleanFormat(params.get("to")),
  };
}

/* ---------------- API keys (locally generated) ---------------- */

/**
 * Generate a key like "ch_live_" + 32 hex chars (128 bits) using the
 * platform CSPRNG. NOTE: keys are generated and stored only on this device;
 * they are not registered server-side, so treat them as identifiers, not
 * secrets that unlock anything yet.
 */
export function generateApiKey() {
  const bytes = new Uint8Array(16);
  const cryptoObj = globalThis.crypto;
  if (!cryptoObj?.getRandomValues) {
    throw new Error("Secure random generation is not available in this browser.");
  }
  cryptoObj.getRandomValues(bytes);
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `ch_live_${hex}`;
}

export function isValidApiKey(key) {
  return typeof key === "string" && API_KEY_PATTERN.test(key.trim());
}

function normaliseApiKeyEntry(entry) {
  const key = typeof entry === "string" ? entry : entry?.key;
  if (!isValidApiKey(key)) return null;
  return {
    key: key.trim(),
    label:
      typeof entry?.label === "string" && entry.label.trim()
        ? entry.label.trim().slice(0, 60)
        : "API key",
    createdAt:
      typeof entry?.createdAt === "string" && !Number.isNaN(Date.parse(entry.createdAt))
        ? entry.createdAt
        : new Date().toISOString(),
  };
}

/** @returns {Array<{key: string, label: string, createdAt: string}>} */
export function loadApiKeys() {
  const raw = readJson(API_KEYS_KEY, []);
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  return raw
    .map(normaliseApiKeyEntry)
    .filter((entry) => entry && !seen.has(entry.key) && seen.add(entry.key));
}

/**
 * Save a key. Accepts a key string, {key, label}, or nothing (generates a
 * fresh key). Returns the saved entry. Throws on a malformed key.
 */
export function saveApiKey(input, label) {
  const entry = normaliseApiKeyEntry(
    input == null
      ? { key: generateApiKey(), label }
      : typeof input === "string"
        ? { key: input, label }
        : { ...input, label: input.label ?? label }
  );
  if (!entry) {
    throw new Error("That API key is not in the expected ch_live_… format.");
  }
  const keys = loadApiKeys().filter((k) => k.key !== entry.key);
  keys.push(entry);
  writeJson(API_KEYS_KEY, keys);
  return entry;
}

/** Remove a key locally. Returns true if it was present. */
export function revokeApiKey(key) {
  const keys = loadApiKeys();
  const next = keys.filter((k) => k.key !== key);
  if (next.length === keys.length) return false;
  writeJson(API_KEYS_KEY, next);
  return true;
}

/* ---------------- Usage counters (local only) ---------------- */

function normaliseUsage(raw) {
  const byKind = {};
  if (raw && typeof raw === "object" && raw.byKind && typeof raw.byKind === "object") {
    for (const [kind, count] of Object.entries(raw.byKind)) {
      if (typeof count === "number" && Number.isFinite(count) && count > 0) {
        byKind[String(kind).slice(0, 40)] = Math.floor(count);
      }
    }
  }
  const total = Object.values(byKind).reduce((sum, n) => sum + n, 0);
  return {
    total,
    byKind,
    lastAt:
      typeof raw?.lastAt === "string" && !Number.isNaN(Date.parse(raw.lastAt))
        ? raw.lastAt
        : null,
  };
}

/** @returns {{total: number, byKind: Record<string, number>, lastAt: string|null}} */
export function loadUsage() {
  return normaliseUsage(readJson(USAGE_KEY, null));
}

/**
 * Increment a local counter, e.g. recordUsage("conversion") or
 * recordUsage("docx-to-pdf"). Returns the updated usage object. Counters
 * live only on this device; nothing is reported to a server.
 */
export function recordUsage(kind = "conversion", amount = 1) {
  const cleanKind =
    typeof kind === "string" && kind.trim() ? kind.trim().slice(0, 40) : "conversion";
  const step = Number.isFinite(amount) && amount > 0 ? Math.floor(amount) : 1;
  const usage = loadUsage();
  usage.byKind[cleanKind] = (usage.byKind[cleanKind] || 0) + step;
  usage.total += step;
  usage.lastAt = new Date().toISOString();
  writeJson(USAGE_KEY, usage);
  return usage;
}
