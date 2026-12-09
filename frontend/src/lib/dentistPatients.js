import { matchesSearchText } from './search.js';

export function sortDentistAssignmentsNewestFirst(assignments = []) {
  return [...assignments].sort((left, right) => {
    const dateOrder = String(right.assignmentDate ?? '').localeCompare(String(left.assignmentDate ?? ''));
    return dateOrder || Number(right.assignmentId ?? right.id ?? 0) - Number(left.assignmentId ?? left.id ?? 0);
  });
}

export function matchesDentistAssignmentSearch(assignment, patient, query) {
  return matchesSearchText([
    assignment.patientName,
    assignment.folderId,
    assignment.phone,
    assignment.visitReason,
    assignment.assignmentDate,
    assignment.status,
    patient?.patientName,
    patient?.firstName,
    patient?.otherNames,
    patient?.lastName,
    patient?.oldFolderId,
    patient?.phone,
    patient?.email,
    patient?.gender,
    patient?.address,
    patient?.visitReason,
  ].join(' '), query);
}

export function paginateDentistAssignments(assignments, page, pageSize = 10) {
  const safePage = Math.max(1, Math.trunc(Number(page) || 1));
  const safePageSize = Math.max(1, Math.trunc(Number(pageSize) || 10));
  return assignments.slice((safePage - 1) * safePageSize, safePage * safePageSize);
}

export function getProcedureBillingStatus(summary) {
  if (!summary) {
    return {
      label: 'Billing status unavailable',
      amountLabel: '',
      status: 'unavailable',
    };
  }

  const billCount = Number(summary.billCount ?? 0);
  const billedAmount = Number(summary.billedAmount ?? 0);
  const remainingAmount = Math.max(0, Number(summary.remainingAmount ?? 0));
  if (billCount <= 0) {
    return {
      label: 'No procedure charges billed',
      amountLabel: '',
      status: 'none',
    };
  }

  if (remainingAmount <= 0.009) {
    return {
      label: 'All procedure charges settled',
      amountLabel: `GHS ${billedAmount.toFixed(2)} billed`,
      status: 'settled',
    };
  }

  return {
    label: 'Procedure charges balance to pay',
    amountLabel: `GHS ${remainingAmount.toFixed(2)}`,
    status: 'due',
  };
}
