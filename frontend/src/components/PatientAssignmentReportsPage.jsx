import React from 'react';
import { PortalIcon } from './PortalIcon';
import { matchesAssignmentStaff } from '../lib/patientAssignmentReports';

const value = (item, ...keys) => keys.map((key) => item?.[key]).find((entry) => entry !== undefined && entry !== null && entry !== '') ?? '';

export function PatientAssignmentReportsPage({ assignments, currentUser, role, staff }) {
  const [search, setSearch] = React.useState('');
  const [receptionist, setReceptionist] = React.useState('all');
  const [dentist, setDentist] = React.useState('all');
  const [status, setStatus] = React.useState('all');
  const [dateFrom, setDateFrom] = React.useState('');
  const [dateTo, setDateTo] = React.useState('');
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
            <p>Review which patients each receptionist assigned to each dentist.</p>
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
          {select('Status', status, setStatus, ['assigned', 'waiting', 'completed'])}
          <label className="field-block reception-inline-field"><span>From date</span><input onChange={(event) => setDateFrom(event.target.value)} type="date" value={dateFrom} /></label>
          <label className="field-block reception-inline-field"><span>To date</span><input onChange={(event) => setDateTo(event.target.value)} type="date" value={dateTo} /></label>
          <button className="payments-ledger-reset" onClick={() => { setSearch(''); setReceptionist('all'); setDentist('all'); setStatus('all'); setDateFrom(''); setDateTo(''); }} type="button">Reset filters</button>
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
          <span className="table-counter">{filtered.length} results</span>
        </div>
        <div className="table-wrap"><table className="data-table">
          <thead><tr><th>Patient</th><th>Phone</th><th>Visit reason</th><th>Dentist</th><th>Receptionist</th><th>Assigned</th><th>Status</th></tr></thead>
          <tbody>{filtered.length ? filtered.map((item) => <tr key={item.assignmentId ?? `${item.patientId}-${item.assignmentTime}`}>
            <td><strong>{item.patientName || 'Unknown patient'}</strong><span className="table-subcopy">{item.folderId || 'No folder ID'}</span></td>
            <td>{item.phone || '—'}</td><td>{item.visitReason || '—'}</td><td>{item.reportDentist}</td><td>{item.reportReceptionist}</td><td>{item.reportDate || '—'}{item.assignmentTime ? ` · ${item.assignmentTime}` : ''}</td><td>{item.reportStatus}</td>
          </tr>) : <tr><td colSpan="7">No assignments match the current search and filters.</td></tr>}</tbody>
        </table></div>
      </section>
    </>
  );
}
