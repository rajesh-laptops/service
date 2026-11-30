/**
 * Parser for text extracted from a PDF of the business's Google reviews (e.g. the reviews panel
 * printed/saved as PDF). It is deliberately conservative:
 *  - ratings are taken only from explicit text ("5/5", "Rated 4.0 out of 5", "4 stars", ★★★★☆);
 *    when the PDF shows stars as images the rating is stored as null — never guessed;
 *  - review and owner-reply text is kept verbatim (whitespace normalized only);
 *  - duplicates (same reviewer + same text, e.g. repeated pages) are removed by fingerprint.
 */
import { createHash } from "node:crypto";

export interface ParsedReview {
  reviewerName: string;
  rating: number | null;
  text: string | null;
  dateLabel: string | null;
  ownerReply: { text: string; dateLabel: string | null } | null;
  fingerprint: string;
}

const DATE_RE = /^(?:edited\s+)?(?:(?:a|an|\d+)\s+(?:second|minute|hour|day|week|month|year)s?\s+ago|yesterday|today|\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4}|[A-Za-z]{3,9}\s+\d{1,2},?\s+\d{4}|\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4})$/i;
const META_RE = /^(?:local guide\b.*|\d+\s+reviews?(?:\s*[·•]\s*\d+\s+photos?)?|\d+\s+photos?|\d+\s+reviews?\s*[·•].*)$/i;
const NOISE_RE = /^(?:like|share|helpful|more|less|see more|read more|report review|translated by google|\(translated by google\)|original|show original|new|\d+)$/i;
const OWNER_RE = /^response from the owner\b\s*(.*)$/i;
const STAR_GLYPHS = /^[★☆✩✪✫✬✭✮✯⭐]{1,5}\s*$/;

function explicitRating(line: string): number | null {
  const l = line.trim();
  let m = /^rated\s+([1-5](?:\.0)?)\s+out\s+of\s+5/i.exec(l) ?? /^([1-5])(?:\.0)?\s*\/\s*5\b/.exec(l) ?? /^([1-5])\s+stars?\b/i.exec(l);
  if (m) return Math.round(Number(m[1]));
  if (STAR_GLYPHS.test(l)) {
    const filled = (l.match(/[★✪✫✬✭✮✯⭐]/g) ?? []).length;
    return filled >= 1 && filled <= 5 ? filled : null;
  }
  m = /^([1-5])(?:\.0)?\s*(?:★|⭐)/.exec(l);
  return m ? Number(m[1]) : null;
}

export function normalizeText(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

export function reviewFingerprint(name: string, text: string | null): string {
  const basis = `${normalizeText(name).toLowerCase()}|${normalizeText(text ?? "").toLowerCase().slice(0, 300)}`;
  return createHash("sha256").update(basis).digest("hex").slice(0, 32);
}

/** A reviewer block starts with a name line immediately followed by a meta, rating or date line. */
function isReviewStart(lines: string[], i: number): boolean {
  const name = lines[i]!;
  if (!name || name.length > 60 || DATE_RE.test(name) || META_RE.test(name) || NOISE_RE.test(name) || OWNER_RE.test(name) || explicitRating(name) !== null) return false;
  if (/[.!?]$/.test(name) && name.split(" ").length > 4) return false;
  const next = lines[i + 1];
  return !!next && (META_RE.test(next) || DATE_RE.test(next) || explicitRating(next) !== null);
}

export function parseReviewsText(raw: string): ParsedReview[] {
  const lines = raw.split(/\r?\n/).map((l) => normalizeText(l)).filter((l) => l.length > 0);
  const out: ParsedReview[] = [];
  const seen = new Set<string>();
  let i = 0;
  while (i < lines.length) {
    if (!isReviewStart(lines, i)) {
      i++;
      continue;
    }
    const reviewerName = lines[i]!;
    i++;
    let rating: number | null = null;
    let dateLabel: string | null = null;
    // header lines: meta, rating, date (any order)
    while (i < lines.length && (META_RE.test(lines[i]!) || DATE_RE.test(lines[i]!) || explicitRating(lines[i]!) !== null)) {
      const l = lines[i]!;
      const r = explicitRating(l);
      if (r !== null && rating === null) rating = r;
      else if (DATE_RE.test(l) && !dateLabel) dateLabel = l;
      i++;
    }
    const body: string[] = [];
    let reply: { text: string; dateLabel: string | null } | null = null;
    while (i < lines.length && !isReviewStart(lines, i)) {
      const l = lines[i]!;
      const owner = OWNER_RE.exec(l);
      if (owner) {
        let replyDate: string | null = owner[1] && DATE_RE.test(owner[1]) ? owner[1] : null;
        i++;
        if (!replyDate && lines[i] && DATE_RE.test(lines[i]!)) replyDate = lines[i++]!;
        const replyBody: string[] = [];
        while (i < lines.length && !isReviewStart(lines, i) && !OWNER_RE.test(lines[i]!)) {
          if (!NOISE_RE.test(lines[i]!)) replyBody.push(lines[i]!);
          i++;
        }
        if (replyBody.length) reply = { text: replyBody.join(" "), dateLabel: replyDate };
        break;
      }
      if (!NOISE_RE.test(l)) body.push(l);
      i++;
    }
    const text = body.length ? body.join(" ") : null;
    const fingerprint = reviewFingerprint(reviewerName, text);
    if (seen.has(fingerprint)) continue;
    seen.add(fingerprint);
    out.push({ reviewerName, rating, text, dateLabel, ownerReply: reply, fingerprint });
  }
  return out;
}
