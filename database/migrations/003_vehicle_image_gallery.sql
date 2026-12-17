CREATE TABLE IF NOT EXISTS vehicle_images (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  model_id uuid NOT NULL REFERENCES vehicle_models(id) ON DELETE CASCADE,
  image_url text NOT NULL CHECK (image_url ~ '^https://'),
  angle_label varchar(60) NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  image_source_name varchar(160) NOT NULL,
  image_source_url text NOT NULL CHECK (image_source_url ~ '^https://'),
  verified_at timestamptz,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS vehicle_images_model_active_idx ON vehicle_images(model_id,is_active,sort_order);
COMMENT ON TABLE vehicle_images IS 'Verified remote vehicle gallery photos for front, rear, side, interior and detail views. Requires internet.';
