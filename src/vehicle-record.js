export function mapVehicleRecord(v, index = 0) {
  const fuelTypes = Array.isArray(v.fuel_types) ? v.fuel_types.filter(Boolean) : [];
  return {
    id: v.variant_id || ('live-' + index),
    variantId: v.variant_id || null,
    priceRecordId: v.price_record_id || null,
    locationId: v.location_id || null,
    name: [v.brand, v.model, v.variant_name].filter(Boolean).join(' '),
    type: /scoot/i.test(v.category) ? 'Scooter' : /commercial/i.test(v.category) ? 'Commercial' : /car/i.test(v.category) ? 'Car' : 'Bike',
    brand: v.brand || 'Vehicle',
    price: Number(v.indicative_on_road_price || v.ex_showroom_price || 0),
    fuel: fuelTypes.length ? fuelTypes.join(' / ') : 'Not listed',
    engineCc: v.engine_cc == null ? null : Number(v.engine_cc),
    batteryKwh: v.battery_kwh == null ? null : Number(v.battery_kwh),
    transmission: v.transmission || '',
    modelYear: v.model_year == null ? null : Number(v.model_year),
    odometerKm: v.odometer_km == null ? null : Number(v.odometer_km),
    condition: v.condition || 'new',
    seatingCapacity: v.seating_capacity == null ? null : Number(v.seating_capacity),
    imageUrl: v.image_url || '',
    imageVerified: Boolean(v.image_url && v.image_source_name && v.image_source_url && v.image_checked_at),
    imageSourceName: v.image_source_name || '',
    imageSourceUrl: v.image_source_url || '',
    imageCheckedAt: v.image_checked_at || null,
    gallery: Array.isArray(v.gallery) ? v.gallery : [],
    colours: Array.isArray(v.colours) ? v.colours : [],
    sourceName: v.source_name || '',
    sourceUrl: v.source_url || ''
  };
}
