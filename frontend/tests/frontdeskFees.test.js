import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createEmptyWalkinPayment,
  isWalkinPaymentReady,
  resolveFrontdeskFees,
  updateWalkinPayment,
} from '../src/lib/frontdeskFees.js';

test('new patients owe registration and consultation fees', () => {
  const fees = resolveFrontdeskFees(null, { isNewPatient: true });

  assert.equal(fees.registrationFee, 100);
  assert.equal(fees.consultationFee, 100);
});

test('existing patients are never charged registration again', () => {
  const fees = resolveFrontdeskFees({ lastVisitAt: '' });

  assert.equal(fees.registrationFee, 0);
  assert.equal(fees.consultationFee, 100);
});

test('existing patients seen within six months owe no consultation fee', () => {
  const recentVisit = new Date();
  recentVisit.setDate(recentVisit.getDate() - 1);
  const fees = resolveFrontdeskFees({ lastVisitAt: recentVisit.toISOString() });

  assert.equal(fees.registrationFee, 0);
  assert.equal(fees.consultationFee, 0);
});

test('payment readiness requires a valid amount, method, and transaction reference when needed', () => {
  const fees = { registrationFee: 100, consultationFee: 100 };
  const payment = { payment_amount: '100', payment_method: 'cash', transaction_id: '' };

  assert.equal(isWalkinPaymentReady(fees, { ...payment, payment_amount: '' }), false);
  assert.equal(isWalkinPaymentReady(fees, payment), true);
  assert.equal(isWalkinPaymentReady(fees, { ...payment, payment_method: 'mobile_money' }), false);
  assert.equal(isWalkinPaymentReady(fees, {
    ...payment,
    payment_method: 'mobile_money',
    transaction_id: 'TX-123',
  }), true);
  assert.equal(isWalkinPaymentReady(fees, {
    ...payment,
    payment_method: 'mobile_money',
    transaction_id: '',
  }), false);
  assert.equal(isWalkinPaymentReady(fees, { ...payment, payment_amount: '201' }), false);
});

test('insurance readiness requires a valid policy, covered amount, and expiry date', () => {
  const fees = { registrationFee: 100, consultationFee: 100 };
  const payment = {
    ...createEmptyWalkinPayment('100'),
    payment_method: 'insurance',
    insurance: {
      insurance_type: 'Glico',
      insurance_number: 'MEM-123',
      expiry_date: '2027-12-31',
      insurance_covered_amount: '100',
    },
  };

  assert.equal(isWalkinPaymentReady(fees, payment), true);
  assert.equal(isWalkinPaymentReady(fees, {
    ...payment,
    insurance: { ...payment.insurance, insurance_number: '' },
  }), false);
  assert.equal(isWalkinPaymentReady(fees, {
    ...payment,
    insurance: { ...payment.insurance, insurance_covered_amount: '50' },
  }), false);
});

test('insurance coverage amount updates the bill payment amount', () => {
  const payment = createEmptyWalkinPayment();
  const updatedPayment = updateWalkinPayment(payment, 'insurance_covered_amount', '75');

  assert.equal(updatedPayment.payment_amount, '75');
  assert.equal(updatedPayment.insurance.insurance_covered_amount, '75');
});

test('no-fee visits are ready only when zero is recorded', () => {
  const fees = { registrationFee: 0, consultationFee: 0 };

  assert.equal(isWalkinPaymentReady(fees, { payment_amount: '0' }), true);
  assert.equal(isWalkinPaymentReady(fees, { payment_amount: '' }), false);
});
