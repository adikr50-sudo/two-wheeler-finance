-- Tighten publication integrity: verified prices and active photos must have provenance.
-- Existing unverified gallery images are deactivated instead of being displayed without review.
UPDATE vehicle_images
SET is_active = false
WHERE verified_at IS NULL AND is_active = true;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='vehicle_prices_verified_source_https') THEN
    ALTER TABLE vehicle_prices
      ADD CONSTRAINT vehicle_prices_verified_source_https
      CHECK (
        verified_status <> 'verified'
        OR (source_url IS NOT NULL AND source_url ~ '^https://')
      );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='vehicle_images_active_verified') THEN
    ALTER TABLE vehicle_images
      ADD CONSTRAINT vehicle_images_active_verified
      CHECK (is_active = false OR verified_at IS NOT NULL);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='vehicle_models_image_provenance') THEN
    ALTER TABLE vehicle_models
      ADD CONSTRAINT vehicle_models_image_provenance
      CHECK (
        image_url IS NULL
        OR (
          image_source_name IS NOT NULL
          AND image_source_url IS NOT NULL
          AND image_source_url ~ '^https://'
          AND image_checked_at IS NOT NULL
        )
      );
  END IF;
END $$;

COMMENT ON CONSTRAINT vehicle_prices_verified_source_https ON vehicle_prices IS
  'A public verified price must retain an HTTPS source page.';
COMMENT ON CONSTRAINT vehicle_images_active_verified ON vehicle_images IS
  'A gallery image cannot be active until it has a verification timestamp.';
COMMENT ON CONSTRAINT vehicle_models_image_provenance ON vehicle_models IS
  'A model hero image must retain its source identity, HTTPS source page and checked timestamp.';
