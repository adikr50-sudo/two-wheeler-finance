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
3. Run migrations `002_vehicle_image_urls.sql` and `003_vehicle_image_gallery.sql` from `database/migrations/`.
4. Run `database/seed_vehicle_catalog.sql` to add starter brand/model/location records.
5. Run migrations `004_vehicle_import_review_audit.sql`, `005_verified_source_constraints.sql`, `006_import_publication_state.sql`, `007_vehicle_variant_colours.sql`, `008_showroom_directory.sql`, `009_showroom_review_audit.sql`, and `010_showroom_offer_review_audit.sql` in order.
6. Add real, source-verified variants, colours, locations, prices, showrooms, dealer offers and authorized photos. The seed catalog is not a complete live price feed.
7. Configure the API environment from `.env.example`, including `DATABASE_URL`, `PGSSL` where required, and a restrictive `CORS_ORIGIN`.
8. Start the API with `npm start` and check `/api/health`.

Set `VITE_API_BASE_URL` to the public HTTPS API base URL before building the frontend or APK. Vite embeds this value at build time. Never put database credentials in frontend environment variables.

See [DEPLOYMENT.md](DEPLOYMENT.md) for the complete deployment checklist.

## Data and production limitations

The included sample vehicle names and prices are illustrative only. A nationwide verified catalogue is not yet populated. City lists are starter options and do not represent every RTO. Used-vehicle valuations require vehicle age, kilometres, condition and local market evidence. Never mark a price verified without a source and validity period.

The app is not a bank, NBFC, dealer or lender. There is no credit approval, lender decision, payment processing or lender integration. Do not collect real customer information until the API, privacy notice, retention/deletion controls, access controls and production security have been reviewed and deployed.

## Android

The workflow creates an installable debug APK for testing. A debug APK is not a Play Store release; production signing, privacy disclosures, store listing and release testing remain separate tasks.

## Google Play release

The Android workflow now creates a debug APK plus a release Android App Bundle (AAB). The AAB is signed only when the four upload-key secrets are configured. Without them, the workflow labels the AAB as unsigned and not for Play Store upload. See PLAY_STORE_RELEASE.md for setup and remaining launch requirements.


## Login and language configuration

- English is the default app language. The language selector lists English and the 22 languages in the Eighth Schedule. Core navigation and login labels are translated for English, Hindi, Bengali, Gujarati, Kannada, Malayalam, Marathi, Punjabi, Tamil, Telugu and Urdu; other content currently falls back to English and further translations remain to be completed.
- Android phone OTP requires Firebase Phone sign-in enabled, Android app registered as `in.bharatfinance.app`, matching `google-services.json`, and SHA-1/SHA-256 fingerprints registered in Firebase.
- Add the base64-encoded Firebase Android config as GitHub Actions secret `FIREBASE_ANDROID_CONFIG_BASE64`. Never commit Firebase private service credentials.
- Web phone OTP additionally requires `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, and `VITE_FIREBASE_APP_ID` in the web build environment, Phone provider enabled, and the production domain authorized in Firebase Authentication.
