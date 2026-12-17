# Vehicle photos (internet required)

Bharat Finance is designed to load vehicle photos from HTTPS image URLs, not bundle a large photo library inside the APK. The Android app therefore stays smaller, while customers need an internet connection to download catalogue photos.

## Data fields

Run `database/migrations/002_vehicle_image_urls.sql` after the base schema. Each vehicle model can then store:

- `image_url`: HTTPS URL for the remotely hosted photo.
- `image_source_name`: manufacturer, authorized dealer, or licensed image provider.
- `image_source_url`: source page documenting where the image came from.
- `image_checked_at`: last date the image/source was checked.

The vehicle listing API returns these fields. The frontend supports lazy-loading a remote image and retains a visual fallback if no photo URL is available.

## Publishing requirements

Do not use random or misleading stock photos as if they depict a particular variant. Use manufacturer/authorized-dealer images or properly licensed image-provider assets, record their source, and verify that the URL is HTTPS and stable. Prefer optimized WebP/AVIF thumbnails around 100–250 KB per image and serve larger detail images only when opened.

No vehicle photo URLs have been populated yet; the code is prepared to display them once approved image sources are imported. Prices and photos are separate: photo availability does not mean the price is verified.
