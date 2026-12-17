# Bharat Finance deployment checklist

This repository currently builds a web bundle and an Android debug APK. A successful APK build does not mean the live API/database has been deployed.

## 1. PostgreSQL setup

Create a PostgreSQL database and run these files in order:

1. `database/schema.sql`
2. `database/migrations/002_vehicle_image_urls.sql`
3. `database/migrations/003_vehicle_image_gallery.sql`
4. `database/seed_vehicle_catalog.sql`
5. `database/migrations/004_vehicle_import_review_audit.sql`
6. `database/migrations/005_verified_source_constraints.sql`
6. `database/migrations/006_import_publication_state.sql`
7. `database/migrations/007_vehicle_variant_colours.sql`
8. `database/migrations/008_showroom_directory.sql`
9. `database/migrations/009_showroom_review_audit.sql`
10. `database/migrations/010_showroom_offer_review_audit.sql`

The seed file adds model names only. It intentionally does not invent variants, city prices, used-vehicle valuations, or photo URLs. Add real variants, locations and price rows from documented sources. Price rows must be marked `verified` only after a human verifies the source and validity dates.


## 2.1 Vehicle-data import and review history

Migration 004 adds source-tracked import batches and row-level staging. Imported rows remain pending and are not exposed by the customer listings API. It also records price-row creation and subsequent price, source, validity, or publication-status changes in an append-only review-history table. The database session may set `app.reviewer_uid` and `app.review_reason` transaction-locally so audit events identify the reviewer and reason. The audit log is paired with server-side Firebase custom-claim authorization for the import/review API. The Admin Panel supports review, approval and a separate transactional publish action. Migration 006 adds the published row state; apply it before deploying the API version that exposes the publish endpoint.


## 2.2 Protected catalogue import API

The API exposes administrator-only endpoints for creating source-tracked import batches, adding up to 500 raw rows per request, listing batches/rows, and recording review decisions. Every endpoint requires a Firebase ID token with the boolean custom claim `admin: true`; a normal phone-login token is not sufficient. Set this claim only from a trusted server environment using Firebase Admin SDK after verifying the operator's identity. Never add an admin claim from the client app or expose a public endpoint that grants it.

Example trusted operator-side Node.js snippet (run privately on a secured admin machine; never commit service-account credentials):

```js
import { initializeApp, cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

const app = initializeApp({ credential: cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON)) });
await getAuth(app).setCustomUserClaims(process.env.ADMIN_FIREBASE_UID, { admin: true });
```

After changing custom claims, the administrator must refresh their Firebase ID token. Revoke the claim with `setCustomUserClaims(uid, {})` only if no other custom claims need to be retained; otherwise explicitly preserve the required claims. Keep service-account JSON in a secret manager/environment variable, never in GitHub source files.

Review decisions are staging metadata only. An `approved` import row is **not** inserted into the public vehicle catalogue automatically. The Admin Panel's explicit Publish action inserts approved rows in a single database transaction; a failure rolls back the whole batch. Published rows are marked `published` to prevent accidental repeat publication. Price rows are always inserted with `verified_status='pending'` and remain hidden from customer listings until separately source-checked and verified. Image rows are activated only after an authorized administrator has reviewed the image and its rights.

## 2.3 Published data provenance rules

Migration 005 enforces that a price cannot be marked verified without an HTTPS source page. Active gallery images must have a verification timestamp; previously active images lacking one are deactivated during migration. Model hero images must include source name, HTTPS source page and checked timestamp. Add real, licensed and checked data before activating these records.



## 2.6 Showroom verification and audit history

Migration 009 adds an append-only showroom review event table and a database trigger that rejects updates or deletes to review events. Administrators can list pending showroom records with `GET /api/admin/showrooms/pending` and record a verify/reject decision with `POST /api/admin/showrooms/:showroomId/decision`. Each decision requires a 10–500 character review reason, a Firebase administrator claim, and a transaction that updates the showroom and writes its audit event together. Only active records marked verified are returned by the customer showroom search. Verify a showroom only after checking its real identity, address, phone and source; the software does not independently authenticate a business.

## 2. API environment

Set these variables on the server hosting the Node API:

- `DATABASE_URL`: PostgreSQL connection string (keep it secret).
- `PGSSL=true`: enable PostgreSQL TLS when required by the host.
- `CORS_ORIGIN`: exact public web-app origin(s), comma-separated; do not use a wildcard for customer data.
- `PORT`: optional; defaults to 3000.

Start with `npm install` then `npm start`. Check `/api/health` after deployment.

## 2.4 Pending price verification and rejection

Administrators can list pending records through `GET /api/admin/prices/pending`, verify them through `POST /api/admin/prices/:priceId/verify`, or reject them through `POST /api/admin/prices/:priceId/reject`. Both decisions require a 10–500 character reason, are restricted to a Firebase token with `admin: true`, and are captured by the append-only trigger in migration 004. Verification checks HTTPS provenance and validity metadata; only verified records whose date range is current are returned to customers. A human must check the original source and exact variant/location before selecting Verify; the endpoint cannot independently prove that the source's price is accurate.

## 2.5 Customer enquiry deletion

The authenticated API exposes `DELETE /api/account/enquiries`. It verifies the Firebase phone ID token and deletes saved enquiry rows associated with that verified E.164 mobile number. The signed-in user can invoke this from the Android account screen. This removes enquiry records only; it does not delete the user's Firebase Authentication identity or records held by any external lender (the prototype has no lender integration). Test deletion against a staging database and confirm the expected retention/legal requirements before production use.

## 3. Frontend/API connection

Set `VITE_API_BASE_URL` to the public HTTPS base URL of the deployed API when building the web app and APK. This is a public URL, not a secret. Rebuild after changing it because Vite embeds this value at build time.

Without this setting the app stays in clearly labelled demo mode and enquiries are saved only in the current browser. Do not collect real customer details in demo mode.

## 4. Photo requirements

Photos are remotely hosted so the APK remains small and the app requires internet access to load them. Add only manufacturer/dealer-authorized or otherwise licensed HTTPS image URLs, plus source name and source page. Add gallery angles to `vehicle_images` only after checking that the images match the exact model/variant.

## 5. Production blockers

Before public launch, complete and verify:
- A maintained, comprehensive variant and location database.
- Verified, date-valid new and used vehicle prices for each supported RTO/city.
- Authorized vehicle photos and gallery entries.
- Production API hosting, database backups, monitoring and HTTPS.
- Authentication and role-based admin access for price/photo review.
- Privacy notice, retention/deletion process and secure customer-data handling.
- Real lender integrations only under valid commercial agreements.

The EMI calculator is an estimate, not a loan offer or approval. No lender decision or payment processing is implemented by this prototype.

## 2.7 Showroom offer verification and audit history

Migration 010 creates append-only review events for showroom price offers. Administrators list pending exact-variant offers with `GET /api/admin/showroom-offers/pending` and record a verify/reject decision with `POST /api/admin/showroom-offers/:offerId/decision`. Each decision requires a 10–500 character review reason, Firebase administrator authorization, a row lock, and one transaction that updates the offer and writes the immutable audit event. Only offers marked verified and inside their validity dates are included in customer showroom results. A reviewer must check the exact variant, showroom identity, quoted price, source and validity dates; the API cannot independently establish that an offer is genuine.
