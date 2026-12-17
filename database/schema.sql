-- Bharat Finance PostgreSQL schema. Publish only verified, in-date prices.
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE TABLE IF NOT EXISTS vehicle_brands (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), name TEXT NOT NULL UNIQUE, country_of_origin TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS vehicle_models (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), brand_id UUID NOT NULL REFERENCES vehicle_brands(id), name TEXT NOT NULL, category TEXT NOT NULL CHECK (category IN ('bike','scooter','car','commercial')), fuel_types TEXT[] NOT NULL DEFAULT '{}', is_active BOOLEAN NOT NULL DEFAULT true, UNIQUE (brand_id,name));
CREATE TABLE IF NOT EXISTS vehicle_variants (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), model_id UUID NOT NULL REFERENCES vehicle_models(id), variant_name TEXT NOT NULL, model_year SMALLINT, transmission TEXT, engine_cc NUMERIC(8,2), battery_kwh NUMERIC(8,2), seating_capacity SMALLINT, is_active BOOLEAN NOT NULL DEFAULT true, UNIQUE (model_id,variant_name,model_year));
CREATE TABLE IF NOT EXISTS vehicle_variant_colours (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), variant_id UUID NOT NULL REFERENCES vehicle_variants(id) ON DELETE CASCADE, colour_name TEXT NOT NULL, hex_code VARCHAR(7) CHECK (hex_code IS NULL OR hex_code ~ '^#[0-9A-Fa-f]{6}$'), image_url TEXT CHECK (image_url IS NULL OR image_url ~ '^https://'), source_name TEXT NOT NULL, source_url TEXT NOT NULL CHECK (source_url ~ '^https://'), verified_at TIMESTAMPTZ, is_active BOOLEAN NOT NULL DEFAULT true, sort_order INTEGER NOT NULL DEFAULT 0, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE (variant_id,colour_name));
CREATE INDEX IF NOT EXISTS vehicle_variant_colours_active_idx ON vehicle_variant_colours(variant_id,is_active,sort_order);
CREATE TABLE IF NOT EXISTS locations (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), state_code TEXT NOT NULL, state_name TEXT NOT NULL, city_name TEXT NOT NULL, rto_code TEXT, UNIQUE (state_code,city_name,rto_code));
CREATE TABLE IF NOT EXISTS vehicle_prices (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), variant_id UUID NOT NULL REFERENCES vehicle_variants(id), location_id UUID NOT NULL REFERENCES locations(id), condition TEXT NOT NULL CHECK (condition IN ('new','used')), ex_showroom_price NUMERIC(12,2) NOT NULL CHECK (ex_showroom_price>=0), road_tax NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (road_tax>=0), registration_fee NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (registration_fee>=0), insurance NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (insurance>=0), other_charges NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (other_charges>=0), odometer_km INTEGER CHECK (odometer_km IS NULL OR odometer_km>=0), source_name TEXT NOT NULL, source_url TEXT, verified_status TEXT NOT NULL DEFAULT 'pending' CHECK (verified_status IN ('pending','verified','rejected','expired')), valid_from DATE NOT NULL, valid_until DATE, checked_at TIMESTAMPTZ NOT NULL DEFAULT now(), CHECK (valid_until IS NULL OR valid_until>=valid_from));
CREATE INDEX IF NOT EXISTS idx_prices_variant_location ON vehicle_prices(variant_id,location_id,condition,valid_from DESC);
CREATE INDEX IF NOT EXISTS idx_models_category ON vehicle_models(category);
CREATE TABLE IF NOT EXISTS finance_products (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), lender_name TEXT NOT NULL, product_name TEXT NOT NULL, min_rate_percent NUMERIC(5,2) NOT NULL CHECK (min_rate_percent>=0), max_rate_percent NUMERIC(5,2) NOT NULL CHECK (max_rate_percent>=min_rate_percent), min_tenure_months SMALLINT NOT NULL, max_tenure_months SMALLINT NOT NULL, processing_fee NUMERIC(12,2) NOT NULL DEFAULT 0, source_url TEXT, verified_at TIMESTAMPTZ, is_active BOOLEAN NOT NULL DEFAULT false);
CREATE TABLE IF NOT EXISTS loan_enquiries (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), customer_name TEXT NOT NULL, phone_e164 TEXT NOT NULL, vehicle_variant_id UUID REFERENCES vehicle_variants(id), price_record_id UUID REFERENCES vehicle_prices(id), location_id UUID REFERENCES locations(id), requested_loan_amount NUMERIC(12,2), consent_version TEXT NOT NULL, consented_at TIMESTAMPTZ NOT NULL, status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','contacted','documents_pending','submitted','approved','rejected','closed')), created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS idx_enquiries_status_created ON loan_enquiries(status,created_at DESC);

