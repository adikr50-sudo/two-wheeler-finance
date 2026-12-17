import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateEMI, calculateOnRoadPrice } from '../src/finance.js';
test('zero interest divides principal evenly',()=>assert.equal(calculateEMI({principal:120000,annualRate:0,months:12}).emi,10000));
test('reducing-balance EMI returns valid totals',()=>{const x=calculateEMI({principal:100000,annualRate:12,months:12});assert.ok(x.emi>8800&&x.emi<8900);assert.ok(x.totalInterest>0);});
test('zero principal returns zero',()=>assert.deepEqual(calculateEMI({principal:0,annualRate:10,months:24}),{emi:0,totalPayment:0,totalInterest:0}));
test('invalid loan values are rejected',()=>{assert.throws(()=>calculateEMI({principal:-1,annualRate:10,months:12}),RangeError);assert.throws(()=>calculateEMI({principal:1000,annualRate:10,months:0}),RangeError);});
test('on-road total includes every charge',()=>assert.equal(calculateOnRoadPrice({exShowroom:100000,roadTax:8000,registration:1500,insurance:6000,otherCharges:500}),116000));
test('negative charges are rejected',()=>assert.throws(()=>calculateOnRoadPrice({exShowroom:100000,roadTax:-5}),RangeError));
