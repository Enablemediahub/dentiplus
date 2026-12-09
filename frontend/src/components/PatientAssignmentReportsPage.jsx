import React from 'react';
import { PortalIcon } from './PortalIcon';
import {
  getAssignmentReportAudits,
  getAssignmentReportExportData,
  matchesAssignmentStaff,
} from '../lib/patientAssignmentReports';

const value = (item, ...keys) => keys.map((key) => item?.[key]).find((entry) => entry !== undefined && entry !== null && entry !== '') ?? '';

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[character]));
}

function escapeExcelCell(value) {
  const text = String(value ?? '');
  return escapeHtml(/^\s*[=+\-@]/.test(text) ? `'${text}` : text);
}

function createExcelBlob(title, { columns, rows }) {
  const tableRows = rows.map((row) => `
    <tr>${row.map((cell) => `<td>${escapeExcelCell(cell)}</td>`).join('')}</tr>
  `).join('');
  const html = `
    <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel">
      <head><meta charset="utf-8" /><title>${escapeHtml(title)}</title></head>
      <body><table>
        <thead><tr>${columns.map((column) => `<th>${escapeHtml(column)}</th>`).join('')}</tr></thead>
        <tbody>${tableRows}</tbody>
      </table></body>
    </html>
  `;

  return new Blob(['\ufeff', html], { type: 'application/vnd.ms-excel;charset=utf-8' });
}

function downloadBlob(blob, fileName) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function openPrintableReport(title, subtitle, { columns, rows }) {
  const popup = window.open('', '_blank', 'width=1200,height=900');
  if (!popup) return false;

  popup.document.write(`
    <!doctype html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>${escapeHtml(title)}</title>
        <style>
          @page { size: landscape; margin: 12mm; }
          body { font-family: Arial, sans-serif; margin: 24px; color: #111; }
          h1 { margin: 0 0 8px; font-size: 20px; }
          p { margin: 0 0 20px; color: #555; }
          table { width: 100%; border-collapse: collapse; }
          thead { display: table-header-group; }
          tr { break-inside: avoid; }
          th, td { border: 1px solid #d1d5db; padding: 6px; text-align: left; vertical-align: top; font-size: 10px; white-space: pre-wrap; }
          th { background: #f3f4f6; }
        </style>
      </head>
      <body>
        <h1>${escapeHtml(title)}</h1>
        <p>${escapeHtml(subtitle)}</p>
        <table>
          <thead><tr>${columns.map((column) => `<th>${escapeHtml(column)}</th>`).join('')}</tr></thead>
          <tbody>
            ${rows.map((row) => `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`).join('')
              || `<tr><td colspan="${columns.length}">No records in this export scope.</td></tr>`}
          </tbody>
        </table>
        <script>window.onload = function () { window.print(); };</script>
      </body>
    </html>
  `);
  popup.document.close();
  return true;
}

