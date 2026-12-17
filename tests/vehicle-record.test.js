import test from 'node:test';
import assert from 'node:assert/strict';
import { mapVehicleRecord } from '../src/vehicle-record.js';

test('maps verified vehicle records with their real fuel and engine details', () => {
  const vehicle = mapVehicleRecord({
    variant_id: 'variant-1', brand: 'Example', model: 'City', variant_name: 'ZX',
    category: 'car', fuel_types: ['Petrol', 'CNG'], engine_cc: '1498',
    transmission: 'Manual', model_year: 2026, seating_capacity: 5,
    indicative_on_road_price: '1250000', condition: 'new'
  });
  assert.equal(vehicle.name, 'Example City ZX');
  assert.equal(vehicle.fuel, 'Petrol / CNG');
  assert.equal(vehicle.engineCc, 1498);
  assert.equal(vehicle.transmission, 'Manual');
  assert.equal(vehicle.modelYear, 2026);
  assert.equal(vehicle.seatingCapacity, 5);
  assert.equal(vehicle.price, 1250000);
});

test('maps used vehicle odometer and battery data without inventing missing values', () => {
  const vehicle = mapVehicleRecord({
    variant_id: 'variant-2', category: 'scooter', fuel_types: ['Electric'],
    battery_kwh: '3.2', odometer_km: 12450, condition: 'used',
    ex_showroom_price: '65000'
  });
  assert.equal(vehicle.type, 'Scooter');
  assert.equal(vehicle.batteryKwh, 3.2);
  assert.equal(vehicle.odometerKm, 12450);
  assert.equal(vehicle.condition, 'used');
  assert.equal(vehicle.engineCc, null);
  assert.equal(vehicle.modelYear, null);
});

test('uses neutral fallbacks for incomplete catalogue data', () => {
  const vehicle = mapVehicleRecord({}, 7);
  assert.equal(vehicle.id, 'live-7');
  assert.equal(vehicle.fuel, 'Not listed');
  assert.equal(vehicle.price, 0);
  assert.deepEqual(vehicle.gallery, []);
});

test('keeps commercial vehicles separate from passenger cars', () => {
  assert.equal(mapVehicleRecord({ category: 'commercial' }).type, 'Commercial');
  assert.equal(mapVehicleRecord({ category: 'car' }).type, 'Car');
});


test('does not mark a vehicle image as verified without complete photo provenance', () => {
  const missingSource = mapVehicleRecord({ image_url: 'https://images.example/vehicle.webp' });
  assert.equal(missingSource.imageVerified, false);
  const verified = mapVehicleRecord({
    image_url: 'https://images.example/vehicle.webp',
    image_source_name: 'Manufacturer',
    image_source_url: 'https://manufacturer.example/model',
    image_checked_at: '2026-12-18T00:00:00Z'
  });
  assert.equal(verified.imageVerified, true);
  assert.equal(verified.imageSourceName, 'Manufacturer');
});