-- Verified local showroom directory and exact-variant price comparisons.
CREATE TABLE IF NOT EXISTS showrooms (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), name TEXT NOT NULL, address TEXT NOT NULL,
 city TEXT NOT NULL, state TEXT NOT NULL, pincode VARCHAR(10), phone VARCHAR(30),
 latitude NUMERIC(9,6) CHECK (latitude IS NULL OR latitude BETWEEN -90 AND 90),
 longitude NUMERIC(9,6) CHECK (longitude IS NULL OR longitude BETWEEN -180 AND 180),
 source_name TEXT NOT NULL, source_url TEXT NOT NULL CHECK (source_url ~ '^https://'),
 verified_status TEXT NOT NULL DEFAULT 'pending' CHECK (verified_status IN ('pending','verified','rejected')),
 is_active BOOLEAN NOT NULL DEFAULT true, checked_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS showrooms_city_state_idx ON showrooms(LOWER(city),LOWER(state)) WHERE is_active=true AND verified_status='verified';
CREATE INDEX IF NOT EXISTS showrooms_coordinates_idx ON showrooms(latitude,longitude) WHERE is_active=true AND verified_status='verified';
CREATE TABLE IF NOT EXISTS showroom_review_events (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 showroom_id UUID NOT NULL REFERENCES showrooms(id) ON DELETE RESTRICT,
 reviewer_uid TEXT NOT NULL,
 decision TEXT NOT NULL CHECK (decision IN ('verified','rejected')),
 review_reason TEXT NOT NULL CHECK (char_length(review_reason) BETWEEN 10 AND 500),
 previous_status TEXT NOT NULL CHECK (previous_status IN ('pending','verified','rejected')),
 created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS showroom_review_events_showroom_idx ON showroom_review_events(showroom_id,created_at DESC);
CREATE OR REPLACE FUNCTION prevent_showroom_review_event_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 RAISE EXCEPTION 'Showroom review events are append-only';
END;
$$;
DROP TRIGGER IF EXISTS showroom_review_events_immutable ON showroom_review_events;
CREATE TRIGGER showroom_review_events_immutable BEFORE UPDATE OR DELETE ON showroom_review_events
FOR EACH ROW EXECUTE FUNCTION prevent_showroom_review_event_mutation();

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
 source_name TEXT NOT NULL, source_url TEXT NOT NULL CHECK (source_url ~ '^https://'),
 verified_status TEXT NOT NULL DEFAULT 'pending' CHECK (verified_status IN ('pending','verified','rejected','expired')),
 valid_from DATE NOT NULL, valid_until DATE, checked_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 CHECK (valid_until IS NULL OR valid_until >= valid_from)
);
CREATE INDEX IF NOT EXISTS showroom_offers_lookup_idx ON showroom_variant_offers(showroom_id,variant_id,verified_status,valid_from DESC);

CREATE OR REPLACE VIEW current_verified_vehicle_prices AS SELECT p.*, (p.ex_showroom_price+p.road_tax+p.registration_fee+p.insurance+p.other_charges) AS indicative_on_road_price FROM vehicle_prices p WHERE p.verified_status='verified' AND p.valid_from<=CURRENT_DATE AND (p.valid_until IS NULL OR p.valid_until>=CURRENT_DATE);


-- Append-only review history for showroom price offers.
CREATE TABLE IF NOT EXISTS showroom_offer_review_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  offer_id UUID NOT NULL REFERENCES showroom_variant_offers(id) ON DELETE RESTRICT,
  reviewer_uid TEXT NOT NULL,
  decision TEXT NOT NULL CHECK (decision IN ('verified','rejected')),
  review_reason TEXT NOT NULL CHECK (char_length(review_reason) BETWEEN 10 AND 500),
  previous_status TEXT NOT NULL CHECK (previous_status IN ('pending','verified','rejected','expired')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS showroom_offer_review_events_offer_idx
  ON showroom_offer_review_events(offer_id,created_at DESC);

CREATE OR REPLACE FUNCTION prevent_showroom_offer_review_event_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Showroom offer review events are append-only';
END;
$$;
DROP TRIGGER IF EXISTS showroom_offer_review_events_immutable ON showroom_offer_review_events;
CREATE TRIGGER showroom_offer_review_events_immutable
BEFORE UPDATE OR DELETE ON showroom_offer_review_events
FOR EACH ROW EXECUTE FUNCTION prevent_showroom_offer_review_event_mutation();
