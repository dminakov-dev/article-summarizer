import "server-only";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import * as cheerio from "cheerio";

const FETCH_TIMEOUT_MS = 10_000;
const MAX_BODY_BYTES = 2 * 1024 * 1024; // ~2 MB
const MAX_TEXT_CHARS = 20_000;
const MAX_REDIRECTS = 5;
const USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36";

/** An error whose message is safe to show to the user, with an HTTP status. */
export class AppError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "AppError";
    this.status = status;
  }
}

// ---------- URL validation (SSRF protection) ----------

function isPrivateIPv4(ip: string): boolean {
  const [a, b] = ip.split(".").map(Number);
  return (
    a === 0 || // "this" network
    a === 10 || // private
    a === 127 || // loopback
    (a === 100 && b >= 64 && b <= 127) || // carrier-grade NAT
    (a === 169 && b === 254) || // link-local, cloud metadata
    (a === 172 && b >= 16 && b <= 31) || // private
    (a === 192 && b === 168) || // private
    (a === 192 && b === 0) || // IETF protocol assignments
    (a === 198 && (b === 18 || b === 19)) || // benchmarking
    a >= 224 // multicast and reserved
  );
}

function isPrivateIP(ip: string): boolean {
  if (isIP(ip) === 4) return isPrivateIPv4(ip);
  const v6 = ip.toLowerCase();
  const mapped = v6.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return isPrivateIPv4(mapped[1]);
  return (
    v6 === "::" ||
    v6 === "::1" ||
    v6.startsWith("fc") || // unique local fc00::/7
    v6.startsWith("fd") ||
    /^fe[89ab]/.test(v6) // link-local fe80::/10
  );
}

/**
 * Parses the URL and rejects anything that is not a public http(s) address.
 * Resolves the hostname so a public name pointing at a private IP is rejected too.
 */
export async function validateUrl(raw: string): Promise<URL> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new AppError("That does not look like a valid URL.", 400);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new AppError("Only http and https links are supported.", 400);
  }
  if (url.username || url.password) {
    throw new AppError("Links with a username or password are not allowed.", 400);
  }

  const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  ) {
    throw new AppError("Local and private addresses are not allowed.", 400);
  }

  let addresses: string[];
  if (isIP(host)) {
    addresses = [host];
  } else {
    try {
      addresses = (await lookup(host, { all: true })).map((a) => a.address);
    } catch {
      throw new AppError("Could not resolve that website's address.", 400);
    }
  }
  if (addresses.length === 0 || addresses.some(isPrivateIP)) {
    throw new AppError("Local and private addresses are not allowed.", 400);
  }
  return url;
}

// ---------- Fetching ----------

async function readCapped(res: Response): Promise<Uint8Array> {
  const declared = Number(res.headers.get("content-length"));
  if (declared > MAX_BODY_BYTES) {
    throw new AppError("The page is too large (over 2 MB).", 413);
  }
  if (!res.body) return new Uint8Array();

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BODY_BYTES) {
      await reader.cancel();
      throw new AppError("The page is too large (over 2 MB).", 413);
    }
    chunks.push(value);
  }
  const body = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body;
}

function decode(bytes: Uint8Array, contentType: string): string {
  const charset = contentType.match(/charset=["']?([\w-]+)/i)?.[1] ?? "utf-8";
  try {
    return new TextDecoder(charset).decode(bytes);
  } catch {
    return new TextDecoder("utf-8").decode(bytes);
  }
}

/**
 * Fetches an HTML page. Redirects are followed by hand so every hop is
 * re-validated: a public URL must not be able to redirect to a private one.
 */
export async function fetchHtml(raw: string): Promise<string> {
  const signal = AbortSignal.timeout(FETCH_TIMEOUT_MS);
  let url = await validateUrl(raw);

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    let res: Response;
    try {
      res = await fetch(url, {
        redirect: "manual",
        signal,
        headers: {
          "User-Agent": USER_AGENT,
          Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5",
          "Accept-Language": "en-US,en;q=0.9,ru;q=0.8",
        },
      });
    } catch (err) {
      if (err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError")) {
        throw new AppError("The page took too long to respond (over 10 seconds).", 504);
      }
      throw new AppError("Could not connect to that website.", 502);
    }

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get("location");
      if (!location) throw new AppError("The page redirected without a target.", 502);
      url = await validateUrl(new URL(location, url).toString());
      continue;
    }
    if (!res.ok) {
      throw new AppError(`The website answered with HTTP ${res.status}.`, 502);
    }

    const contentType = res.headers.get("content-type") ?? "";
    if (!contentType.toLowerCase().includes("text/html")) {
      throw new AppError("That link is not an HTML page.", 415);
    }
    const bytes = await readCapped(res);
    return decode(bytes, contentType);
  }
  throw new AppError("Too many redirects.", 502);
}

// ---------- Text extraction ----------

/** Removes page chrome and returns readable text, whitespace-collapsed and trimmed. */
export function extractText(html: string): string {
  const $ = cheerio.load(html);
  $("script, style, noscript, template, svg, nav, footer, header, aside").remove();
  // Keep a gap between blocks so "Headline</h2><p>Body" does not become "HeadlineBody".
  $("p, div, li, br, h1, h2, h3, h4, h5, h6, td, th, section, article, blockquote, figcaption").after(" ");

  // Prefer the main article when the page marks it up; fall back to the whole body.
  const clean = (s: string) => s.replace(/\s+/g, " ").trim();
  const article = clean($("article").first().text() || $("main").first().text());
  const text = article.length >= 500 ? article : clean($("body").text());

  return text.slice(0, MAX_TEXT_CHARS);
}

/** Validates, fetches and extracts the article text for a URL. */
export async function getArticleText(raw: string): Promise<string> {
  const text = extractText(await fetchHtml(raw));
  if (text.length < 200) {
    throw new AppError("Could not find enough readable text on that page.", 422);
  }
  return text;
}
