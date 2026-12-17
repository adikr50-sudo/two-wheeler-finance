-- Verified local dealer directory and exact-variant showroom price offers.
CREATE TABLE IF NOT EXISTS showrooms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  address TEXT NOT NULL,
  city TEXT NOT NULL,
  state TEXT NOT NULL,
  pincode VARCHAR(10),
  phone VARCHAR(30),
  latitude NUMERIC(9,6) CHECK (latitude IS NULL OR latitude BETWEEN -90 AND 90),
  longitude NUMERIC(9,6) CHECK (longitude IS NULL OR longitude BETWEEN -180 AND 180),
  source_name TEXT NOT NULL,
  source_url TEXT NOT NULL CHECK (source_url ~ '^https://'),
  verified_status TEXT NOT NULL DEFAULT 'pending' CHECK (verified_status IN ('pending','verified','rejected')),
  is_active BOOLEAN NOT NULL DEFAULT true,
  checked_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS showrooms_city_state_idx ON showrooms(LOWER(city),LOWER(state)) WHERE is_active=true AND verified_status='verified';
CREATE INDEX IF NOT EXISTS showrooms_coordinates_idx ON showrooms(latitude,longitude) WHERE is_active=true AND verified_status='verified';

CREATE TABLE IF NOT EXISTS showroom_brands (
  showroom_id UUID NOT NULL REFERENCES showrooms(id) ON DELETE CASCADE,
  brand_id UUID NOT NULL REFERENCES vehicle_brands(id) ON DELETE CASCADE,
  PRIMARY KEY(showroom_id,brand_id)
);

CREATE TABLE IF NOT EXISTS showroom_variant_offers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  showroom_id UUID NOT NULL REFERENCES showrooms(id) ON DELETE CASCADE,
  variant_id UUID NOT NULL REFERENCES vehicle_variants(id) ON DELETE CASCADE,
  price_amount NUMERIC(12,2) NOT NULL CHECK (price_amount >= 0),
  price_type TEXT NOT NULL CHECK (price_type IN ('ex_showroom','on_road')),
  source_name TEXT NOT NULL,
  source_url TEXT NOT NULL CHECK (source_url ~ '^https://'),
  verified_status TEXT NOT NULL DEFAULT 'pending' CHECK (verified_status IN ('pending','verified','rejected','expired')),
  valid_from DATE NOT NULL,
  valid_until DATE,
  checked_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (valid_until IS NULL OR valid_until >= valid_from)
);
CREATE INDEX IF NOT EXISTS showroom_offers_lookup_idx ON showroom_variant_offers(showroom_id,variant_id,verified_status,valid_from DESC);
