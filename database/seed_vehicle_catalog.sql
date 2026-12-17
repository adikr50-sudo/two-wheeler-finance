-- Bharat Finance starter catalogue (vehicle model names only; deliberately no fabricated prices).
-- All prices must be imported separately into vehicle_prices with source_name, source_url,
-- valid_from, location/RTO and verified_status='pending'. Only verified rows are public.
WITH brands(name) AS (
  VALUES
  ('Hero'),('Honda'),('TVS'),('Bajaj'),('Suzuki'),('Yamaha'),('Royal Enfield'),
  ('Ather'),('Ola Electric'),('Maruti Suzuki'),('Tata'),('Hyundai'),('Mahindra'),
  ('Kia'),('Toyota'),('Renault'),('Nissan'),('MG'),('Skoda'),('Volkswagen')
)
INSERT INTO vehicle_brands(name)
SELECT name FROM brands
ON CONFLICT(name) DO NOTHING;

WITH catalogue(brand, model, category, fuels) AS (
  VALUES
  ('Hero','Splendor Plus','bike',ARRAY['Petrol']),
  ('Hero','HF Deluxe','bike',ARRAY['Petrol']),
  ('Hero','Passion Plus','bike',ARRAY['Petrol']),
  ('Honda','Shine 125','bike',ARRAY['Petrol']),
  ('Honda','SP 125','bike',ARRAY['Petrol']),
  ('Bajaj','Pulsar 125','bike',ARRAY['Petrol']),
  ('Bajaj','Pulsar NS200','bike',ARRAY['Petrol']),
  ('TVS','Apache RTR 160','bike',ARRAY['Petrol']),
  ('TVS','Raider 125','bike',ARRAY['Petrol']),
  ('Royal Enfield','Classic 350','bike',ARRAY['Petrol']),
  ('Royal Enfield','Hunter 350','bike',ARRAY['Petrol']),
  ('Yamaha','FZ-S FI','bike',ARRAY['Petrol']),
  ('Honda','Activa 6G','scooter',ARRAY['Petrol']),
  ('Honda','Dio','scooter',ARRAY['Petrol']),
  ('TVS','Jupiter 110','scooter',ARRAY['Petrol']),
  ('TVS','Ntorq 125','scooter',ARRAY['Petrol']),
  ('Suzuki','Access 125','scooter',ARRAY['Petrol']),
  ('Hero','Destini 125','scooter',ARRAY['Petrol']),
  ('Ather','450X','scooter',ARRAY['Electric']),
  ('Ola Electric','S1 Pro','scooter',ARRAY['Electric']),
  ('Maruti Suzuki','Alto K10','car',ARRAY['Petrol','CNG']),
  ('Maruti Suzuki','Swift','car',ARRAY['Petrol','CNG']),
  ('Maruti Suzuki','Baleno','car',ARRAY['Petrol','CNG']),
  ('Tata','Punch','car',ARRAY['Petrol','CNG','Electric']),
  ('Tata','Nexon','car',ARRAY['Petrol','Diesel','Electric']),
  ('Hyundai','Exter','car',ARRAY['Petrol','CNG']),
  ('Hyundai','Creta','car',ARRAY['Petrol','Diesel']),
  ('Mahindra','Bolero','car',ARRAY['Diesel']),
  ('Mahindra','Scorpio-N','car',ARRAY['Petrol','Diesel']),
  ('Kia','Sonet','car',ARRAY['Petrol','Diesel']),
  ('Toyota','Glanza','car',ARRAY['Petrol','CNG']),
  ('Toyota','Innova Crysta','car',ARRAY['Diesel']),
  ('Renault','Kwid','car',ARRAY['Petrol']),
  ('Nissan','Magnite','car',ARRAY['Petrol']),
  ('MG','Comet EV','car',ARRAY['Electric'])
)
INSERT INTO vehicle_models(brand_id,name,category,fuel_types)
SELECT b.id,c.model,c.category,c.fuels
FROM catalogue c
JOIN vehicle_brands b ON b.name=c.brand
ON CONFLICT(brand_id,name) DO UPDATE
SET category=EXCLUDED.category,fuel_types=EXCLUDED.fuel_types,is_active=true;
