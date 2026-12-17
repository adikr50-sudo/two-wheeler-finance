# Bharat Finance

Mobile-first India vehicle discovery and EMI-estimation app, built with React, Vite, Express, PostgreSQL and Capacitor Android.

## Current app features

- Vehicle catalogue with server-side search, category and location filters, bounded pagination, and new/used condition selection.
- New and used condition filters.
- State and city selector covering all Indian states and union territories with starter city lists.
- EMI calculator with adjustable ex-showroom price, down payment, interest rate and tenure.\n- On-road estimate breakdown with user-entered road tax, registration, insurance and dealer charges; no unverified city tax rates are invented.\n- Monthly income and existing-EMI burden estimate to help customers review affordability.
- Vehicle photo gallery support, including multiple verified angles and zoom. Photos are remotely hosted and require internet.
- Loan enquiry form with explicit privacy-consent checkbox.
- Admin review, transactional publishing, audited verification/rejection of imported prices, showrooms and exact-variant dealer offers.
- Verified-phone endpoint to delete saved loan enquiry records linked to the signed-in mobile number.
- Live catalogue mode does not fall back to illustrative sample prices when the API returns no verified records.
- Catalogue API returns total result counts and bounded pages (up to 100 records per request) so large verified inventories can be browsed without a fixed 100-row ceiling.
- Demo mode clearly labels sample listings and keeps demo enquiries in temporary app memory for the current session only.
- Optional API mode loads only verified, date-valid price records and submits enquiries to the backend.
- GitHub Actions builds the web app and Android debug APK.

## Run locally

```bash
npm install
npm run dev
```

## Backend setup

1. Create a PostgreSQL database.
2. Run `database/schema.sql`.
3. Run migrations in order: `database/migrations/002_vehicle_image_urls.sql`, `database/migrations/003_vehicle_image_gallery.sql`, `database/migrations/004_vehicle_import_review_audit.sql`, `database/migrations/005_verified_source_constraints.sql`, and `database/migrations/006_import_publication_state.sql`, `database/migrations/007_vehicle_variant_colours.sql`, `database/migrations/008_showroom_directory.sql`, `database/migrations/009_showroom_review_audit.sql`, and `database/migrations/010_showroom_offer_review_audit.sql`.
4. Run `database/seed_vehicle_catalog.sql` after the schema and required migrations.
5. Add verified variant, location, price and authorized photo records. The seed catalog contains model names only; it is not a complete live price feed.
6. Copy `.env.example` values into the API hosting environment and set `DATABASE_URL`, `PGSSL` as required, and a restrictive `CORS_ORIGIN`.
7. Start the API with `npm start`; check `/api/health`.

Set `VITE_API_BASE_URL` to the public HTTPS API base URL before building the frontend or APK. Vite embeds this value at build time. Never put database credentials in frontend environment variables.

See [DEPLOYMENT.md](DEPLOYMENT.md) for the complete deployment checklist.

## Data and production limitations

The included sample vehicle names and prices are illustrative only. A nationwide verified catalogue is not yet populated. City lists are starter options and do not represent every RTO. Used-vehicle valuations require vehicle age, kilometres, condition and local market evidence. Never mark a price verified without a source and validity period.

The app is not a bank, NBFC, dealer or lender. There is no credit approval, lender decision, payment processing or lender integration. Do not collect real customer information until the API, privacy notice, retention/deletion controls, access controls and production security have been reviewed and deployed.

## Android

The workflow creates an installable debug APK for testing. A debug APK is not a Play Store release; production signing, privacy disclosures, store listing and release testing remain separate tasks.

## Google Play release

The Android workflow now creates a debug APK plus a release Android App Bundle (AAB). The AAB is signed only when the four upload-key secrets are configured. Without them, the workflow labels the AAB as unsigned and not for Play Store upload. See PLAY_STORE_RELEASE.md for setup and remaining launch requirements.
