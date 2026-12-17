export function calculateEMI({ principal, annualRate, months }) {
  const amount = Number(principal), rate = Number(annualRate), term = Number(months);
  if (!Number.isFinite(amount) || amount < 0) throw new RangeError('Principal must be non-negative');
  if (!Number.isFinite(rate) || rate < 0 || rate > 100) throw new RangeError('Annual rate must be between 0 and 100');
  if (!Number.isInteger(term) || term < 1 || term > 600) throw new RangeError('Months must be an integer between 1 and 600');
  if (amount === 0) return { emi: 0, totalPayment: 0, totalInterest: 0 };
  const monthlyRate = rate / 1200;
  const emi = monthlyRate === 0 ? amount / term : amount * monthlyRate * Math.pow(1 + monthlyRate, term) / (Math.pow(1 + monthlyRate, term) - 1);
  const totalPayment = emi * term;
  return { emi, totalPayment, totalInterest: totalPayment - amount };
}
export function calculateOnRoadPrice({ exShowroom, roadTax = 0, registration = 0, insurance = 0, otherCharges = 0 }) {
  const values = [exShowroom, roadTax, registration, insurance, otherCharges].map(Number);
  if (values.some(v => !Number.isFinite(v) || v < 0)) throw new RangeError('Price components must be non-negative');
  return values.reduce((sum, v) => sum + v, 0);
}
