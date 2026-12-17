-- Add externally hosted vehicle photography metadata.
-- Store only manufacturer/dealer-authorized or otherwise licensed image URLs.
ALTER TABLE vehicle_models
  ADD COLUMN IF NOT EXISTS image_url TEXT,
  ADD COLUMN IF NOT EXISTS image_source_name TEXT,
  ADD COLUMN IF NOT EXISTS image_source_url TEXT,
  ADD COLUMN IF NOT EXISTS image_checked_at TIMESTAMPTZ;

ALTER TABLE vehicle_models
  ADD CONSTRAINT vehicle_models_image_url_https
  CHECK (image_url IS NULL OR image_url ~ '^https://');

COMMENT ON COLUMN vehicle_models.image_url IS
  'HTTPS image URL hosted remotely; images load only when the customer has internet access.';
COMMENT ON COLUMN vehicle_models.image_source_name IS
  'Name of manufacturer, dealer, or licensed image provider that supplied the photo.';
COMMENT ON COLUMN vehicle_models.image_source_url IS
  'Source page proving rights/authorization for the displayed image.';
