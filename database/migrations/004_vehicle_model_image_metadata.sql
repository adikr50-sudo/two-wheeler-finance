-- Optional verified representative image for each vehicle model.
-- Images remain remotely hosted; the APK does not bundle large photo files.
ALTER TABLE vehicle_models
  ADD COLUMN IF NOT EXISTS image_url text,
  ADD COLUMN IF NOT EXISTS image_source_name varchar(160),
  ADD COLUMN IF NOT EXISTS image_source_url text;

ALTER TABLE vehicle_models
  DROP CONSTRAINT IF EXISTS vehicle_models_image_url_https,
  ADD CONSTRAINT vehicle_models_image_url_https
    CHECK (image_url IS NULL OR image_url ~ '^https://'),
  DROP CONSTRAINT IF EXISTS vehicle_models_image_source_url_https,
  ADD CONSTRAINT vehicle_models_image_source_url_https
    CHECK (image_source_url IS NULL OR image_source_url ~ '^https://');

COMMENT ON COLUMN vehicle_models.image_url IS 'HTTPS image URL from an authorized/verified source; never a fabricated placeholder.';
COMMENT ON COLUMN vehicle_models.image_source_url IS 'Source page documenting permission or provenance for the image.';
