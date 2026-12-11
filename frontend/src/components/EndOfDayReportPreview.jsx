import React from 'react';
import { downloadEndOfDayExcel, shareEndOfDayPdfViaWhatsApp } from '../lib/endOfDayExports';

function money(value) {
  return `GHS ${Number(value ?? 0).toLocaleString('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function methodLabel(method) {
  const labels = {
    cash: 'Cash', mobile_money: 'Mobile Money', card: 'Card', paystack: 'Paystack',
    pos_momo: 'POS MoMo', pos_card: 'POS Card', check: 'Check', cheque: 'Check',
    bank: 'Bank', bank_transfer: 'Bank Transfer', insurance: 'Insurance',
  };
  return labels[String(method ?? '').toLowerCase()] ?? method ?? 'Other';
}

function ReportTable({ columns, rows, emptyLabel, footer }) {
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
        {footer ? <tfoot>{footer}</tfoot> : null}
      </table>
    </div>
  );
}

export function EndOfDayReportPreview({ report, onClose, isAdmin = false }) {
  const [sharing, setSharing] = React.useState(false);
  const [shareFeedback, setShareFeedback] = React.useState('');
  if (!report) return null;

  async function shareOnWhatsApp() {
    setSharing(true);
    setShareFeedback('');
    try {
      const result = await shareEndOfDayPdfViaWhatsApp(report);
      setShareFeedback(result === 'fallback'
        ? `Saved ${report.receptionistFirstName || 'Receptionist'}-${report.date}.pdf and opened WhatsApp Web. Attach the saved PDF to a contact or group.`
        : 'Choose WhatsApp, then select a contact or group to send the PDF.');
    } catch (error) {
      if (error?.name !== 'AbortError') setShareFeedback(error instanceof Error ? error.message : 'Unable to share the PDF.');
    } finally {
      setSharing(false);
    }
  }

  return (
    <div className="daily-report-backdrop daily-report-print-root" onClick={onClose} role="presentation">
      <section aria-labelledby="daily-report-title" aria-modal="true" className="daily-report-sheet" onClick={(event) => event.stopPropagation()} role="dialog">
        <div className="daily-report-actions">
          <span>{isAdmin ? 'Review the report and export the records.' : 'Review the report, then send its PDF through WhatsApp.'}</span>
          <div>
            <button className="ghost-button secondary-action--compact" onClick={onClose} type="button">Close preview</button>
            {isAdmin ? (
              <>
                <button className="ghost-button secondary-action--compact" onClick={() => downloadEndOfDayExcel(report)} type="button">Download as Excel</button>
                <button className="primary-button" onClick={() => window.print()} type="button">Download as PDF</button>
              </>
            ) : (
              <button className="primary-button" disabled={sharing} onClick={shareOnWhatsApp} type="button">
                {sharing ? 'Preparing PDF…' : 'Send via WhatsApp'}
              </button>
            )}
          </div>
        </div>
        {shareFeedback ? <p aria-live="polite" className="daily-report-share-feedback" role="status">{shareFeedback}</p> : null}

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
          <article><span>Procedures charged</span><strong>{(report.procedures ?? []).length}</strong><small>Procedure bills recorded</small></article>
        </section>

        <section className="daily-report-section">
          <h2>Payment totals by method</h2>
          <ReportTable
            columns={[
              { key: 'method', label: 'Method', render: (row) => methodLabel(row.method) },
              { key: 'count', label: 'Transactions' },
              { key: 'amount', label: 'Total', render: (row) => money(row.amount) },
            ]}
            emptyLabel="No patient payments were recorded for this date."
            footer={<tr><th>Total collected</th><th>{report.paymentCollectionCount ?? report.payments.length}</th><th>{money(report.paymentCollectionTotal ?? report.paymentTotal)}</th></tr>}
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
          <ReportTable
            columns={[
              { key: 'time', label: 'Sold' }, { key: 'saleId', label: 'Sale ID' },
              { key: 'items', label: 'Items' }, { key: 'method', label: 'Payment method', render: (row) => methodLabel(row.method) },
              { key: 'transactionId', label: 'Reference' }, { key: 'amount', label: 'Total', render: (row) => money(row.amount) },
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

        <section className="daily-report-section">
          <h2>Procedures charged</h2>
          <ReportTable
            columns={[
              { key: 'time', label: 'Billed' }, { key: 'patientName', label: 'Patient' },
              { key: 'folderId', label: 'Folder' }, { key: 'dentistName', label: 'Dentist' },
              { key: 'procedures', label: 'Procedures', render: (row) => (row.procedures ?? []).map((item) => `${item.name} (${money(item.amount)})`).join('; ') || 'Procedure details unavailable' },
              { key: 'amount', label: 'Bill total', render: (row) => money(row.amount) }, { key: 'status', label: 'Status' },
            ]}
            emptyLabel="No linked procedure bills were recorded on this date."
            rows={report.procedures ?? []}
          />
        </section>

        <footer className="daily-report-footer">Generated from Dentiplus records for the selected receptionist and date. Payment totals include patient payments and eDental Store sales.</footer>
      </section>
    </div>
  );
}
