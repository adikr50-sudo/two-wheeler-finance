-- Bharat Finance: controlled vehicle-data imports and immutable price-review history.
-- Apply after schema.sql and migrations 002/003.
-- Imported records remain staging-only until an authorized reviewer validates them.

CREATE TABLE IF NOT EXISTS vehicle_import_batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_name TEXT NOT NULL CHECK (length(trim(source_name)) BETWEEN 2 AND 160),
  source_url TEXT NOT NULL CHECK (source_url ~ '^https://'),
  source_license TEXT,
  imported_by TEXT NOT NULL,
  imported_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','reviewing','completed','rejected')),
  row_count INTEGER NOT NULL DEFAULT 0 CHECK (row_count >= 0),
  notes TEXT
);

CREATE TABLE IF NOT EXISTS vehicle_import_rows (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id UUID NOT NULL REFERENCES vehicle_import_batches(id) ON DELETE RESTRICT,
  row_number INTEGER NOT NULL CHECK (row_number > 0),
  entity_type TEXT NOT NULL CHECK (entity_type IN ('brand','model','variant','location','price','image')),
  raw_record JSONB NOT NULL CHECK (jsonb_typeof(raw_record) = 'object'),
  normalized_record JSONB,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','validated','approved','rejected')),
  validation_errors JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(validation_errors) = 'array'),
  reviewed_by TEXT,
  reviewed_at TIMESTAMPTZ,
  review_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (batch_id,row_number)
);
CREATE INDEX IF NOT EXISTS idx_vehicle_import_rows_review
  ON vehicle_import_rows(status,entity_type,created_at);
CREATE INDEX IF NOT EXISTS idx_vehicle_import_rows_batch
  ON vehicle_import_rows(batch_id,row_number);

-- Audit log records every change to a price row, including corrections after publication.
CREATE TABLE IF NOT EXISTS vehicle_price_review_events (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  price_id UUID NOT NULL,
  event_type TEXT NOT NULL CHECK (event_type IN ('created','price_changed','status_changed','validity_changed','source_changed','other_update')),
  old_record JSONB,
  new_record JSONB NOT NULL,
  reviewer_uid TEXT,
  review_reason TEXT,
  database_actor TEXT NOT NULL DEFAULT session_user,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_price_review_events_price
  ON vehicle_price_review_events(price_id,occurred_at DESC);

CREATE OR REPLACE FUNCTION audit_vehicle_price_change()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  event_kind TEXT := 'other_update';
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO vehicle_price_review_events
      (price_id,event_type,new_record,reviewer_uid,review_reason)
    VALUES
      (NEW.id,'created',to_jsonb(NEW),NULLIF(current_setting('app.reviewer_uid',true),''),
       NULLIF(current_setting('app.review_reason',true),''));
    RETURN NEW;
  END IF;

  IF ROW(OLD.ex_showroom_price,OLD.road_tax,OLD.registration_fee,OLD.insurance,OLD.other_charges,OLD.odometer_km)
     IS DISTINCT FROM
     ROW(NEW.ex_showroom_price,NEW.road_tax,NEW.registration_fee,NEW.insurance,NEW.other_charges,NEW.odometer_km) THEN
    event_kind := 'price_changed';
  ELSIF OLD.verified_status IS DISTINCT FROM NEW.verified_status THEN
    event_kind := 'status_changed';
  ELSIF ROW(OLD.valid_from,OLD.valid_until) IS DISTINCT FROM ROW(NEW.valid_from,NEW.valid_until) THEN
    event_kind := 'validity_changed';
  ELSIF ROW(OLD.source_name,OLD.source_url) IS DISTINCT FROM ROW(NEW.source_name,NEW.source_url) THEN
    event_kind := 'source_changed';
  END IF;

  INSERT INTO vehicle_price_review_events
    (price_id,event_type,old_record,new_record,reviewer_uid,review_reason)
  VALUES
    (NEW.id,event_kind,to_jsonb(OLD),to_jsonb(NEW),
     NULLIF(current_setting('app.reviewer_uid',true),''),
     NULLIF(current_setting('app.review_reason',true),''));
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_vehicle_price_change ON vehicle_prices;
CREATE TRIGGER trg_audit_vehicle_price_change
AFTER INSERT OR UPDATE ON vehicle_prices
FOR EACH ROW EXECUTE FUNCTION audit_vehicle_price_change();

-- Prevent ordinary application roles from altering audit history.
CREATE OR REPLACE FUNCTION prevent_vehicle_price_audit_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'vehicle price review history is append-only';
END;
$$;
DROP TRIGGER IF EXISTS trg_vehicle_price_audit_immutable ON vehicle_price_review_events;
CREATE TRIGGER trg_vehicle_price_audit_immutable
BEFORE UPDATE OR DELETE ON vehicle_price_review_events
FOR EACH ROW EXECUTE FUNCTION prevent_vehicle_price_audit_mutation();

COMMENT ON TABLE vehicle_import_batches IS
  'Source-tracked import batches. Imported data is not public until validated and approved.';
COMMENT ON TABLE vehicle_import_rows IS
  'Raw and normalized catalogue rows with validation errors and reviewer decisions.';
COMMENT ON TABLE vehicle_price_review_events IS
  'Append-only history of price creation, correction, validity and publication-status changes.';
