import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getAssignmentBillingAudit,
  getAssignmentReportExportData,
  matchesAssignmentStaff,
} from '../src/lib/patientAssignmentReports.js';

test('selected receptionist excludes rows assigned by other receptionist names', () => {
  const selectedReceptionist = { receptionistName: 'Linda Tay' };

  assert.equal(matchesAssignmentStaff({
    reportReceptionist: 'Linda Tay',
    reportDentist: 'Dr. Example',
  }, selectedReceptionist), true);
  assert.equal(matchesAssignmentStaff({
    reportReceptionist: 'Other Receptionist',
    reportDentist: 'Dr. Example',
  }, selectedReceptionist), false);
});

test('selected dentist only includes rows displaying that dentist', () => {
  assert.equal(matchesAssignmentStaff({
    reportReceptionist: 'Linda Tay',
    reportDentist: 'Dr. Example',
  }, { dentistName: 'Dr. Example' }), true);
  assert.equal(matchesAssignmentStaff({
    reportReceptionist: 'Linda Tay',
    reportDentist: 'Dr. Different',
  }, { dentistName: 'Dr. Example' }), false);
});

test('billing audit does not mistake an unlinked historical bill for this assignment', () => {
  const audit = getAssignmentBillingAudit({
    billingId: null,
    billAmount: null,
    receiptNumbers: '',
  });

  assert.equal(audit.billLabel, 'No linked bill');
  assert.equal(audit.paymentLabel, 'Not verifiable for this assignment');
  assert.equal(audit.warning, false);
});

test('billing audit can report procedure bills whose visit assignment is ambiguous', () => {
  const audit = getAssignmentBillingAudit({}, {
    hasBill: false,
    noBillLabel: '2 procedure bills found; visit link unclear',
    noBillPaymentLabel: 'Payment cannot be attributed to this visit',
    noBillReceiptLabel: 'Receipt cannot be attributed to this visit',
  });

  assert.equal(audit.billLabel, '2 procedure bills found; visit link unclear');
  assert.equal(audit.paymentLabel, 'Payment cannot be attributed to this visit');
  assert.equal(audit.receiptLabel, 'Receipt cannot be attributed to this visit');
});

test('billing audit distinguishes recorded partial payment from missing receipt', () => {
  const audit = getAssignmentBillingAudit({
    billingId: 45,
    billAmount: 200,
    billBalance: 75,
    registrationFee: 100,
    registrationFeeUnallocated: 100,
    consultationFee: 100,
    consultationFeeUnallocated: 100,
    paymentRecordCount: 1,
    paymentMethods: 'Mobile Money',
    receiptCount: 0,
    receiptNumbers: '',
  });

  assert.equal(audit.billLabel, 'Partial payment recorded');
  assert.equal(audit.paymentLabel, 'GHS 125.00 paid · GHS 75.00 due · Mobile Money');
  assert.equal(audit.feeBreakdownLabel, 'Registration GHS 100.00 billed; payment allocation unknown for GHS 100.00 on partial invoice(s) · Consultation GHS 100.00 billed; payment allocation unknown for GHS 100.00 on partial invoice(s)');
  assert.equal(audit.receiptLabel, 'No receipt recorded');
  assert.equal(audit.warning, true);
});

test('billing audit preserves settled component totals alongside partial invoices', () => {
  const audit = getAssignmentBillingAudit({
    billingId: 49,
    billAmount: 250,
    billBalance: 50,
    registrationFee: 150,
    registrationFeePaid: 100,
    registrationFeeUnallocated: 50,
    consultationFee: 100,
    consultationFeePaid: 100,
    paymentRecordCount: 2,
    receiptCount: 2,
    receiptNumbers: 'RCT-49, RCT-50',
  });

  assert.equal(audit.feeBreakdownLabel, 'Registration GHS 150.00 billed; GHS 100.00 paid on settled invoice(s); payment allocation unknown for GHS 50.00 on partial invoice(s) · Consultation GHS 100.00 paid');
});

test('billing audit shows registration and consultation paid on fully settled patient invoices', () => {
  const audit = getAssignmentBillingAudit({
    billingId: 48,
    billAmount: 200,
    billBalance: 0,
    registrationFee: 100,
    registrationFeePaid: 100,
    consultationFee: 100,
    consultationFeePaid: 100,
    paymentRecordCount: 1,
    receiptCount: 1,
    receiptNumbers: 'RCT-48',
  });

  assert.equal(audit.feeBreakdownLabel, 'Registration GHS 100.00 paid · Consultation GHS 100.00 paid');
});

test('billing audit marks fully paid bills and receipt numbers', () => {
  const audit = getAssignmentBillingAudit({
    billingId: 46,
    billAmount: 200,
    billBalance: 0,
    paymentRecordCount: 1,
    paymentMethods: 'cash',
    receiptCount: 1,
    receiptNumbers: 'RCT-46',
    paymentTransactions: 'MM1234',
  });

  assert.equal(audit.billLabel, 'Paid in full');
  assert.equal(audit.receiptLabel, 'Receipt issued: RCT-46');
  assert.equal(audit.warning, false);
});

test('billing audit treats a zero-fee visit as no payment or receipt expected', () => {
  const audit = getAssignmentBillingAudit({
    billingId: 47,
    billAmount: 0,
    billBalance: 0,
    paymentRecordCount: 0,
    receiptCount: 0,
    receiptNumbers: '',
  });

  assert.equal(audit.billLabel, 'No fee due');
  assert.equal(audit.paymentLabel, 'No payment expected');
  assert.equal(audit.receiptLabel, 'No receipt expected');
  assert.equal(audit.warning, false);
});

test('assignment report export includes the supplied rows and both billing audits', () => {
  const { columns, rows, pdfColumns, pdfRows } = getAssignmentReportExportData([{
    patientName: 'Patient One',
    folderId: 'F-001',
    phone: '0240000000',
    reportDentist: 'Dr. Example',
    reportReceptionist: 'Linda Tay',
    reportDate: '2026-12-01',
    reportStatus: 'Completed',
    frontdeskBillCount: 1,
    billAmount: 200,
    billBalance: 0,
    registrationFee: 100,
    registrationFeePaid: 100,
    consultationFee: 100,
    consultationFeePaid: 100,
    paymentRecordCount: 1,
    paymentMethods: 'Cash',
    receiptCount: 1,
    receiptNumbers: 'RCT-01',
    dentistBillCount: 1,
    dentistBillAmount: 75,
    dentistBillBalance: 25,
    dentistPaymentRecordCount: 1,
    dentistPaymentMethods: 'Mobile Money',
    dentistReceiptCount: 1,
    dentistReceiptNumbers: 'RCT-D01',
  }]);

  assert.equal(rows.length, 1);
  const exported = Object.fromEntries(columns.map((column, index) => [column, rows[0][index]]));
  assert.equal(exported.Patient, 'Patient One');
  assert.equal(exported['Registration / consultation status'], 'Paid in full');
  assert.equal(exported['Registration / consultation fee breakdown'], 'Registration GHS 100.00 paid · Consultation GHS 100.00 paid');
  assert.equal(exported['Registration / consultation receipt'], 'Receipt issued: RCT-01');
  assert.equal(exported['Dentist billing status'], 'Partial payment recorded');
  assert.equal(exported['Dentist payment'], 'GHS 50.00 paid · GHS 25.00 due · Mobile Money');
  assert.equal(pdfColumns.length, 10);
  assert.equal(pdfRows.length, 1);
  assert.match(pdfRows[0][8], /RCT-01/);
  assert.match(pdfRows[0][9], /RCT-D01/);
});
