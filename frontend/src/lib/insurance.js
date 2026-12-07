export const DEFAULT_INSURANCE_NAMES = [
  'Cosmopolitan Health Insurance',
  'Equity Health Insurance',
  'Glico',
  'Premier Health Insurance',
  'Acacia',
  'Metropolitan',
  'ACE Health Insurance',
  'GAB Insurance',
];

export function normalizeInsuranceNameOption(item) {
  if (typeof item === 'string') {
    return item.trim();
  }

  return String(item?.name ?? '').trim();
}
