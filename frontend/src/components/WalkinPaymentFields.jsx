import React from 'react';
import { DEFAULT_INSURANCE_NAMES, normalizeInsuranceNameOption } from '../lib/insurance';

export function WalkinPaymentFields({ fees, payment, onChange, insuranceCatalog = [] }) {
  const total = Number(fees.registrationFee) + Number(fees.consultationFee);
  const amount = Number(payment.payment_amount || 0);
  const usesInsurance = payment.payment_method === 'insurance';
  const needsTransactionId = ['mobile_money', 'card', 'pos_momo', 'pos_card', 'check', 'bank_transfer'].includes(payment.payment_method);
  const referenceLabel = ({ mobile_money: 'Mobile Money transaction ID', card: 'Card transaction ID', pos_momo: 'POS MoMo reference', pos_card: 'POS Card reference', check: 'Cheque number', bank_transfer: 'Bank transfer reference' })[payment.payment_method];
  const insurance = payment.insurance ?? {};
  const insuranceTypeOptions = (insuranceCatalog.length > 0 ? insuranceCatalog : DEFAULT_INSURANCE_NAMES)
    .map(normalizeInsuranceNameOption)
    .filter(Boolean);

  return (
    <div className="workspace-form-section">
      <h4>Registration and consultation bill</h4>
      <p className="procedure-charge-default">{fees.ruleLabel}</p>
      <div className="form-grid">
        <label className="field-block">
          <span>Registration fee (GHS)</span>
          <input readOnly type="text" value={Number(fees.registrationFee).toFixed(2)} />
        </label>
        <label className="field-block">
          <span>Consultation fee (GHS)</span>
          <input readOnly type="text" value={Number(fees.consultationFee).toFixed(2)} />
        </label>
        <label className="field-block">
          <span>{usesInsurance ? 'Insurance covered amount (GHS)' : 'Amount received (GHS)'}</span>
          <input
            disabled={total <= 0}
            max={total}
            min={total > 0 ? '0.01' : '0'}
            name={usesInsurance ? 'insurance_covered_amount' : 'payment_amount'}
            onChange={onChange}
            required={total > 0}
            step="0.01"
            type="number"
            value={usesInsurance ? insurance.insurance_covered_amount : payment.payment_amount}
          />
        </label>
        <label className="field-block">
          <span>Payment method</span>
          <select
            disabled={total <= 0}
            name="payment_method"
            onChange={onChange}
            required={amount > 0}
            value={payment.payment_method}
          >
            <option value="">Choose payment method</option>
            <option value="cash">Cash</option>
            <option value="mobile_money">Mobile Money</option>
            <option value="card">Card</option>
            <option value="pos_momo">POS MoMo</option>
            <option value="pos_card">POS Card</option>
            <option value="check">Check</option>
            <option value="bank_transfer">Bank Transfer</option>
            <option value="insurance">Insurance</option>
          </select>
        </label>
        {needsTransactionId ? (
          <label className="field-block">
            <span>{referenceLabel}</span>
            <input
              name="transaction_id"
              onChange={onChange}
              required={total > 0}
              type="text"
              value={payment.transaction_id}
            />
          </label>
        ) : null}
        {usesInsurance ? (
          <>
            <label className="field-block">
              <span>Insurance type</span>
              <select
                name="insurance_type"
                onChange={onChange}
                required={total > 0}
                value={insurance.insurance_type ?? ''}
              >
                <option value="">Choose insurance type</option>
                {insuranceTypeOptions.map((name) => (
                  <option key={name} value={name}>{name}</option>
                ))}
              </select>
            </label>
            <label className="field-block">
              <span>Insurance number</span>
              <input
                name="insurance_number"
                onChange={onChange}
                required={total > 0}
                type="text"
                value={insurance.insurance_number ?? ''}
              />
            </label>
            <label className="field-block">
              <span>Expiry date</span>
              <input
                name="insurance_expiry_date"
                onChange={onChange}
                required={total > 0}
                type="date"
                value={insurance.expiry_date ?? ''}
              />
            </label>
            <label className="field-block">
              <span>Company (optional)</span>
              <input
                name="insurance_company"
                onChange={onChange}
                type="text"
                value={insurance.company ?? ''}
              />
            </label>
            <label className="field-block">
              <span>Category (optional)</span>
              <input
                name="insurance_category"
                onChange={onChange}
                type="text"
                value={insurance.insurance_category ?? ''}
              />
            </label>
          </>
        ) : null}
      </div>
      <p className="procedure-charge-default">
        Total due: GHS {total.toFixed(2)}. {total > 0
          ? 'Choose a method and enter the amount received or covered. Mobile Money and Card require a transaction ID; Insurance requires provider, membership number, and expiry date.'
          : 'No payment is due for this visit.'}
      </p>
    </div>
  );
}
