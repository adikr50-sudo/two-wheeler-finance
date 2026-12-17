const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function validateEnquiry(body, verifiedPhoneNumber) {
  const input = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
  const { customerName, phone, variantId = null, priceRecordId = null, locationId = null, requestedLoanAmount = null, consentVersion, consent } = input;
  const cleanName = typeof customerName === 'string' ? customerName.trim() : '';
  const cleanPhone = typeof phone === 'string' ? phone.trim() : '';

  if (cleanName.length < 2 || cleanName.length > 100) return { error: 'Enter a valid name' };
  if (!/^[6-9]\d{9}$/.test(cleanPhone)) return { error: 'Enter a valid Indian mobile number' };
  if (typeof verifiedPhoneNumber !== 'string' || verifiedPhoneNumber !== '+91' + cleanPhone) return { error: 'The submitted mobile number must match the verified sign-in number' };
  if (consent !== true || typeof consentVersion !== 'string' || consentVersion.length > 40 || !consentVersion.trim()) {
    return { error: 'Explicit privacy consent is required' };
  }
  for (const id of [variantId, priceRecordId, locationId]) {
    if (id !== null && (typeof id !== 'string' || !uuid.test(id))) return { error: 'Invalid record reference' };
  }
  const amountText = typeof requestedLoanAmount === 'number' ? String(requestedLoanAmount) : requestedLoanAmount;
  const amountValidType = requestedLoanAmount === null || typeof requestedLoanAmount === 'number' || typeof requestedLoanAmount === 'string';
  const amount = requestedLoanAmount === null ? null : Number(amountText);
  if (!amountValidType || (amount !== null && (!/^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.test(amountText) || !Number.isFinite(amount) || amount < 0 || amount > 100000000))) {
    return { error: 'Invalid requested amount' };
  }

  return {
    value: {
      customerName: cleanName,
      phoneE164: '+91' + cleanPhone,
      variantId,
      priceRecordId,
      locationId,
      requestedLoanAmount: amount,
      consentVersion: consentVersion.trim()
    }
  };
}
