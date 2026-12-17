# Vehicle and price data import guide

The database separates vehicle identity from location-specific prices.

## Import order
1. vehicle_brands
2. vehicle_models
3. vehicle_variants
4. locations
5. vehicle_prices

Every price row must include a named source, source URL where available, checked date, validity dates and verification status. Never mark dealer estimates, crowdsourced values or sample values as verified. On-road totals are ex-showroom price + road tax + registration + insurance + other declared charges. State/city/RTO and variant must match.

Used prices are separate records with condition used; include odometer reading when known. Do not mix used asking prices with new-vehicle ex-showroom prices.

## CSV template
brand,model,category,variant,model_year,state_code,state_name,city_name,rto_code,condition,ex_showroom_price,road_tax,registration_fee,insurance,other_charges,odometer_km,source_name,source_url,verified_status,valid_from,valid_until

## Important
No nationwide official live price feed is configured yet. Populate from licensed/authorized sources and verify before changing status to verified. Never present illustrative catalogue values as live quotes.
