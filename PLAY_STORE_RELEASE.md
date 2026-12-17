# Google Play release preparation

The GitHub Actions workflow builds:
- A debug APK for device testing (not for Play Store upload).
- A release Android App Bundle (AAB). It is signed only when the four upload-key secrets below are configured.
- The web build.

## Required GitHub Actions secrets for a Play-uploadable AAB

In the repository, open Settings, then Secrets and variables, then Actions, then New repository secret. Add:

- PLAY_STORE_KEYSTORE_BASE64: base64-encoded Java keystore file (.jks or .keystore) used as the Android upload key.
- PLAY_STORE_KEYSTORE_PASSWORD: keystore password.
- PLAY_STORE_KEY_ALIAS: key alias inside the keystore.
- PLAY_STORE_KEY_PASSWORD: key password.

Keep a secure offline backup of the keystore and passwords. Never commit them to Git or paste them into chat. If the upload key is lost, Play App Signing key reset/recovery procedures may be required.

Without all four secrets, Actions intentionally uploads an artifact named bharat-finance-unsigned-aab-not-for-play-store. It is for build verification only and cannot be submitted to Play Console.


## Firebase phone OTP login setup (required for real sign-in)

The Android app uses native Firebase Authentication phone sign-in. The app does not generate or verify OTPs itself. Firebase sends the SMS and verifies the code; the backend independently verifies the Firebase ID token on every loan-enquiry submission and checks that the submitted phone matches the verified phone claim.

1. Create a Firebase project at https://console.firebase.google.com/.
2. Add an Android app with package name `in.bharatfinance.app` and download its `google-services.json`.
3. In Firebase Authentication, enable the **Phone** provider. Configure allowed regions to India only if India is the intended launch market; add test phone numbers in Firebase Console for development.
4. Configure Android app verification in Firebase as required by Firebase Phone Authentication. Register the signing certificate SHA-1/SHA-256 fingerprints for debug and Play App Signing certificates in Firebase project settings.
5. In GitHub repository Settings → Secrets and variables → Actions, add `FIREBASE_ANDROID_CONFIG_BASE64`: base64-encode the exact `google-services.json` file. Do not commit the JSON file to the repository.
6. For the deployed API host, create a restricted Firebase service account for Firebase Admin SDK and set the server environment variable `FIREBASE_SERVICE_ACCOUNT_BASE64` to the base64-encoded service-account JSON. Keep it only in the backend host's secret/environment manager. Never put it in the Android app, Vite variables, Git, or chat.
7. Set `CORS_ORIGIN` to the exact production web origin(s), and use HTTPS for the API. The API fails closed: without the Admin SDK secret, loan enquiry submissions return 503; without a valid Firebase phone ID token, they return 401/403.
8. Build a new Android APK/AAB, test OTP delivery and wrong/expired OTP rejection on real devices, test sign-out and app restart, then verify that unauthenticated API requests and mismatched phone numbers are rejected.

For Android test builds, the native OTP feature remains unavailable until the Firebase Android configuration secret is supplied. A signed Play Store AAB is intentionally blocked if this Firebase configuration is missing. Firebase phone OTP login is native Android only at this stage; the web/PWA login remains disabled until a separate web Firebase project configuration and reCAPTCHA flow are implemented.

**Do not send service-account JSON, private keys, keystore files, passwords, OTPs, or signing credentials in ChatGPT or commit them to Git.** Keep a secure offline backup of the Play upload keystore.

## Android / Play Console settings

- Application ID: in.bharatfinance.app (must remain the same for future updates).
- New app target API: Android 16 / API 36, in line with the Google Play requirement from 31 August 2026.
- Version code increments using the GitHub Actions run number.
- Upload the signed AAB artifact to the Play Console internal testing track first; do not publish directly to production before testing.

## Still required before public release

A successful signed AAB build does not guarantee Play approval. Complete the Play Console app-content declarations (Data safety, app access, ads declaration if applicable, target audience, content rating), provide a public privacy-policy URL and accurate store listing assets, run internal/closed testing as required by the account, and resolve all policy review issues.

The current app is still a prototype: the live nationwide vehicle catalogue, real verified prices/photos, deployed production API/database, privacy contact/retention/deletion process and admin access controls are not yet complete. Do not collect real customer details or submit the app publicly until those are finished and reviewed.
