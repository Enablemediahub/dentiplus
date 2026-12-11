function parseDateValue(value) {
  const text = String(value ?? '').trim();
  if (!text) {
    return null;
  }

  const parsed = new Date(text.replace(' ', 'T'));
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }

  parsed.setHours(0, 0, 0, 0);
  return parsed;
}

function addMonths(date, months) {
  const copy = new Date(date.getTime());
  const day = copy.getDate();
  copy.setDate(1);
  copy.setMonth(copy.getMonth() + months);
  const lastDay = new Date(copy.getFullYear(), copy.getMonth() + 1, 0).getDate();
  copy.setDate(Math.min(day, lastDay));
  return copy;
}

const DEFAULT_PRICING = {
  registrationFee: 100,
  consultationFee: 100,
  insuranceRegistrationFee: 50,
  insuranceConsultationFee: 100,
  gabRegistrationFee: 55,
  gabConsultationFee: 80,
};

function resolveScheduledFees(pricing = {}, paymentMethod = '', insuranceType = '') {
  const rates = { ...DEFAULT_PRICING, ...pricing };
  if (paymentMethod === 'insurance') {
    const isGab = /\bGAB\b/i.test(String(insuranceType));
    return {
      registrationFee: Number(isGab ? rates.gabRegistrationFee : rates.insuranceRegistrationFee),
      consultationFee: Number(isGab ? rates.gabConsultationFee : rates.insuranceConsultationFee),
    };
  }

  return {
    registrationFee: Number(rates.registrationFee),
    consultationFee: Number(rates.consultationFee),
  };
}

export function resolveFrontdeskFees(patient, {
  isNewPatient = false,
  pricing,
  paymentMethod = '',
  insuranceType = '',
} = {}) {
  const scheduledFees = resolveScheduledFees(pricing, paymentMethod, insuranceType);
  if (isNewPatient) {
    return {
      ...scheduledFees,
      ruleLabel: paymentMethod === 'insurance'
        ? `Insurance pricing: registration GHS ${scheduledFees.registrationFee.toFixed(2)} and consultation GHS ${scheduledFees.consultationFee.toFixed(2)}.`
        : `Standard pricing: registration GHS ${scheduledFees.registrationFee.toFixed(2)} and consultation GHS ${scheduledFees.consultationFee.toFixed(2)}.`,
    };
  }

  if (!patient) {
    return {
      registrationFee: 0,
      consultationFee: 0,
      ruleLabel: 'Select an existing patient to calculate the consultation fee.',
    };
  }

  const lastVisitDate = parseDateValue(patient.lastVisitAt);
  if (!lastVisitDate) {
    return {
      registrationFee: 0,
      consultationFee: scheduledFees.consultationFee,
      ruleLabel: `No consultation payment is recorded, so the GHS ${scheduledFees.consultationFee.toFixed(2)} consultation fee applies. Registration is not charged again.`,
    };
  }

  const oneMonthAfterVisit = addMonths(lastVisitDate, 1);
  if (new Date() >= oneMonthAfterVisit) {
    return {
      registrationFee: 0,
      consultationFee: scheduledFees.consultationFee,
      ruleLabel: `Returning after one month: consultation is GHS ${scheduledFees.consultationFee.toFixed(2)}; registration is not charged again. Last paid consultation was ${patient.lastVisitLabel}.`,
    };
  }

  return {
    registrationFee: 0,
    consultationFee: 0,
    ruleLabel: `Seen within one month: no registration or consultation fee is due. Last paid consultation was ${patient.lastVisitLabel}.`,
  };
}

export function isWalkinPaymentReady(fees, payment) {
  const total = Number(fees.registrationFee) + Number(fees.consultationFee);
  const rawAmount = String(payment.payment_amount ?? '').trim();
  const amount = rawAmount === '' ? 0 : Number(rawAmount);

  if (total <= 0) {
    return rawAmount !== '' && Number.isFinite(amount) && amount === 0;
  }

  if (!Number.isFinite(amount) || amount <= 0 || amount > total) {
    return false;
  }

  if (!['cash', 'mobile_money', 'card', 'pos_momo', 'pos_card', 'check', 'bank_transfer', 'insurance'].includes(payment.payment_method)) {
    return false;
  }

  if (['mobile_money', 'card', 'pos_momo', 'pos_card', 'check', 'bank_transfer'].includes(payment.payment_method)) {
    return String(payment.transaction_id ?? '').trim() !== '';
  }

  if (payment.payment_method === 'insurance') {
    const insurance = payment.insurance ?? {};
    return Boolean(
      String(insurance.insurance_type ?? '').trim()
      && String(insurance.insurance_number ?? '').trim()
      && String(insurance.expiry_date ?? '').trim()
      && Number(insurance.insurance_covered_amount) === amount
      && Number(insurance.insurance_covered_amount) > 0
    );
  }

  return true;
}

export function createEmptyWalkinPayment(paymentAmount = '') {
  return {
    payment_amount: paymentAmount,
    payment_method: '',
    transaction_id: '',
    insurance: {
      insurance_type: '',
      company: '',
      insurance_number: '',
      insurance_category: '',
      expiry_date: '',
      insurance_covered_amount: '',
    },
  };
}

export function updateWalkinPayment(payment, name, value) {
  const insuranceFields = {
    insurance_category: 'insurance_category',
    insurance_company: 'company',
    insurance_covered_amount: 'insurance_covered_amount',
    insurance_expiry_date: 'expiry_date',
    insurance_number: 'insurance_number',
    insurance_type: 'insurance_type',
  };
  const insuranceField = insuranceFields[name];

  if (!insuranceField) {
    if (name === 'payment_method') {
      return {
        ...payment,
        payment_method: value,
        payment_amount: '',
        insurance: { ...payment.insurance, insurance_covered_amount: '' },
      };
    }
    return { ...payment, [name]: value };
  }

  const updatedInsurance = {
    ...payment.insurance,
    [insuranceField]: value,
  };
  if (name === 'insurance_type') {
    updatedInsurance.insurance_covered_amount = '';
  }

  return {
    ...payment,
    ...(name === 'insurance_covered_amount'
      ? { payment_amount: value }
      : name === 'insurance_type'
        ? { payment_amount: '' }
        : {}),
    insurance: updatedInsurance,
  };
}
