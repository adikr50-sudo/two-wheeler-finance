function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + 'T00:00:00.000Z');
  return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0,10) === value;
}

export function validatePriceDecision(price, decision, reason) {
  const note = typeof reason === 'string' ? reason.trim() : '';
  if (!['verify','reject'].includes(decision)) return { error: 'Unsupported price review decision.' };
  if (note.length < 10 || note.length > 500) return { error: 'A review explanation between 10 and 500 characters is required.' };
  if (decision === 'reject') return { value: { reason: note } };
  if (!price || typeof price.source_name !== 'string' || !price.source_name.trim()) {
    return { error: 'A source name is required before verification.' };
  }
  let source;
  try {
    if (typeof price.source_url !== 'string' || !price.source_url.trim()) throw new TypeError('Missing source URL');
    source = new URL(price.source_url.trim());
  } catch { source = null; }
  if (!source || source.protocol !== 'https:' || !source.hostname || source.username || source.password) {
    return { error: 'A valid HTTPS source page without embedded credentials is required.' };
  }
  const from = typeof price.valid_from === 'string' ? price.valid_from : String(price.valid_from || '').slice(0,10);
  const until = price.valid_until == null ? null : (typeof price.valid_until === 'string' ? price.valid_until : String(price.valid_until).slice(0,10));
  if (!validDate(from) || (until && (!validDate(until) || until < from))) {
    return { error: 'Price validity dates are missing or invalid.' };
  }
  return { value: { reason: note } };
}
