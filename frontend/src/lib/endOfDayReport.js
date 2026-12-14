function normalizeMethod(method) {
  return String(method ?? '').trim().toLowerCase() || 'unknown';
}

function amountValue(value) {
  const amount = Number(value ?? 0);
  return Number.isFinite(amount) ? amount : 0;
}

function isProcedureBill(payment) {
  return String(payment.billType ?? '').trim().toLowerCase() === 'procedure_charge';
}

export function getPaymentProcedureGroups(report = {}) {
  const payments = Array.isArray(report.payments) ? report.payments : [];
  const storeSales = Array.isArray(report.storeSales) ? report.storeSales : [];
  const procedures = Array.isArray(report.procedures) ? report.procedures : [];
  const procedureByBillingId = new Map(
    procedures
      .filter((procedure) => Number(procedure.billingId) > 0)
      .map((procedure) => [Number(procedure.billingId), procedure]),
  );
  const groups = new Map();
  const paidProcedureBillingIds = new Set();

  function addTransaction(transaction) {
    const method = normalizeMethod(transaction.method);
    if (!groups.has(method)) {
      groups.set(method, { method, amount: 0, count: 0, transactions: [] });
    }

    const group = groups.get(method);
    group.amount += amountValue(transaction.amount);
    group.count += 1;
    group.transactions.push(transaction);
  }

  payments.forEach((payment) => {
    const billingId = Number(payment.billingId) || null;
    const linkedProcedure = billingId ? procedureByBillingId.get(billingId) : null;
    const linkedProcedures = Array.isArray(payment.procedures) && payment.procedures.length
      ? payment.procedures
      : (linkedProcedure?.procedures ?? []);

    if (billingId && isProcedureBill(payment)) {
      paidProcedureBillingIds.add(billingId);
    }

    addTransaction({
      ...payment,
      billingId,
      billAmount: payment.billAmount ?? linkedProcedure?.amount ?? null,
      procedures: linkedProcedures,
      kind: 'payment',
    });
  });

  storeSales.forEach((sale) => {
    addTransaction({
      ...sale,
      kind: 'store',
      patientName: 'eDental Store',
      billType: 'store_sale',
      billAmount: sale.amount,
    });
  });

  return {
    groups: [...groups.values()]
      .map((group) => ({
        ...group,
        amount: Math.round(group.amount * 100) / 100,
        transactions: group.transactions.sort((left, right) => String(left.time ?? '').localeCompare(String(right.time ?? ''))),
      }))
      .sort((left, right) => left.method.localeCompare(right.method)),
    proceduresWithoutPayment: procedures.filter((procedure) => !paidProcedureBillingIds.has(Number(procedure.billingId))),
  };
}

function messageMoney(value) {
  const amount = Number(value ?? 0);
  return `GHS ${Number.isFinite(amount) ? amount.toLocaleString('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '0.00'}`;
}

function messageMethodKey(method) {
  const key = String(method ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_') || 'unknown';
  if (key === 'momo') return 'mobile_money';
  if (key === 'cheque') return 'check';
  return key;
}

function patientKey(patient) {
  const folderId = String(patient.folderId ?? '').trim().toLowerCase();
  if (folderId) return `folder:${folderId}`;
  const name = String(patient.patientName ?? '').trim().toLowerCase();
  return name ? `name:${name}` : '';
}

function patientLookupKeys(patient) {
  const keys = [];
  const folderId = String(patient.folderId ?? '').trim().toLowerCase();
  const name = String(patient.patientName ?? '').trim().toLowerCase();
  if (folderId) keys.push(`folder:${folderId}`);
  if (name) keys.push(`name:${name}`);
  return keys;
}

function reportDateParts(dateValue) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateValue ?? ''));
  if (!match) return null;
  const [, year, month, day] = match;
  const date = new Date(Number(year), Number(month) - 1, Number(day), 12);
  if (Number.isNaN(date.getTime())) return null;
  return {
    short: `${day}/${month}/${year}`,
    long: `${new Intl.DateTimeFormat('en-US', { month: 'long', day: '2-digit', year: 'numeric' }).format(date).replace(',', '')} (${new Intl.DateTimeFormat('en-US', { weekday: 'long' }).format(date)})`,
  };
}

