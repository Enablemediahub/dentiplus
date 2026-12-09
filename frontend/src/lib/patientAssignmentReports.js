export function matchesAssignmentStaff(row, { receptionistName = null, dentistName = null } = {}) {
  return (receptionistName === null || row.reportReceptionist === receptionistName)
    && (dentistName === null || row.reportDentist === dentistName);
}

const currency = (amount) => `GHS ${Number(amount || 0).toFixed(2)}`;

export function getAssignmentBillingAudit(item, {
  hasBill = Number(item?.billingId ?? 0) > 0,
  noBillLabel = 'No linked bill',
  noBillPaymentLabel = 'Not verifiable for this assignment',
  noBillReceiptLabel = 'Not verifiable',
} = {}) {
  if (!hasBill) {
    return {
      billLabel: noBillLabel,
      billAmountLabel: '',
      paymentLabel: noBillPaymentLabel,
      receiptLabel: noBillReceiptLabel,
      paymentWarning: false,
      receiptWarning: false,
      warning: false,
    };
  }

  const total = Number(item.billAmount ?? 0);
  const balance = Number(item.billBalance ?? 0);
  const paid = Math.max(0, total - balance);
  const registrationFee = Number(item.registrationFee ?? 0);
  const registrationFeePaid = Number(item.registrationFeePaid ?? 0);
  const registrationFeeUnallocated = Number(item.registrationFeeUnallocated ?? 0);
  const consultationFee = Number(item.consultationFee ?? 0);
  const consultationFeePaid = Number(item.consultationFeePaid ?? 0);
  const consultationFeeUnallocated = Number(item.consultationFeeUnallocated ?? 0);
  const hasPaymentRecord = Number(item.paymentRecordCount ?? 0) > 0;
  const receiptNumbers = String(item.receiptNumbers ?? '').trim();
  const hasReceipt = Number(item.receiptCount ?? 0) > 0 || receiptNumbers !== '';

  if (total <= 0.009) {
    return {
      billLabel: 'No fee due',
      billAmountLabel: currency(total),
      feeBreakdownLabel: '',
      paymentLabel: 'No payment expected',
      receiptLabel: hasReceipt ? `Receipt issued: ${receiptNumbers || 'recorded'}` : 'No receipt expected',
      paymentWarning: false,
      receiptWarning: false,
      warning: false,
    };
  }

  let billLabel = 'No payment recorded';
  let warning = true;
  if (paid > 0.009 && paid + 0.009 < total) {
    billLabel = hasPaymentRecord ? 'Partial payment recorded' : 'Payment amount shown; payment record missing';
    warning = true;
  } else if (paid + 0.009 >= total) {
    billLabel = hasPaymentRecord ? 'Paid in full' : 'Balance settled; payment record missing';
    warning = !hasPaymentRecord;
  } else if (hasPaymentRecord) {
    billLabel = 'Payment recorded; balance unchanged';
  }

  const receiptWarning = !hasReceipt;
  const feeLabel = (label, amount, settled, unallocated) => {
    if (amount <= 0.009) return '';
    if (settled + 0.009 >= amount && unallocated <= 0.009) {
      return `${label} ${currency(amount)} paid`;
    }
    const details = [`${label} ${currency(amount)} billed`];
    if (settled > 0.009) details.push(`${currency(settled)} paid on settled invoice(s)`);
    if (unallocated > 0.009) {
      details.push(`payment allocation unknown for ${currency(unallocated)} on partial invoice(s)`);
    }
    const unpaid = Math.max(0, amount - settled - unallocated);
    if (unpaid > 0.009) details.push(`${currency(unpaid)} unpaid`);
    return details.join('; ');
  };
  const feeBreakdown = [
    feeLabel('Registration', registrationFee, registrationFeePaid, registrationFeeUnallocated),
    feeLabel('Consultation', consultationFee, consultationFeePaid, consultationFeeUnallocated),
  ].filter(Boolean);
  return {
    billLabel,
    billAmountLabel: currency(total),
    feeBreakdownLabel: feeBreakdown.length > 0
      ? feeBreakdown.join(' · ')
      : `Fees ${currency(total)}`,
    paymentLabel: `${currency(paid)} paid · ${currency(balance)} due${item.paymentMethods ? ` · ${item.paymentMethods}` : ''}`,
    receiptLabel: hasReceipt ? `Receipt issued: ${receiptNumbers || 'recorded'}` : 'No receipt recorded',
    paymentWarning: warning,
    receiptWarning,
    warning: warning || receiptWarning,
  };
}

