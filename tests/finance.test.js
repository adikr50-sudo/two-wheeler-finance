import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateEMI, calculateOnRoadPrice, buildAmortizationSchedule, calculateEMIBurden } from '../src/finance.js';
test('zero interest divides principal evenly',()=>assert.equal(calculateEMI({principal:120000,annualRate:0,months:12}).emi,10000));
test('reducing-balance EMI returns valid totals',()=>{const x=calculateEMI({principal:100000,annualRate:12,months:12});assert.ok(x.emi>8800&&x.emi<8900);assert.ok(x.totalInterest>0);});
test('zero principal returns zero',()=>assert.deepEqual(calculateEMI({principal:0,annualRate:10,months:24}),{emi:0,totalPayment:0,totalInterest:0}));
test('invalid loan values are rejected',()=>{assert.throws(()=>calculateEMI({principal:-1,annualRate:10,months:12}),RangeError);assert.throws(()=>calculateEMI({principal:1000,annualRate:10,months:0}),RangeError);});
test('on-road total includes every charge',()=>assert.equal(calculateOnRoadPrice({exShowroom:100000,roadTax:8000,registration:1500,insurance:6000,otherCharges:500}),116000));
test('negative charges are rejected',()=>assert.throws(()=>calculateOnRoadPrice({exShowroom:100000,roadTax:-5}),RangeError));

test('amortization schedule has one reducing-balance row per month', () => {
  const rows = buildAmortizationSchedule({ principal: 120000, annualRate: 12, months: 12 });
  assert.equal(rows.length, 12);
  assert.equal(rows[0].month, 1);
  assert.ok(rows[0].interest > rows[11].interest);
  assert.ok(rows[0].closingBalance < 120000);
  assert.equal(rows[11].closingBalance, 0);
  assert.ok(Math.abs(rows.reduce((sum, row) => sum + row.principal, 0) - 120000) < 0.02);
});
test('zero-interest schedule repays equal principal each month', () => {
  const rows = buildAmortizationSchedule({ principal: 12000, annualRate: 0, months: 12 });
  assert.equal(rows[0].interest, 0);
  assert.equal(rows[0].principal, 1000);
  assert.equal(rows[11].closingBalance, 0);
});
test('amortization rejects invalid inputs', () => {
  assert.throws(() => buildAmortizationSchedule({ principal: 1000, annualRate: 10, months: 0 }), RangeError);
});


test('EMI burden combines existing and proposed instalments', () => {
  const result = calculateEMIBurden({ monthlyIncome: 50000, existingEmis: 5000, proposedEmi: 10000 });
  assert.deepEqual(result, { totalEmis: 15000, remainingIncome: 35000, burdenPercent: 30 });
});
test('EMI burden rejects zero income and negative commitments', () => {
  assert.throws(() => calculateEMIBurden({ monthlyIncome: 0 }), RangeError);
  assert.throws(() => calculateEMIBurden({ monthlyIncome: 30000, existingEmis: -1 }), RangeError);
});
