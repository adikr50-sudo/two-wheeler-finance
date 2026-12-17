-- Verified paint/trim colour options belong to an exact vehicle variant.
CREATE TABLE IF NOT EXISTS vehicle_variant_colours (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  variant_id UUID NOT NULL REFERENCES vehicle_variants(id) ON DELETE CASCADE,
  colour_name TEXT NOT NULL,
  hex_code VARCHAR(7) CHECK (hex_code IS NULL OR hex_code ~ '^#[0-9A-Fa-f]{6}$'),
  image_url TEXT CHECK (image_url IS NULL OR image_url ~ '^https://'),
  source_name TEXT NOT NULL,
  source_url TEXT NOT NULL CHECK (source_url ~ '^https://'),
  verified_at TIMESTAMPTZ,
  is_active BOOLEAN NOT NULL DEFAULT true,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (variant_id, colour_name)
);
CREATE INDEX IF NOT EXISTS vehicle_variant_colours_active_idx ON vehicle_variant_colours(variant_id,is_active,sort_order);
COMMENT ON TABLE vehicle_variant_colours IS 'Manufacturer-source verified colour options mapped to each exact vehicle variant.';
