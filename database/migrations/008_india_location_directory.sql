-- Add official administrative and postal identifiers to the location directory.
ALTER TABLE locations ADD COLUMN IF NOT EXISTS district_name TEXT;
ALTER TABLE locations ADD COLUMN IF NOT EXISTS pincode VARCHAR(10);
ALTER TABLE locations ADD COLUMN IF NOT EXISTS lgd_code TEXT;
ALTER TABLE locations ADD COLUMN IF NOT EXISTS source_name TEXT;
ALTER TABLE locations ADD COLUMN IF NOT EXISTS source_url TEXT;
CREATE INDEX IF NOT EXISTS locations_state_district_city_idx
  ON locations(LOWER(state_name),LOWER(district_name),LOWER(city_name));
CREATE INDEX IF NOT EXISTS locations_pincode_idx
  ON locations(pincode) WHERE pincode IS NOT NULL;
CREATE INDEX IF NOT EXISTS locations_lgd_code_idx
  ON locations(lgd_code) WHERE lgd_code IS NOT NULL;
