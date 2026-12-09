import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getProcedureBillingStatus,
  matchesDentistAssignmentSearch,
  paginateDentistAssignments,
  sortDentistAssignmentsNewestFirst,
} from '../src/lib/dentistPatients.js';

test('assigned patient visits sort newest date first with newest assignment first on the same date', () => {
  const sorted = sortDentistAssignmentsNewestFirst([
    { assignmentId: 11, assignmentDate: '2026-11-30' },
    { assignmentId: 12, assignmentDate: '2026-12-01' },
    { assignmentId: 14, assignmentDate: '2026-12-01' },
  ]);

  assert.deepEqual(sorted.map((item) => item.assignmentId), [14, 12, 11]);
});

test('shared patient search matches both assigned-patient and patient-register fields', () => {
  const assignment = {
    patientName: 'Ama Mensah',
    folderId: 'F-204',
    visitReason: 'Tooth pain',
    assignmentDate: '2026-12-09',
    status: 'Completed',
  };
  const patient = {
    phone: '0241234567',
    email: 'ama@example.test',
  };

  assert.equal(matchesDentistAssignmentSearch(assignment, patient, 'Ama F-204'), true);
  assert.equal(matchesDentistAssignmentSearch(assignment, patient, '0241234567'), true);
  assert.equal(matchesDentistAssignmentSearch(assignment, patient, '2026-12-09'), true);
  assert.equal(matchesDentistAssignmentSearch(assignment, patient, 'nobody'), false);
});

test('dentist assignments paginate in groups of ten with a final partial page', () => {
  const assignments = Array.from({ length: 23 }, (_, index) => ({ assignmentId: index + 1 }));

  assert.equal(paginateDentistAssignments(assignments, 1).length, 10);
  assert.equal(paginateDentistAssignments(assignments, 2).length, 10);
  assert.deepEqual(paginateDentistAssignments(assignments, 3).map((item) => item.assignmentId), [21, 22, 23]);
});

test('procedure billing status shows an outstanding balance when the patient owes', () => {
  assert.deepEqual(getProcedureBillingStatus({
    billCount: 2,
    billedAmount: 250,
    remainingAmount: 75,
  }), {
    label: 'Procedure charges balance to pay',
    amountLabel: 'GHS 75.00',
    status: 'due',
  });
});

test('procedure billing status confirms settled billed charges and handles no charges', () => {
  assert.equal(getProcedureBillingStatus({
    billCount: 1,
    billedAmount: 120,
    remainingAmount: 0,
  }).label, 'All procedure charges settled');
  assert.equal(getProcedureBillingStatus({ billCount: 0 }).label, 'No procedure charges billed');
});
