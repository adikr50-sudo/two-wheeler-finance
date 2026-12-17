# India starter vehicle catalogue

Run `schema.sql`, then migrations `002` and `003`, then `seed_vehicle_catalog.sql`, followed by migrations `004` and `005`.

This seed adds 35 commonly listed Indian-market model names across motorcycles, scooters and cars. It is a **model-name starter catalogue**, not a complete list of every variant sold in India. Variant names, model years, engine/battery specifications and discontinued status should be imported from manufacturer sources before production use.

## Price integrity rules

- The seed intentionally contains **no vehicle prices**.
- Do not estimate or fabricate state/city on-road prices.
- Import a price into `vehicle_prices` only with its exact variant, state, city/RTO, condition (`new` or `used`), source name/URL, validity date and checked date.
- Imported prices start with `verified_status='pending'`.
- Only a reviewer should change a row to `verified` after checking the source. Migration `005` requires an HTTPS source URL for every verified price. The public API view `current_verified_vehicle_prices` excludes pending, rejected and expired prices.
- Used-vehicle records must include odometer reading where available and should identify the inspection/valuation source. A used-vehicle asking price is not an official valuation.
- Active gallery photos require a verification timestamp. Model hero images require source name, HTTPS source page and checked timestamp. Unverified active gallery images are deactivated by migration `005`.

## Next production data work

1. Add complete state/UT and RTO master data.
2. Import exact variant and model-year data from manufacturer catalogues.
3. Establish licensed/authorized price sources for each city/RTO.
4. Add an admin review screen and audit trail before publishing verified records.
