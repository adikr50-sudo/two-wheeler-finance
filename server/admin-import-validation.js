const entityTypes = new Set(['brand','model','variant','location','price','image','showroom']);

export function validateImportBatch(body) {
  const input = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
  const sourceName = typeof input.sourceName === 'string' ? input.sourceName.trim() : '';
  const sourceUrl = typeof input.sourceUrl === 'string' ? input.sourceUrl.trim() : '';
  const sourceLicense = typeof input.sourceLicense === 'string' ? input.sourceLicense.trim().slice(0, 500) : null;
  const notes = typeof input.notes === 'string' ? input.notes.trim().slice(0, 2000) : null;
  if (sourceName.length < 2 || sourceName.length > 160) return { error: 'A valid source name is required.' };
  let parsedUrl;
  try { parsedUrl = new URL(sourceUrl); } catch { return { error: 'A valid HTTPS source URL is required.' }; }
  if (parsedUrl.protocol !== 'https:' || sourceUrl.length > 2048) return { error: 'A valid HTTPS source URL is required.' };
  return { value: { sourceName, sourceUrl, sourceLicense, notes } };
}

export function validateImportRows(rows) {
  if (!Array.isArray(rows) || rows.length < 1 || rows.length > 500) {
    return { error: 'Submit between 1 and 500 import rows.' };
  }
  const normalized = [];
  for (const row of rows) {
    if (!row || typeof row !== 'object' || Array.isArray(row) || !entityTypes.has(row.entityType) ||
        !row.rawRecord || typeof row.rawRecord !== 'object' || Array.isArray(row.rawRecord)) {
      return { error: 'Each row needs a supported entityType and a rawRecord object.' };
    }
    let serialized;
    try { serialized = JSON.stringify(row.rawRecord); } catch { return { error: 'An import row is not valid JSON.' }; }
    if (Buffer.byteLength(serialized, 'utf8') > 20000) return { error: 'An import row exceeds the 20 KB limit.' };
    normalized.push({ entityType: row.entityType, rawRecord: JSON.parse(serialized) });
  }
  return { value: normalized };
}

export function validateImportReview(body) {
  const input = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
  const { status, normalizedRecord, validationErrors } = input;
  if (!['validated','approved','rejected'].includes(status)) return { error: 'Invalid review decision.' };
  if (normalizedRecord !== undefined && (!normalizedRecord || typeof normalizedRecord !== 'object' || Array.isArray(normalizedRecord))) {
    return { error: 'Normalized record must be an object.' };
  }
  if (validationErrors !== undefined && (!Array.isArray(validationErrors) || validationErrors.length > 50 || validationErrors.some(x => typeof x !== 'string' || x.length > 500))) {
    return { error: 'Validation errors must be an array of up to 50 text messages, each at most 500 characters.' };
  }
  if (status === 'validated' && (!normalizedRecord || (validationErrors ?? []).length > 0)) {
    return { error: 'A reviewed normalized record with no validation errors is required.' };
  }
  return { value: { status, normalizedRecord, validationErrors } };
}

const requiredTextFields = {
  brand: ['name'],
  model: ['brand','model','category'],
  variant: ['brand','model','variant'],
  location: ['state_code','state_name','city_name'],
  price: ['brand','model','variant','state_code','city_name','condition','source_name','source_url','valid_from'],
  image: ['brand','model','image_url','source_name','source_url'],
  showroom: ['name','address','city','state','source_name','source_url']
};

function isValidDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

function isHttpsUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && Boolean(url.hostname) && !url.username && !url.password;
  } catch {
    return false;
  }
}

