const entityTypes = new Set(['brand','model','variant','location','price','image']);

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
