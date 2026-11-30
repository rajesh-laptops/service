# Google reviews

The website shows authentic Google reviews: auto-scrolling cards on the home page and a searchable, filterable `/reviews` page.

## 1. Historical reviews (from the PDF)
1. Save the PDF at `docs/source/rajesh-laptop-repairs-google-reviews.pdf`.
2. Run:
   ```bash
   pnpm reviews:import docs/source/rajesh-laptop-repairs-google-reviews.pdf
   ```
   The script extracts the text, finds each reviewer, rating, date, review text and owner response, and removes duplicates. It writes `packages/server/src/data/historical-reviews.json`. Review that file, then commit it.
3. Ratings are recorded only when the PDF states them as text (for example "5/5" or ★★★★☆). If the PDF shows stars only as images, the rating is stored as *not stated*; it is never guessed. If nothing is recognised, run the command again with `--dump`, check `docs/source/reviews-extracted.txt`, and adjust `packages/server/src/reviews/parse.ts`.
4. Optional: in Admin → Reviews, click **Import historical reviews** to load them into the database so you can hide or show individual reviews.

The website uses the committed JSON automatically whenever the database has no reviews or cannot be reached.

## 2. Live sync (Google Business Profile API)
1. In Google Cloud, enable the Business Profile APIs and request access if prompted. Create an OAuth client (type: Web application).
2. Get a refresh token for the Google account that manages the profile, with the scope `https://www.googleapis.com/auth/business.manage`.
3. Find the account ID and location ID (from the Business Profile Account Management and Business Information APIs).
4. Server environment: `GBP_CLIENT_ID`, `GBP_CLIENT_SECRET`, `GBP_REFRESH_TOKEN`, `GBP_ACCOUNT_ID`, `GBP_LOCATION_ID`. For Cloud Functions, store `GBP_CLIENT_SECRET` and `GBP_REFRESH_TOKEN` with `firebase functions:secrets:set`.
5. In Admin → Reviews, click **Sync now**. The `syncReviews` function also syncs daily at 06:15 IST. Sync status and the last error appear on the same page.
