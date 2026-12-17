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

export function buildAmortizationSchedule({ principal, annualRate, months }) {
  const amount = Number(principal), rate = Number(annualRate), term = Number(months);
  if (!Number.isFinite(amount) || amount < 0) throw new RangeError('Principal must be non-negative');
  if (!Number.isFinite(rate) || rate < 0 || rate > 100) throw new RangeError('Annual rate must be between 0 and 100');
  if (!Number.isInteger(term) || term < 1 || term > 600) throw new RangeError('Months must be an integer between 1 and 600');
  if (amount === 0) return [];
  const monthlyRate = rate / 1200;
  const payment = calculateEMI({ principal: amount, annualRate: rate, months: term }).emi;
  let balance = amount;
  return Array.from({ length: term }, (_, index) => {
    const openingBalance = balance;
    const interest = openingBalance * monthlyRate;
    const principalPaid = Math.min(openingBalance, Math.max(0, payment - interest));
    balance = Math.max(0, openingBalance - principalPaid);
    if (index === term - 1 || balance < 0.005) balance = 0;
    return {
      month: index + 1,
      openingBalance: Math.round(openingBalance * 100) / 100,
      emi: Math.round((principalPaid + interest) * 100) / 100,
      principal: Math.round(principalPaid * 100) / 100,
      interest: Math.round(interest * 100) / 100,
      closingBalance: Math.round(balance * 100) / 100
    };
  });
}


export function calculateEMIBurden({ monthlyIncome, existingEmis = 0, proposedEmi = 0 }) {
  const income = Number(monthlyIncome), existing = Number(existingEmis), proposed = Number(proposedEmi);
  if (!Number.isFinite(income) || income <= 0) throw new RangeError('Monthly income must be greater than zero');
  if (!Number.isFinite(existing) || existing < 0) throw new RangeError('Existing EMIs must be non-negative');
  if (!Number.isFinite(proposed) || proposed < 0) throw new RangeError('Proposed EMI must be non-negative');
  const totalEmis = existing + proposed;
  return {
    totalEmis: Math.round(totalEmis * 100) / 100,
    remainingIncome: Math.round((income - totalEmis) * 100) / 100,
    burdenPercent: Math.round((totalEmis / income) * 10000) / 100
  };
}
