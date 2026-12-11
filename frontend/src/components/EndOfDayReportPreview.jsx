import React from 'react';

function money(value) {
  return `GHS ${Number(value ?? 0).toLocaleString('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function ReportTable({ columns, rows, emptyLabel }) {
  return (
    <div className="daily-report-table-wrap">
      <table className="daily-report-table">
        <thead><tr>{columns.map((column) => <th key={column.key}>{column.label}</th>)}</tr></thead>
        <tbody>
          {rows.length ? rows.map((row, index) => (
            <tr key={row.id ?? row.paymentId ?? row.saleId ?? row.patientId ?? row.assignmentId ?? index}>
              {columns.map((column) => <td key={column.key}>{column.render ? column.render(row) : (row[column.key] || '—')}</td>)}
            </tr>
          )) : <tr><td colSpan={columns.length}>{emptyLabel}</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

export function EndOfDayReportPreview({ report, onClose }) {
  if (!report) return null;

  return (
    <div className="daily-report-backdrop daily-report-print-root" onClick={onClose} role="presentation">
      <section aria-labelledby="daily-report-title" aria-modal="true" className="daily-report-sheet" onClick={(event) => event.stopPropagation()} role="dialog">
        <div className="daily-report-actions">
          <span>Review this report, then save it as a PDF.</span>
          <div>
            <button className="ghost-button secondary-action--compact" onClick={onClose} type="button">Close preview</button>
            <button className="primary-button" onClick={() => window.print()} type="button">Download as PDF</button>
          </div>
        </div>

        <header className="daily-report-heading">
          <div>
            <p className="eyebrow">eDental Clinics · Daily reconciliation</p>
            <h1 id="daily-report-title">Reception end-of-day report</h1>
            <p className="daily-report-subtitle">Recorded activity for {report.date}</p>
          </div>
          <dl>
            <div><dt>Receptionist</dt><dd>{report.receptionist}</dd></div>
            <div><dt>Branch</dt><dd>{report.branch || 'Main clinic'}</dd></div>
            <div><dt>Report date</dt><dd>{report.date}</dd></div>
          </dl>
        </header>

        <section className="daily-report-summary" aria-label="Daily totals">
          <article><span>Patient payments</span><strong>{money(report.paymentTotal)}</strong><small>{report.payments.length} transactions</small></article>
          <article><span>Insurance coverage</span><strong>{money(report.insuranceTotal)}</strong><small>{report.insurance.length} records · not cash received</small></article>
          <article><span>eDental Store sales</span><strong>{money(report.storeSalesTotal)}</strong><small>{report.storeSales.length} sales</small></article>
          <article><span>New registrations</span><strong>{report.registrations.length}</strong><small>Patients registered</small></article>
          <article><span>Patients assigned</span><strong>{report.assignments.length}</strong><small>Assignments recorded</small></article>
        </section>

        <section className="daily-report-section">
          <h2>Payment totals by method</h2>
          <ReportTable
            columns={[
              { key: 'method', label: 'Method' },
              { key: 'count', label: 'Transactions' },
              { key: 'amount', label: 'Total', render: (row) => money(row.amount) },
            ]}
            emptyLabel="No patient payments were recorded for this date."
            rows={report.paymentTotals}
          />
        </section>

        <section className="daily-report-section">
          <h2>Payment transaction details</h2>
          <ReportTable
            columns={[
              { key: 'time', label: 'Recorded' }, { key: 'receiptNumber', label: 'Receipt' },
              { key: 'patientName', label: 'Patient' }, { key: 'folderId', label: 'Folder' },
              { key: 'billType', label: 'Bill type' }, { key: 'method', label: 'Method' },
              { key: 'transactionId', label: 'Transaction reference' },
              { key: 'amount', label: 'Amount', render: (row) => money(row.amount) },
            ]}
            emptyLabel="No patient payment transactions were recorded."
            rows={report.payments}
          />
        </section>

        <section className="daily-report-section">
          <h2>Insurance coverage recorded</h2>
          <p className="daily-report-note">Insurance coverage is shown separately from money received.</p>
          <ReportTable
            columns={[
              { key: 'time', label: 'Recorded' }, { key: 'receiptNumber', label: 'Receipt' },
              { key: 'patientName', label: 'Patient' }, { key: 'company', label: 'Company' },
              { key: 'insuranceType', label: 'Plan' }, { key: 'amount', label: 'Covered amount', render: (row) => money(row.amount) },
            ]}
            emptyLabel="No insurance coverage was recorded."
            rows={report.insurance}
          />
        </section>

        <section className="daily-report-section">
          <h2>New patient registrations</h2>
          <ReportTable
            columns={[
              { key: 'time', label: 'Registered' }, { key: 'patientName', label: 'Patient' },
              { key: 'folderId', label: 'Folder' }, { key: 'phone', label: 'Phone' }, { key: 'status', label: 'Status' },
            ]}
            emptyLabel="No patients were registered by this receptionist on this date."
            rows={report.registrations}
          />
        </section>

        <section className="daily-report-section">
          <h2>eDental Store sales</h2>
          <p className="daily-report-note">The current store records do not capture payment methods, so sales are reported separately.</p>
          <ReportTable
            columns={[
              { key: 'time', label: 'Sold' }, { key: 'saleId', label: 'Sale ID' },
              { key: 'items', label: 'Items' }, { key: 'amount', label: 'Total', render: (row) => money(row.amount) },
            ]}
            emptyLabel="No store sales were recorded."
            rows={report.storeSales}
          />
        </section>

        <section className="daily-report-section">
          <h2>Patients assigned to dentists</h2>
          <ReportTable
            columns={[
              { key: 'time', label: 'Assigned' }, { key: 'patientName', label: 'Patient' },
              { key: 'folderId', label: 'Folder' }, { key: 'dentistName', label: 'Dentist' },
              { key: 'visitReason', label: 'Visit reason' }, { key: 'status', label: 'Status' },
            ]}
            emptyLabel="No patient assignments were recorded."
            rows={report.assignments}
          />
        </section>

        <footer className="daily-report-footer">Generated from Dentiplus records for the selected receptionist and date.</footer>
      </section>
    </div>
  );
}