export function validateNormalizedImportRecord(entityType, record) {
  if (!entityTypes.has(entityType)) return { error: 'Unsupported import entity type.' };
  if (!record || typeof record !== 'object' || Array.isArray(record)) return { error: 'Normalized record must be an object.' };
  const missing = (requiredTextFields[entityType] || []).filter(key =>
    typeof record[key] !== 'string' || record[key].trim().length === 0
  );
  if (missing.length) return { error: `Missing required fields: ${missing.join(', ')}.` };
  if (entityType === 'model' && !['bike','scooter','car','commercial'].includes(record.category)) {
    return { error: 'Model category must be bike, scooter, car or commercial.' };
  }
  if (entityType === 'variant' && record.model_year !== undefined &&
      (!Number.isInteger(Number(record.model_year)) || Number(record.model_year) < 1950 || Number(record.model_year) > new Date().getUTCFullYear() + 2)) {
    return { error: 'Variant model_year must be a valid year.' };
  }
  if (entityType === 'variant') {
    for (const field of ['engine_cc','battery_kwh','seating_capacity']) {
      if (record[field] !== undefined && record[field] !== null &&
          (!Number.isFinite(Number(record[field])) || Number(record[field]) < 0 || (field === 'seating_capacity' && !Number.isInteger(Number(record[field]))))) {
        return { error: field + ' must be a non-negative number.' };
      }
    }
    if (record.transmission !== undefined && (typeof record.transmission !== 'string' || record.transmission.length > 40)) {
      return { error: 'transmission must be text up to 40 characters.' };
    }
  }
  if (entityType === 'location' && !/^[A-Z]{2,3}-[A-Z0-9]{1,4}$/.test(record.state_code)) {
    return { error: 'Location state_code must use the normalized state-code format.' };
  }
  if (entityType === 'showroom') {
    if (!isHttpsUrl(record.source_url)) return { error: 'Showroom source_url must be a valid HTTPS URL.' };
    if (record.phone !== undefined && (typeof record.phone !== 'string' || record.phone.length > 30)) return { error: 'Showroom phone must be text up to 30 characters.' };
    if (record.district_name !== undefined && (typeof record.district_name !== 'string' || record.district_name.length > 100)) return { error: 'Showroom district_name must be text up to 100 characters.' };
    if (record.pincode !== undefined && record.pincode !== '' && !/^\d{6}$/.test(String(record.pincode))) return { error: 'Showroom PIN code must contain exactly six digits.' };
    for (const field of ['latitude','longitude']) {
      if (record[field] !== undefined && record[field] !== null && !Number.isFinite(Number(record[field]))) return { error: 'Showroom coordinates must be numeric.' };
    }
    if (record.latitude !== undefined && (Number(record.latitude) < -90 || Number(record.latitude) > 90)) return { error: 'Showroom latitude is out of range.' };
    if (record.longitude !== undefined && (Number(record.longitude) < -180 || Number(record.longitude) > 180)) return { error: 'Showroom longitude is out of range.' };
    if (record.brand_names !== undefined && (!Array.isArray(record.brand_names) || record.brand_names.length > 30 || record.brand_names.some(name => typeof name !== 'string' || !name.trim()))) return { error: 'brand_names must be an array of up to 30 brand names.' };
  }
  if (entityType === 'price') {
    if (!['new','used'].includes(record.condition)) return { error: 'Price condition must be new or used.' };
    if (!Number.isFinite(Number(record.ex_showroom_price)) || Number(record.ex_showroom_price) < 0) {
      return { error: 'ex_showroom_price must be a non-negative number.' };
    }
    for (const field of ['road_tax','registration_fee','insurance','other_charges','odometer_km']) {
      if (record[field] !== undefined && (!Number.isFinite(Number(record[field])) || Number(record[field]) < 0 || (field === 'odometer_km' && !Number.isInteger(Number(record[field]))))) {
        return { error: `${field} must be a non-negative number.` };
      }
    }
    if (!isValidDate(record.valid_from)) return { error: 'valid_from must be a real date in YYYY-MM-DD format.' };
    if (record.valid_until !== undefined && record.valid_until !== null && record.valid_until !== '' &&
        (!isValidDate(record.valid_until) || record.valid_until < record.valid_from)) {
      return { error: 'valid_until must be a valid date on or after valid_from.' };
    }
    if (record.verified_status !== undefined && record.verified_status !== 'pending') return { error: 'Imported prices must start as pending.' };
  }
  if (entityType === 'image') {
    if (record.angle_label !== undefined && (typeof record.angle_label !== 'string' || record.angle_label.trim().length > 60)) {
      return { error: 'angle_label must be text up to 60 characters.' };
    }
    if (record.sort_order !== undefined && (!Number.isInteger(Number(record.sort_order)) || Number(record.sort_order) < 0 || Number(record.sort_order) > 10000)) {
      return { error: 'sort_order must be a non-negative integer up to 10000.' };
    }
  }
  if (entityType === 'image' && !isHttpsUrl(record.image_url)) return { error: 'Image URL must be a valid HTTPS URL.' };
  if (['price','image'].includes(entityType) && !isHttpsUrl(record.source_url)) {
    return { error: 'Source URL must be a valid HTTPS URL.' };
  }
  return { value: record };
}
