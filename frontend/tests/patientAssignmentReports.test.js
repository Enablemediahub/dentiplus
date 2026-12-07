import assert from 'node:assert/strict';
import test from 'node:test';
import { matchesAssignmentStaff } from '../src/lib/patientAssignmentReports.js';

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
