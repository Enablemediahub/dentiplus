import React from 'react';
import { downloadEndOfDayExcel, shareEndOfDayPdfViaWhatsApp } from '../lib/endOfDayExports';
import { createDailyReportWhatsAppMessage, getPaymentProcedureGroups } from '../lib/endOfDayReport';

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

function billTypeLabel(billType) {
  const labels = {
    procedure_charge: 'Procedure bill',
    frontdesk_fees: 'Registration / consultation',
    store_sale: 'Store sale',
  };
  return labels[String(billType ?? '').toLowerCase()] ?? billType ?? 'Payment';
}

function chargeDetails(row) {
  const procedures = (row.procedures ?? [])
    .map((item) => `${item.name} (${money(item.amount)})`)
    .join('; ');
  if (procedures) return procedures;
  if (row.kind === 'store') return row.items || 'Store sale';
  return row.billType === 'procedure_charge' ? 'Procedure details unavailable' : '—';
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
  const [whatsappMessageOpen, setWhatsappMessageOpen] = React.useState(false);
  const [doctorsOnDuty, setDoctorsOnDuty] = React.useState('');
  const [whatsappMessage, setWhatsappMessage] = React.useState('');
  if (!report) return null;
  const paymentProcedureGroups = getPaymentProcedureGroups(report);

  function prepareWhatsAppMessage() {
    setDoctorsOnDuty('');
    setWhatsappMessage(createDailyReportWhatsAppMessage(report));
    setWhatsappMessageOpen(true);
    setShareFeedback('');
  }

  function updateDoctorsOnDuty(value) {
    setDoctorsOnDuty(value);
    setWhatsappMessage(createDailyReportWhatsAppMessage(report, value));
  }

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
          <span>{isAdmin ? 'Review the report and export the records.' : 'Share the report as a PDF or a WhatsApp message.'}</span>
          <div>
            <button className="ghost-button secondary-action--compact" onClick={onClose} type="button">Close preview</button>
            {isAdmin ? (
              <>
                <button className="ghost-button secondary-action--compact" onClick={() => downloadEndOfDayExcel(report)} type="button">Download as Excel</button>
                <button className="primary-button" onClick={() => window.print()} type="button">Download as PDF</button>
              </>
            ) : (
              <>
                <button className="ghost-button secondary-action--compact" onClick={prepareWhatsAppMessage} type="button">Prepare WhatsApp message</button>
                <button className="primary-button" disabled={sharing} onClick={shareOnWhatsApp} type="button">
                  {sharing ? 'Preparing PDF…' : 'Send PDF via WhatsApp'}
                </button>
              </>
            )}
          </div>
        </div>
        {shareFeedback ? <p aria-live="polite" className="daily-report-share-feedback" role="status">{shareFeedback}</p> : null}
        {whatsappMessageOpen && !isAdmin ? (
          <section aria-label="WhatsApp message form" className="daily-report-whatsapp-form">
            <label>
              Doctors on duty
              <input
                onChange={(event) => updateDoctorsOnDuty(event.target.value)}
                placeholder="Enter doctors on duty"
                value={doctorsOnDuty}
              />
            </label>
            <p className="daily-report-note">Review and edit the message before opening WhatsApp. WhatsApp will ask you to choose a chat and confirm sending.</p>
            <label htmlFor="daily-report-whatsapp-message">WhatsApp message</label>
            <textarea
              id="daily-report-whatsapp-message"
              onChange={(event) => setWhatsappMessage(event.target.value)}
              rows={16}
              value={whatsappMessage}
            />
            <div className="daily-report-whatsapp-actions">
              <a
                className="primary-button"
                href={`https://wa.me/?text=${encodeURIComponent(whatsappMessage)}`}
                rel="noreferrer"
                target="_blank"
              >
                Open WhatsApp with message
              </a>
              <button className="ghost-button secondary-action--compact" onClick={() => setWhatsappMessageOpen(false)} type="button">Close message</button>
            </div>
          </section>
        ) : null}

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
          <h2>Payments and procedures by payment method</h2>
          <p className="daily-report-note">Each method total includes patient payments and eDental Store sales. Bill amount is the original charge; amount received is the payment recorded in that transaction.</p>
          {paymentProcedureGroups.groups.length ? paymentProcedureGroups.groups.map((group) => (
            <div className="daily-report-payment-group" key={group.method}>
              <h3>{methodLabel(group.method)} <span>{group.count} transactions · {money(group.amount)}</span></h3>
              <ReportTable
                columns={[
                  { key: 'time', label: 'Recorded' },
                  { key: 'receiptNumber', label: 'Receipt / sale', render: (row) => row.receiptNumber || (row.saleId ? `Sale ${row.saleId}` : '—') },
                  { key: 'patientName', label: 'Patient / customer' },
                  { key: 'folderId', label: 'Folder' },
                  { key: 'billType', label: 'Charge type', render: (row) => billTypeLabel(row.billType) },
                  { key: 'details', label: 'Procedure(s) / items', render: chargeDetails },
                  { key: 'billAmount', label: 'Bill amount', render: (row) => row.billAmount == null ? '—' : money(row.billAmount) },
                  { key: 'amount', label: 'Amount received', render: (row) => money(row.amount) },
                  { key: 'transactionId', label: 'Reference' },
                ]}
                emptyLabel="No transactions were recorded for this method."
                rows={group.transactions}
              />
            </div>
          )) : (
            <p className="daily-report-note">No patient payments or store sales were recorded for this date.</p>
          )}
          {paymentProcedureGroups.proceduresWithoutPayment.length ? (
            <div className="daily-report-payment-group">
              <h3>Procedure bills without a payment recorded today</h3>
              <ReportTable
                columns={[
                  { key: 'time', label: 'Billed' },
                  { key: 'patientName', label: 'Patient' },
                  { key: 'folderId', label: 'Folder' },
                  { key: 'dentistName', label: 'Dentist' },
                  { key: 'procedures', label: 'Procedure(s)', render: (row) => chargeDetails({ ...row, billType: 'procedure_charge' }) },
                  { key: 'amount', label: 'Bill amount', render: (row) => money(row.amount) },
                  { key: 'status', label: 'Status' },
                ]}
                emptyLabel="No procedure bills without a payment were recorded."
                rows={paymentProcedureGroups.proceduresWithoutPayment}
              />
            </div>
          ) : null}
          <p className="daily-report-payment-grand-total">
            Total collected across payment methods: <strong>{money(report.paymentCollectionTotal ?? report.paymentTotal)}</strong>
            {' '}· {report.paymentCollectionCount ?? report.payments.length} transactions
          </p>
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
          <h2>Patients assigned to dentists</h2>
          <ReportTable
            columns={[
              { key: 'time', label: 'Assigned' }, { key: 'patientName', label: 'Patient' },
              { key: 'folderId', label: 'Folder' }, { key: 'dentistName', label: 'Dentist' },
              { key: 'status', label: 'Status' },
            ]}
            emptyLabel="No patient assignments were recorded."
            rows={report.assignments}
          />
        </section>

        <footer className="daily-report-footer">Generated from Dentiplus records for the selected receptionist and date. Procedure bills without a payment today are shown separately from collected payments.</footer>
      </section>
    </div>
  );
}