export function getAssignmentReportAudits(item) {
  const frontdeskBillCount = Number(item.frontdeskBillCount ?? 0);
  const frontdesk = getAssignmentBillingAudit({
    billingId: frontdeskBillCount > 0 ? 1 : null,
    billAmount: item.billAmount,
    billBalance: item.billBalance,
    registrationFee: item.registrationFee,
    registrationFeePaid: item.registrationFeePaid,
    registrationFeeUnallocated: item.registrationFeeUnallocated,
    consultationFee: item.consultationFee,
    consultationFeePaid: item.consultationFeePaid,
    consultationFeeUnallocated: item.consultationFeeUnallocated,
    paymentRecordCount: item.paymentRecordCount,
    paymentMethods: item.paymentMethods,
    paymentTransactions: item.paymentTransactions,
    receiptCount: item.receiptCount,
    receiptNumbers: item.receiptNumbers,
  }, {
    hasBill: frontdeskBillCount > 0,
    noBillLabel: 'No registration / consultation payment record',
    noBillPaymentLabel: 'No patient-linked payment found',
    noBillReceiptLabel: 'No patient-linked receipt found',
  });
  const unlinkedDentistBillCount = Number(item.unlinkedDentistBillCount ?? 0);
  const dentist = getAssignmentBillingAudit({
    billingId: Number(item.dentistBillCount ?? 0) > 0 ? 1 : null,
    billAmount: item.dentistBillAmount,
    billBalance: item.dentistBillBalance,
    paymentRecordCount: item.dentistPaymentRecordCount,
    paymentMethods: item.dentistPaymentMethods,
    paymentTransactions: item.dentistPaymentTransactions,
    receiptCount: item.dentistReceiptCount,
    receiptNumbers: item.dentistReceiptNumbers,
  }, {
    hasBill: Number(item.dentistBillCount ?? 0) > 0,
    noBillLabel: unlinkedDentistBillCount > 0 ? `${unlinkedDentistBillCount} procedure bill(s) found; visit link unclear` : 'No dentist bill found',
    noBillPaymentLabel: unlinkedDentistBillCount > 0 ? 'Payment cannot be attributed to this visit' : 'No dentist payment to audit',
    noBillReceiptLabel: unlinkedDentistBillCount > 0 ? 'Receipt cannot be attributed to this visit' : 'No dentist receipt to audit',
  });

  return { frontdesk, dentist };
}

export function getAssignmentReportExportData(items) {
  const columns = [
    'Patient',
    'Folder ID',
    'Phone',
    'Visit reason',
    'Dentist',
    'Receptionist',
    'Assigned date',
    'Assignment time',
    'Status',
    'Registration / consultation status',
    'Registration / consultation amount',
    'Registration / consultation fee breakdown',
    'Registration / consultation payment',
    'Front-desk invoice IDs',
    'Front-desk transaction IDs',
    'Registration / consultation receipt',
    'Dentist billing status',
    'Dentist bill amount',
    'Dentist payment',
    'Dentist bill IDs',
    'Dentist procedures',
    'Dentist transaction IDs',
    'Dentist receipt',
  ];
  const rows = items.map((item) => {
    const { frontdesk, dentist } = getAssignmentReportAudits(item);
    return [
      item.patientName || 'Unknown patient',
      item.folderId || '',
      item.phone || '',
      item.visitReason || '',
      item.reportDentist || '',
      item.reportReceptionist || '',
      item.reportDate || '',
      item.assignmentTime || '',
      item.reportStatus || '',
      frontdesk.billLabel,
      frontdesk.billAmountLabel,
      frontdesk.feeBreakdownLabel,
      frontdesk.paymentLabel,
      item.frontdeskBillingIds || '',
      item.paymentTransactions || '',
      frontdesk.receiptLabel,
      dentist.billLabel,
      dentist.billAmountLabel,
      dentist.paymentLabel,
      item.dentistBillingIds || '',
      item.dentistProcedureSummary || '',
      item.dentistPaymentTransactions || '',
      dentist.receiptLabel,
    ];
  });

  const pdfColumns = [
    'Patient',
    'Folder ID',
    'Phone',
    'Visit reason',
    'Dentist',
    'Receptionist',
    'Assigned',
    'Status',
    'Registration / consultation payment audit',
    'Dentist procedure billing audit',
  ];
  const pdfRows = rows.map((row) => [
    row[0],
    row[1],
    row[2],
    row[3],
    row[4],
    row[5],
    [row[6], row[7]].filter(Boolean).join(' '),
    row[8],
    row.slice(9, 16).filter(Boolean).join('\n'),
    row.slice(16).filter(Boolean).join('\n'),
  ]);

  return { columns, rows, pdfColumns, pdfRows };
}
