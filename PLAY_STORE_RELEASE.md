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

## Android / Play Console settings

- Application ID: in.bharatfinance.app (must remain the same for future updates).
- New app target API: Android 16 / API 36, in line with the Google Play requirement from 31 August 2026.
- Version code increments using the GitHub Actions run number.
- Upload the signed AAB artifact to the Play Console internal testing track first; do not publish directly to production before testing.

## Still required before public release

A successful signed AAB build does not guarantee Play approval. Complete the Play Console app-content declarations (Data safety, app access, ads declaration if applicable, target audience, content rating), provide a public privacy-policy URL and accurate store listing assets, run internal/closed testing as required by the account, and resolve all policy review issues.

The current app is still a prototype: the live nationwide vehicle catalogue, real verified prices/photos, deployed production API/database, privacy contact/retention/deletion process and admin access controls are not yet complete. Do not collect real customer details or submit the app publicly until those are finished and reviewed.