function paymentLineDetails(payment) {
  const procedures = Array.isArray(payment.procedures) ? payment.procedures : [];
  if (procedures.length) {
    return [
      ...procedures.map((procedure) => `  - ${procedure.name}: ${messageMoney(procedure.amount)} billed`),
      `  Amount received this transaction: ${messageMoney(payment.amount)}`,
    ];
  }

  const billType = String(payment.billType ?? '').toLowerCase();
  if (billType === 'frontdesk_fees') {
    return [`  Registration / consultation received: ${messageMoney(payment.amount)}`];
  }

  const typeLabel = billType === 'procedure_charge'
    ? 'Procedure bill'
    : billType === 'insurance'
      ? 'Insurance payment'
      : billType.replaceAll('_', ' ') || 'Payment';
  return [`  ${typeLabel}: ${messageMoney(payment.amount)} received`];
}

export function createDailyReportWhatsAppMessage(report = {}, doctorsOnDuty = '') {
  const dateParts = reportDateParts(report.date);
  const branch = String(report.branch || 'Main clinic').trim().toUpperCase();
  const branchLabel = /\bBRANCH$/.test(branch) ? branch : `${branch} BRANCH`;
  const assignments = (Array.isArray(report.assignments) ? report.assignments : [])
    .filter((assignment) => !['cancelled', 'canceled'].includes(String(assignment.status ?? '').trim().toLowerCase()));
  const patients = [
    ...(Array.isArray(report.payments) ? report.payments : []),
    ...(Array.isArray(report.registrations) ? report.registrations : []),
    ...assignments,
    ...(Array.isArray(report.insurance) ? report.insurance : []),
    ...(Array.isArray(report.procedures) ? report.procedures : []),
  ];
  const folderByPatientName = new Map();
  patients.forEach((patient) => {
    const name = String(patient.patientName ?? '').trim().toLowerCase();
    const folderId = String(patient.folderId ?? '').trim().toLowerCase();
    if (name && folderId && !folderByPatientName.has(name)) folderByPatientName.set(name, folderId);
  });
  const canonicalPatientKey = (patient) => {
    const name = String(patient.patientName ?? '').trim().toLowerCase();
    const folderId = String(patient.folderId ?? '').trim().toLowerCase();
    if (folderId) return `folder:${folderId}`;
    if (name && folderByPatientName.has(name)) return `folder:${folderByPatientName.get(name)}`;
    return name ? `name:${name}` : '';
  };
  const patientKeys = new Set(patients.map(canonicalPatientKey).filter(Boolean));
  const assignmentByPatient = new Map();
  assignments.forEach((assignment) => {
    patientLookupKeys(assignment).forEach((key) => {
      if (assignment.dentistName && !assignmentByPatient.has(key)) {
        assignmentByPatient.set(key, assignment.dentistName);
      }
    });
  });
  const dentistForPatient = (patient) => patientLookupKeys(patient)
    .map((key) => assignmentByPatient.get(key))
    .find(Boolean);
  const paymentGroups = new Map();
  (Array.isArray(report.payments) ? report.payments : []).forEach((payment) => {
    const method = messageMethodKey(payment.method);
    if (!paymentGroups.has(method)) paymentGroups.set(method, { method, amount: 0, payments: [] });
    const group = paymentGroups.get(method);
    group.amount += amountValue(payment.amount);
    group.payments.push(payment);
  });

  const methodHeadings = {
    cash: ['CASH PAYMENT', 'TOTAL CASH PAYMENT'],
    pos_momo: ['POS MOMO PAYMENT', 'TOTAL POS MOMO PAYMENT'],
    pos_card: ['POS PAYMENT (CARD)', 'TOTAL POS (CARD)'],
    paystack: ['POS PAYMENT (PAYSTACK)', 'TOTAL POS PAYMENT (PAYSTACK)'],
    mobile_money: ['MOMO PAYMENT', 'TOTAL MOMO PAYMENT'],
    bank_transfer: ['BANK TRANSFER', 'TOTAL BANK TRANSFER'],
    bank: ['BANK', 'TOTAL BANK'],
    card: ['CARD PAYMENT', 'TOTAL CARD PAYMENT'],
    check: ['CHECK PAYMENT', 'TOTAL CHECK PAYMENT'],
    cheque: ['CHECK PAYMENT', 'TOTAL CHECK PAYMENT'],
  };
  const methodOrder = ['cash', 'pos_momo', 'pos_card', 'paystack', 'mobile_money', 'bank_transfer', 'bank', 'card', 'check', 'cheque'];
  const methods = [...new Set([...methodOrder, ...paymentGroups.keys()])];
  const lines = [
    `${(dateParts?.long ?? String(report.date ?? 'DAILY')).toUpperCase()} DAILY REPORT — ${branchLabel}`,
    `Total number of patients: ${patientKeys.size}`,
    `Review: ${new Set(assignments.filter((assignment) => /\breview\b/i.test(String(assignment.visitReason ?? ''))).map(canonicalPatientKey).filter(Boolean)).size}`,
    '',
  ];

  methods.forEach((method) => {
    const group = paymentGroups.get(method) ?? { amount: 0, payments: [] };
    const [heading, totalHeading] = methodHeadings[method] ?? [
      `${method.replaceAll('_', ' ').toUpperCase()} PAYMENT`,
      `TOTAL ${method.replaceAll('_', ' ').toUpperCase()} PAYMENT`,
    ];
    lines.push(heading);
    if (group.payments.length) {
      group.payments.forEach((payment) => {
        const dentist = dentistForPatient(payment);
        lines.push(`${payment.patientName || 'Unknown patient'}${dentist ? ` (${dentist})` : ''}`);
        lines.push(...paymentLineDetails(payment));
        if (payment.receiptNumber) lines.push(`  Receipt: ${payment.receiptNumber}`);
        if (payment.transactionId) lines.push(`  Reference: ${payment.transactionId}`);
      });
    } else {
      lines.push('No payments recorded.');
    }
    lines.push(`${totalHeading}: ${messageMoney(group.amount)}`, '');
  });

  const insurance = Array.isArray(report.insurance) ? report.insurance : [];
  lines.push('INSURANCE COVERAGE (NOT CASH RECEIVED)');
  if (insurance.length) {
    insurance.forEach((item) => {
      const dentist = dentistForPatient(item);
      lines.push(`${item.patientName || 'Unknown patient'}${item.company ? ` (${item.company})` : ''}${dentist ? ` (${dentist})` : ''}`);
      lines.push(`  Coverage recorded: ${messageMoney(item.amount)}`);
    });
  } else {
    lines.push('No insurance coverage recorded.');
  }
  lines.push(`TOTAL INSURANCE COVERAGE: ${messageMoney(report.insuranceTotal ?? insurance.reduce((total, item) => total + amountValue(item.amount), 0))}`, '');

  const orthoPatients = new Map();
  assignments
    .filter((assignment) => /ortho|orthodont/i.test(String(assignment.visitReason ?? '')))
    .forEach((assignment) => {
      const key = patientKey(assignment);
      if (key && !orthoPatients.has(key)) orthoPatients.set(key, assignment.patientName);
    });
  lines.push(`ORTHO LIST FOR ${dateParts?.short ?? report.date ?? ''}`);
  lines.push(...(orthoPatients.size ? [...orthoPatients.values()] : ['No ortho assignments recorded.']), '');

  const storeSales = Array.isArray(report.storeSales) ? report.storeSales : [];
  const salesTotal = report.storeSalesTotal ?? storeSales.reduce((total, sale) => total + amountValue(sale.amount), 0);
  lines.push(`TOTAL SALES: ${messageMoney(salesTotal)}`, '', 'OTHER MATTERS', 'EXPENSES');
  const expenses = Array.isArray(report.expenses) ? report.expenses : [];
  if (expenses.length) {
    expenses.forEach((expense) => {
      lines.push(`${expense.detail || expense.category || 'Expense'}: ${messageMoney(expense.amount)}`);
    });
  } else {
    lines.push('No expenses recorded.');
  }
  const expenseTotal = report.expenseTotal ?? expenses.reduce((total, expense) => total + amountValue(expense.amount), 0);
  lines.push(`TOTAL EXPENSES: ${messageMoney(expenseTotal)}`);
  lines.push(`DOCTORS ON DUTY: ${String(doctorsOnDuty ?? '').trim() || 'Not provided'}`);

  return lines.join('\n');
}
