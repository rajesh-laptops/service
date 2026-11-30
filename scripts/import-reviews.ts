/**
 * Import the business's historical Google reviews from the supplied PDF.
 *
 *   pnpm reviews:import docs/source/rajesh-laptop-repairs-google-reviews.pdf
 *
 * Extracts the text, parses reviewer / rating / date / text / owner reply, removes duplicates and
 * writes packages/server/src/data/historical-reviews.json (committed, used as the website fallback
 * and by Admin → Reviews → "Import historical reviews"). Ratings are recorded only when the PDF
 * states them in text; otherwise they stay null. Nothing is invented.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { extractText, getDocumentProxy } from "unpdf";
import { parseReviewsText } from "@lsc/server";

const file = process.argv[2] ?? "docs/source/rajesh-laptop-repairs-google-reviews.pdf";
const out = resolve("packages/server/src/data/historical-reviews.json");

let bytes: Uint8Array;
try {
  bytes = new Uint8Array(readFileSync(resolve(file)));
} catch {
  console.error(`PDF not found: ${file}\nPlace the reviews PDF at docs/source/rajesh-laptop-repairs-google-reviews.pdf`);
  process.exit(1);
}

const pdf = await getDocumentProxy(bytes);
const { text } = await extractText(pdf, { mergePages: false });
const pages = Array.isArray(text) ? text : [text];
const raw = pages.join("\n");
if (process.argv.includes("--dump")) writeFileSync(resolve("docs/source/reviews-extracted.txt"), raw);

const reviews = parseReviewsText(raw);
writeFileSync(out, JSON.stringify(reviews, null, 2) + "\n");
const rated = reviews.filter((r) => r.rating !== null).length;
const replies = reviews.filter((r) => r.ownerReply).length;
console.log(`Pages: ${pages.length}`);
console.log(`Reviews parsed (after de-duplication): ${reviews.length}`);
console.log(`  with an explicit rating: ${rated}  (others kept as "rating not stated")`);
console.log(`  with an owner response:  ${replies}`);
console.log(`Written: ${out}`);
if (!reviews.length) console.log("No reviews recognised. Re-run with --dump and check docs/source/reviews-extracted.txt.");
process.exit(0);
