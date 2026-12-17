export function validateShowroomDecision(body) {
  const input = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
  if (!['verify','reject'].includes(input.decision)) return { error: 'Decision must be verify or reject.' };
  const reviewReason = typeof input.reviewReason === 'string' ? input.reviewReason.trim() : '';
  if (reviewReason.length < 10 || reviewReason.length > 500) {
    return { error: 'Review reason must be between 10 and 500 characters.' };
  }
  return { value: { decision: input.decision, reviewReason } };
}