export function PatientAssignmentReportsPage({ assignments, currentUser, role, staff }) {
  const [search, setSearch] = React.useState('');
  const [receptionist, setReceptionist] = React.useState('all');
  const [dentist, setDentist] = React.useState('all');
  const [status, setStatus] = React.useState('all');
  const [dateFrom, setDateFrom] = React.useState('');
  const [dateTo, setDateTo] = React.useState('');
  const [rowsPerPage, setRowsPerPage] = React.useState(50);
  const [page, setPage] = React.useState(1);
  const [exportScope, setExportScope] = React.useState('filtered');
  const [exportError, setExportError] = React.useState('');
  const rows = (assignments?.items ?? []).map((item) => ({
    ...item,
    reportReceptionist: value(item, 'receptionistName', 'assignedByName', 'createdByName') || (role === 'receptionist' ? currentUser : 'Unknown receptionist'),
    reportDentist: value(item, 'dentistName') || 'Unassigned',
    reportStatus: value(item, 'status', 'assignmentStatus') || 'Assigned',
    reportDate: value(item, 'assignmentDate'),
  }));
  const receptionistRoster = (staff?.items ?? [])
    .filter((person) => String(person.role ?? '').trim().toLowerCase() === 'receptionist')
    .filter((person) => person.name)
    .map((person) => person.name);
  const receptionists = [...new Set([
    ...receptionistRoster,
    ...rows.map((row) => row.reportReceptionist),
  ])].filter(Boolean).sort((a, b) => a.localeCompare(b));
  const dentists = [...new Set(rows.map((row) => row.reportDentist))]
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b));
  const query = search.trim().toLowerCase();
  const selectedReceptionistName = receptionist === 'all'
    ? null
    : receptionist;
  const selectedDentistName = dentist === 'all'
    ? null
    : dentist;
  const filtered = rows.filter((row) => {
    const fields = [row.patientName, row.folderId, row.phone, row.visitReason, row.reportDentist, row.reportReceptionist, row.reportStatus];
    return (!query || fields.some((field) => String(field ?? '').toLowerCase().includes(query)))
      && matchesAssignmentStaff(row, {
        receptionistName: selectedReceptionistName,
        dentistName: selectedDentistName,
      })
      && (status === 'all' || row.reportStatus.toLowerCase() === status)
      && (!dateFrom || (row.reportDate && row.reportDate >= dateFrom))
      && (!dateTo || (row.reportDate && row.reportDate <= dateTo));
  });
  const totalPages = Math.max(1, Math.ceil(filtered.length / rowsPerPage));
  const currentPage = Math.min(Math.max(page, 1), totalPages);
  const paginatedFiltered = filtered.slice((currentPage - 1) * rowsPerPage, currentPage * rowsPerPage);
  const exportRows = exportScope === 'all' ? rows : filtered;
  const exportScopeLabel = exportScope === 'all' ? 'All assignments' : 'Filtered results';

  React.useEffect(() => {
    setPage(1);
  }, [search, receptionist, dentist, status, dateFrom, dateTo, rowsPerPage]);

  React.useEffect(() => {
    setPage((current) => Math.min(current, totalPages));
  }, [totalPages]);

  function exportAssignmentsExcel() {
    const data = getAssignmentReportExportData(exportRows);
    const title = `Dentiplus Patient Assignment Report - ${exportScopeLabel}`;
    const date = new Date().toISOString().slice(0, 10);
    downloadBlob(createExcelBlob(title, data), `dentiplus-assignment-report-${exportScope}-${date}.xls`);
    setExportError('');
  }

  function exportAssignmentsPdf() {
    const data = getAssignmentReportExportData(exportRows);
    const title = `Dentiplus Patient Assignment Report - ${exportScopeLabel}`;
    const opened = openPrintableReport(
      title,
      `${exportRows.length} records · ${exportScopeLabel}`,
      { columns: data.pdfColumns, rows: data.pdfRows },
    );
    setExportError(opened ? '' : 'Allow pop-ups for this site to open the PDF print view.');
  }
  const billingCell = (audit, details = '') => (
    <td>
      <strong className={audit.paymentWarning ? 'assignment-audit-warning' : ''}>{audit.billLabel}</strong>
      {audit.billAmountLabel ? <span className="table-subcopy">{audit.billAmountLabel}</span> : null}
      {audit.feeBreakdownLabel ? <span className="table-subcopy">{audit.feeBreakdownLabel}</span> : null}
      <span className={audit.paymentWarning ? 'assignment-audit-warning' : 'table-subcopy'}>{audit.paymentLabel}</span>
      {(Array.isArray(details) ? details : [details]).filter(Boolean).map((detail, index) => <span className="table-subcopy" key={`${index}-${detail}`}>{detail}</span>)}
      <span className={audit.receiptWarning ? 'assignment-audit-warning table-subcopy' : 'table-subcopy'}>{audit.receiptLabel}</span>
    </td>
  );
  const select = (label, selected, onChange, options) => (
    <label className="field-block reception-inline-field">
      <span>{label}</span>
      <select value={selected} onChange={(event) => onChange(event.target.value)}>
        <option value="all">All {label.toLowerCase()}{label.endsWith('s') ? '' : 's'}</option>
        {options.map((option) => <option key={option} value={option}>{option}</option>)}
      </select>
    </label>
  );

  return (
    <>
      <section className="module-card reception-toolbar-card">
        <div className="panel-heading workspace-card__header">
          <div>
            <p className="eyebrow">Reports</p>
            <h3>Patient assignments by receptionist</h3>
            <p>Review patient-linked registration and consultation payments alongside dentist procedure bills. Payment history repeats for patients with multiple assignments; partial payments are not assigned to a specific fee. Receipt status confirms a stored record, not physical printing.</p>
          </div>
          <div className="workspace-card__actions reception-action-row reception-action-row--end">
            <label className="field-block reception-inline-field">
              <span>Export scope</span>
              <select onChange={(event) => setExportScope(event.target.value)} value={exportScope}>
                <option value="filtered">Filtered results ({filtered.length})</option>
                <option value="all">All assignments ({rows.length})</option>
              </select>
            </label>
            <button className="ghost-button workspace-inline-action" onClick={exportAssignmentsExcel} type="button">
              <PortalIcon className="workspace-submit-icon" name="layers" />
              <span>Export Excel</span>
            </button>
            <button className="ghost-button workspace-inline-action" onClick={exportAssignmentsPdf} type="button">
              <PortalIcon className="workspace-submit-icon" name="reports" />
              <span>Export PDF</span>
            </button>
            {exportError ? <span className="assignment-audit-warning" role="alert">{exportError}</span> : null}
          </div>
        </div>
        <div className="reception-filter-strip">
          <label className="field-block reception-inline-field reception-search-field">
            <span>Search assignments</span>
            <PortalIcon className="reception-search-icon" name="search" />
            <input onChange={(event) => setSearch(event.target.value)} placeholder="Patient, folder, phone, dentist..." value={search} />
          </label>
          {role === 'admin' ? (
            <label className="field-block reception-inline-field">
              <span>Receptionist</span>
              <select value={receptionist} onChange={(event) => setReceptionist(event.target.value)}>
                <option value="all">All receptionists</option>
                {receptionists.map((name) => <option key={name} value={name}>{name}</option>)}
              </select>
            </label>
          ) : null}
          <label className="field-block reception-inline-field">
            <span>Dentist</span>
            <select value={dentist} onChange={(event) => setDentist(event.target.value)}>
              <option value="all">All dentists</option>
              {dentists.map((name) => <option key={name} value={name}>{name}</option>)}
            </select>
          </label>
          {select('Status', status, setStatus, ['assigned', 'waiting', 'completed', 'cancelled'])}
          <label className="field-block reception-inline-field"><span>From date</span><input onChange={(event) => setDateFrom(event.target.value)} type="date" value={dateFrom} /></label>
          <label className="field-block reception-inline-field"><span>To date</span><input onChange={(event) => setDateTo(event.target.value)} type="date" value={dateTo} /></label>
          <label className="field-block reception-inline-field">
            <span>Rows per page</span>
            <select onChange={(event) => setRowsPerPage(Number(event.target.value))} value={rowsPerPage}>
              <option value={50}>50</option>
              <option value={100}>100</option>
              <option value={150}>150</option>
              <option value={200}>200</option>
            </select>
          </label>
          <button className="payments-ledger-reset" onClick={() => { setSearch(''); setReceptionist('all'); setDentist('all'); setStatus('all'); setDateFrom(''); setDateTo(''); setRowsPerPage(50); }} type="button">Reset filters</button>
        </div>
        <div className="frontdesk-command-grid">
          <div className="frontdesk-highlight"><span>Total assignments</span><strong>{rows.length}</strong><p>Records available in this clinic scope.</p></div>
          <div className="frontdesk-highlight"><span>Receptionists</span><strong>{receptionists.length}</strong><p>Receptionists in the staff roster or assignment history.</p></div>
          <div className="frontdesk-highlight"><span>Filtered results</span><strong>{filtered.length}</strong><p>Assignments matching the current search and filters.</p></div>
        </div>
      </section>
      <section className="module-card">
        <div className="panel-heading workspace-card__header">
          <div><p className="eyebrow">Assignment register</p><h3>Patients and assigned dentists</h3></div>
          <span className="table-counter">{filtered.length} results | Page {currentPage} of {totalPages}</span>
        </div>
        <div className="table-wrap"><table className="data-table">
          <thead><tr><th>Patient</th><th>Phone</th><th>Visit reason</th><th>Dentist</th><th>Receptionist</th><th>Assigned</th><th>Status</th><th>Patient registration / consultation payment</th><th>Dentist billing audit</th></tr></thead>
          <tbody>{filtered.length ? paginatedFiltered.map((item) => {
            const { frontdesk, dentist: dentistAudit } = getAssignmentReportAudits(item);
            const frontdeskDetails = [
              item.frontdeskBillingIds ? `${item.frontdeskBillCount} patient invoice(s): ${item.frontdeskBillingIds}` : '',
              item.paymentTransactions ? `Transaction: ${item.paymentTransactions}` : '',
            ];
            const dentistDetails = [
              item.dentistBillingIds
                ? `${item.dentistBillLinkType === 'legacy' ? 'Legacy match' : item.dentistBillLinkType === 'mixed' ? 'Linked and legacy bills' : 'Bill ID(s)'}: ${item.dentistBillingIds}`
                : '',
              item.dentistProcedureSummary ? `Services: ${item.dentistProcedureSummary}` : '',
              item.dentistPaymentTransactions ? `Transaction: ${item.dentistPaymentTransactions}` : '',
            ];
            return (
              <tr key={item.assignmentId ?? `${item.patientId}-${item.assignmentTime}`}>
                <td><strong>{item.patientName || 'Unknown patient'}</strong><span className="table-subcopy">{item.folderId || 'No folder ID'}</span></td>
                <td>{item.phone || '—'}</td><td>{item.visitReason || '—'}</td><td>{item.reportDentist}</td><td>{item.reportReceptionist}</td><td>{item.reportDate || '—'}{item.assignmentTime ? ` · ${item.assignmentTime}` : ''}</td><td>{item.reportStatus}</td>
                {billingCell(frontdesk, frontdeskDetails)}
                {billingCell(dentistAudit, dentistDetails)}
              </tr>
            );
          }) : <tr><td colSpan="9">No assignments match the current search and filters.</td></tr>}</tbody>
        </table></div>
        <div className="table-pagination">
          <span className="table-counter">
            Showing {paginatedFiltered.length ? (currentPage - 1) * rowsPerPage + 1 : 0}
            {' - '}
            {Math.min(currentPage * rowsPerPage, filtered.length)} of {filtered.length}
          </span>
          <div className="reception-action-row">
            <button className="ghost-button secondary-action--compact" disabled={currentPage <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))} type="button">Previous</button>
            <button className="ghost-button secondary-action--compact" disabled={currentPage >= totalPages} onClick={() => setPage((value) => Math.min(totalPages, value + 1))} type="button">Next</button>
          </div>
        </div>
      </section>
    </>
  );
}
