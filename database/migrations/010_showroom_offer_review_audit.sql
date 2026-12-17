-- Append-only audit history for showroom price offer verification decisions.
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
