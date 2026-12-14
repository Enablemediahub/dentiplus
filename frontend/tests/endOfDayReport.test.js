import assert from 'node:assert/strict';
import test from 'node:test';
import { createDailyReportWhatsAppMessage, getPaymentProcedureGroups } from '../src/lib/endOfDayReport.js';

test('groups patient payments and store sales by method with matching totals', () => {
  const { groups } = getPaymentProcedureGroups({
    payments: [
      { paymentId: 1, method: 'cash', amount: 40, time: '2026-12-13 09:00:00' },
      { paymentId: 2, method: 'pos_momo', amount: 25, time: '2026-12-13 10:00:00' },
    ],
    storeSales: [
      { saleId: 4, method: 'cash', amount: 10, time: '2026-12-13 09:30:00', items: '2 x Gloves' },
    ],
  });

  assert.deepEqual(groups.map(({ method, count, amount }) => ({ method, count, amount })), [
    { method: 'cash', count: 2, amount: 50 },
    { method: 'pos_momo', count: 1, amount: 25 },
  ]);
  assert.equal(groups[0].transactions[1].kind, 'store');
});

test('links procedure details to payments and keeps bills with no payment today visible', () => {
  const { groups, proceduresWithoutPayment } = getPaymentProcedureGroups({
    payments: [{
      paymentId: 1,
      method: 'cash',
      amount: 30,
      billType: 'procedure_charge',
      billingId: 11,
      time: '2026-12-13 09:00:00',
    }],
    procedures: [
      { billingId: 11, amount: 75, procedures: [{ name: 'Scaling', amount: 75 }] },
      { billingId: 12, amount: 120, procedures: [{ name: 'Filling', amount: 120 }] },
    ],
  });

  assert.equal(groups[0].transactions[0].billAmount, 75);
  assert.deepEqual(groups[0].transactions[0].procedures, [{ name: 'Scaling', amount: 75 }]);
  assert.deepEqual(proceduresWithoutPayment.map(({ billingId }) => billingId), [12]);
});

test('formats an editable WhatsApp report with method totals, expenses, reviews, and ortho patients', () => {
  const message = createDailyReportWhatsAppMessage({
    date: '2026-12-08',
    branch: 'Dansoman',
    payments: [
      { method: 'cash', amount: 200, billType: 'frontdesk_fees', patientName: 'Joyce Azugah', folderId: 'F-1' },
      { method: 'pos_momo', amount: 800, billType: 'procedure_charge', patientName: 'Joyce Azugah', folderId: 'F-1', procedures: [{ name: 'S n p', amount: 800 }] },
    ],
    registrations: [{ patientName: 'New Patient', folderId: 'F-2' }],
    assignments: [
      { patientName: 'Joyce Azugah', folderId: 'F-1', dentistName: 'Dr. Kusi', visitReason: 'Review' },
      { patientName: 'Joyce Azugah', folderId: 'F-1', dentistName: 'Dr. Kusi', visitReason: 'Review' },
      { patientName: 'Prince Oduro', folderId: 'F-3', dentistName: 'Dr. K.Q', visitReason: 'Orthodontic consultation' },
    ],
    insurance: [{ patientName: 'Joyce Azugah', company: 'Premier Insurance', amount: 250 }],
    storeSalesTotal: 9450,
    expenses: [{ detail: 'Petty Cash', amount: 300 }],
    expenseTotal: 300,
  }, 'Dr. KUMASSAH, Dr. K.Q');

  assert.match(message, /DECEMBER 08 2026 \(TUESDAY\) DAILY REPORT — DANSOMAN BRANCH/);
  assert.match(message, /Total number of patients: 3/);
  assert.match(message, /Review: 1/);
  assert.match(message, /TOTAL CASH PAYMENT: GHS 200\.00/);
  assert.match(message, /TOTAL POS MOMO PAYMENT: GHS 800\.00/);
  assert.match(message, /S n p: GHS 800\.00 billed/);
  assert.match(message, /INSURANCE COVERAGE \(NOT CASH RECEIVED\)/);
  assert.match(message, /Joyce Azugah \(Premier Insurance\) \(Dr\. Kusi\)/);
  assert.match(message, /ORTHO LIST FOR 08\/12\/2026\nPrince Oduro/);
  assert.match(message, /TOTAL SALES: GHS 9,450\.00/);
  assert.match(message, /Petty Cash: GHS 300\.00/);
  assert.match(message, /DOCTORS ON DUTY: Dr\. KUMASSAH, Dr\. K\.Q/);
});
