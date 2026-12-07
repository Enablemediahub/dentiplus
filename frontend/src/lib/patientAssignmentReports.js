export function matchesAssignmentStaff(row, { receptionistName = null, dentistName = null } = {}) {
  return (receptionistName === null || row.reportReceptionist === receptionistName)
    && (dentistName === null || row.reportDentist === dentistName);
}
