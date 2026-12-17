const allowedKeys = new Set(['category','search','state','city','condition','page','perPage']);

function optionalText(value, field, maxLength) {
  if (value === undefined) return { value: undefined };
  if (typeof value !== 'string') return { error: 'Invalid ' + field + ' filter' };
  if (/[\u0000-\u001f\u007f]/.test(value)) {
    return { error: 'Invalid ' + field + ' filter' };
  }
  const clean = value.trim();
  if (!clean || clean.length > maxLength) {
    return { error: 'Invalid ' + field + ' filter' };
  }
  return { value: clean };
}

export function validateVehicleQuery(query) {
  if (!query || typeof query !== 'object' || Array.isArray(query)) {
    return { error: 'Invalid vehicle filters' };
  }
  for (const key of Object.keys(query)) {
    if (!allowedKeys.has(key)) return { error: 'Unsupported vehicle filter' };
  }

  const condition = query.condition === undefined ? 'new' : query.condition;
  if (typeof condition !== 'string' || !['new', 'used'].includes(condition)) {
    return { error: 'Invalid condition' };
  }

  const category = optionalText(query.category, 'category', 40);
  const search = optionalText(query.search, 'search', 80);
  const state = optionalText(query.state, 'state', 80);
  const city = optionalText(query.city, 'city', 80);
  for (const result of [category, search, state, city]) {
    if (result.error) return { error: result.error };
  }

  const page = query.page === undefined ? 1 : Number(query.page);
  const perPage = query.perPage === undefined ? 24 : Number(query.perPage);
  if (!Number.isSafeInteger(page) || page < 1 || page > 100000) return { error: 'Invalid page' };
  if (!Number.isSafeInteger(perPage) || perPage < 1 || perPage > 100) return { error: 'Invalid perPage' };

  return {
    value: {
      condition,
      category: category.value?.toLowerCase(),
      search: search.value,
      state: state.value,
      city: city.value,
      page,
      perPage
    }
  };
}
