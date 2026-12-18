# Ekception music store — setup

Your site now sells music directly, the way partypupils.com does. There's no Bandcamp in between:

- **/store/** — free streaming of every track, a cart, single tracks, whole releases, and discounted bundles.
- **Stripe Checkout** takes the payment (cards, Apple Pay / Google Pay, PromptPay). The money goes to your own Stripe account.
- **/orders/** — buyers land here after paying and download MP3 + WAV. They can also type their email to get a fresh link later.
- Music files sit in a **private bucket**. Every download link is checked against the Stripe payment, and it expires after 10 minutes.

Stripe is the order database: nothing else needs to store orders.

## Folder layout

```
public/                  ← what Netlify publishes (the website)
  index.html             ← homepage (now has a Store link and a "Buy direct" section)
  store/catalog.json     ← WHAT YOU SELL: edit this file
  store/                 ← store page, cart, player
  orders/                ← downloads and "My Orders" page
netlify/functions/       ← server code (checkout, downloads, streaming, emails)
tests/                   ← run `npm test` after editing the catalog
```

## 1. Stripe (payments)

1. Create an account at stripe.com (Stripe supports Thailand) and finish verifying it.
2. In **Settings → Payment methods**, turn on **PromptPay** and any wallets you want.
3. In **Developers → API keys**, copy the **secret key**. Use `sk_test_…` while testing.
4. In **Developers → Webhooks**, add the endpoint `https://YOUR-SITE/api/stripe-webhook` with these events:
   `checkout.session.completed` and `checkout.session.async_payment_succeeded`. Copy its **signing secret** (`whsec_…`).
5. Optional: create **Coupons / Promotion codes** in Stripe. Checkout already has a field for discount codes.

## 2. Storage for the music files (Cloudflare R2 recommended)

R2 is what Party Pupils uses. It has no download (egress) fees, and 10 GB is free.

1. In Cloudflare, go to **R2 → Create bucket**, for example `ekception-music`. Leave it **private**.
2. Under **R2 → Manage API tokens**, create a token with **Object Read** on that bucket. Copy the Access Key ID, the Secret Access Key and the S3 endpoint.
3. Upload your files with the paths used in `catalog.json`, for example:
   ```
   releases/wildlife-ep/Ekception - Wildlife EP (MP3).zip
   releases/wildlife-ep/Ekception - Wildlife EP (WAV).zip
   releases/wildlife-ep/mp3/01 Herbal Riddim.mp3
   releases/wildlife-ep/wav/01 Herbal Riddim.wav
   releases/wildlife-ep/stream/01 Herbal Riddim.mp3   ← what plays on the store page
   ```
   The `stream` file can be the full track, or a 60–90 second preview if you don't want full free streams.

Any S3-compatible storage works (Backblaze B2, AWS S3). Only the env vars change.

## 3. Email (optional, recommended)

Sign up at resend.com, verify your domain, and create an API key. With email set up:
- buyers get a "your music is ready" email after paying (sent by the webhook);
- "My Orders" can email a download link to anyone who bought before.

Without it, buyers still get their downloads straight after paying. My Orders then asks them to email you.

## 4. Netlify environment variables

In **Site configuration → Environment variables**, add every key from `.env.example`:
`STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `DOWNLOAD_SECRET` (make one with `openssl rand -hex 32`),
`S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, and optionally `RESEND_API_KEY` and `EMAIL_FROM`.

## 5. Deploying

The store has server functions with npm packages. **Drag-and-drop deploys won't work any more.** Use one of these:

- **Git (best):** push this folder to GitHub and connect the repo in Netlify. `netlify.toml` already sets the publish folder and the functions folder.
- **Netlify CLI:** `npm install`, then `npx netlify-cli link`, then `npx netlify-cli deploy --prod`.

To test locally with your keys, copy `.env.example` to `.env`, fill it in, and run `npx netlify-cli dev`.

## 6. Editing what's for sale

Everything is in `public/store/catalog.json`:
- Prices are in **satang**: `4900` = ฿49, `19900` = ฿199.
- Each release has a price, the ZIP `files`, and `tracks`. Each track has its own price, `files` and `stream`.
- `bundles` with `"releases": "all"` cover every release. You can also list release IDs, for example `["wildlife-ep", "cheat-day"]`.
- IDs must stay the same after people have bought something, because past orders refer to them.
- Run `npm test` after editing. It checks the file for mistakes.

**Before going live:** replace the `TODO` track in the Wildlife EP, check every title and price, and only list music you hold the rights to sell. Releases that came out on a label (such as Ballroom Records) may need the label's permission. Remixes and edits of other artists' songs need permission from whoever owns those songs.

## Going live checklist

- [ ] `catalog.json` is filled in and `npm test` passes
- [ ] Files are uploaded to the bucket at the exact paths in the catalog
- [ ] A test purchase works with Stripe test keys (card `4242 4242 4242 4242`), and the downloads work
- [ ] Switch to live Stripe keys and a live webhook
