<?php

declare(strict_types=1);

namespace App\Support;

use InvalidArgumentException;
use LogicException;
use PDO;

final class WalkinBilling
{
    public static function pricing(PDO $pdo): array
    {
        $pdo->exec(
            'CREATE TABLE IF NOT EXISTS clinic_pricing (
                id TINYINT UNSIGNED NOT NULL PRIMARY KEY,
                registration_fee DECIMAL(10,2) NOT NULL DEFAULT 100.00,
                consultation_fee DECIMAL(10,2) NOT NULL DEFAULT 100.00,
                insurance_registration_fee DECIMAL(10,2) NOT NULL DEFAULT 50.00,
                insurance_consultation_fee DECIMAL(10,2) NOT NULL DEFAULT 100.00,
                gab_registration_fee DECIMAL(10,2) NOT NULL DEFAULT 55.00,
                gab_consultation_fee DECIMAL(10,2) NOT NULL DEFAULT 80.00
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4'
        );
        $pdo->exec('INSERT IGNORE INTO clinic_pricing (id) VALUES (1)');
        $row = $pdo->query('SELECT * FROM clinic_pricing WHERE id = 1')->fetch(PDO::FETCH_ASSOC);

        return [
            'registrationFee' => (float) $row['registration_fee'],
            'consultationFee' => (float) $row['consultation_fee'],
            'insuranceRegistrationFee' => (float) $row['insurance_registration_fee'],
            'insuranceConsultationFee' => (float) $row['insurance_consultation_fee'],
            'gabRegistrationFee' => (float) $row['gab_registration_fee'],
            'gabConsultationFee' => (float) $row['gab_consultation_fee'],
        ];
    }

    public static function feesForNewPatient(
        PDO $pdo,
        string $paymentMethod = '',
        string $insuranceType = '',
    ): array {
        $fees = self::feesForPaymentMethod(self::pricing($pdo), $paymentMethod, $insuranceType);

        return [
            'registration_fee' => $fees['registrationFee'],
            'consultation_fee' => $fees['consultationFee'],
        ];
    }

    public static function feesForPatient(
        PDO $pdo,
        int $patientId,
        string $paymentMethod = '',
        string $insuranceType = '',
    ): array {
        $statement = $pdo->prepare(
            "SELECT CASE
                WHEN MAX(r.created_at) IS NULL
                  OR DATE_ADD(DATE(MAX(r.created_at)), INTERVAL 1 MONTH) <= CURRENT_DATE()
                THEN 1
                ELSE 0.00
             END AS consultation_due
             FROM billing_records br
             INNER JOIN receipts r ON r.billing_id = br.id
             WHERE br.patient_id = :patient_id
               AND COALESCE(br.bill_type, 'procedure_charge') = 'frontdesk_fees'
               AND COALESCE(br.consultation_fee, 0) > 0"
        );
        $statement->execute(['patient_id' => $patientId]);
        $consultationDue = (bool) $statement->fetchColumn();
        $schedule = self::feesForPaymentMethod(self::pricing($pdo), $paymentMethod, $insuranceType);

        return [
            'registration_fee' => 0.0,
            'consultation_fee' => $consultationDue ? $schedule['consultationFee'] : 0.0,
        ];
    }

    public static function isGabInsuranceType(string $insuranceType): bool
    {
        return preg_match('/\bGAB\b/i', $insuranceType) === 1;
    }

    public static function feesForPaymentMethod(array $pricing, string $paymentMethod, string $insuranceType): array
    {
        if (strtolower(trim($paymentMethod)) === 'insurance') {
            $isGab = self::isGabInsuranceType($insuranceType);

            return [
                'registrationFee' => (float) ($isGab
                    ? $pricing['gabRegistrationFee']
                    : $pricing['insuranceRegistrationFee']),
                'consultationFee' => (float) ($isGab
                    ? $pricing['gabConsultationFee']
                    : $pricing['insuranceConsultationFee']),
            ];
        }

        return [
            'registrationFee' => (float) $pricing['registrationFee'],
            'consultationFee' => (float) $pricing['consultationFee'],
        ];
    }

    public static function validatePayment(array $payload, array $fees): array
    {
        $total = round((float) $fees['registration_fee'] + (float) $fees['consultation_fee'], 2);
        $rawAmount = $payload['payment_amount'] ?? null;

        if (!is_numeric($rawAmount)) {
            throw new InvalidArgumentException('Enter the amount received before saving.');
        }

        $amount = round((float) $rawAmount, 2);
        if ($amount < 0 || $amount > $total + 0.01) {
            throw new InvalidArgumentException('Amount received must be between zero and the total bill.');
        }

        if ($total > 0 && $amount <= 0) {
            throw new InvalidArgumentException('Record a payment greater than zero before saving this walk-in.');
        }

        $method = strtolower(trim((string) ($payload['payment_method'] ?? '')));
        $transactionId = trim((string) ($payload['transaction_id'] ?? ''));
        $insurancePayment = null;
        if ($amount > 0) {
            if (!in_array($method, ['cash', 'mobile_money', 'card', 'pos_momo', 'pos_card', 'check', 'bank_transfer', 'insurance'], true)) {
                throw new InvalidArgumentException('Choose a valid payment method.');
            }

            if (in_array($method, ['mobile_money', 'card', 'pos_momo', 'pos_card', 'check', 'bank_transfer'], true) && $transactionId === '') {
                throw new InvalidArgumentException('A transaction or payment reference is required for this payment method.');
            }

            if ($method === 'insurance') {
                $insurance = is_array($payload['insurance'] ?? null) ? $payload['insurance'] : [];
                $insuranceType = trim((string) ($insurance['insurance_type'] ?? ''));
                $insuranceNumber = trim((string) ($insurance['insurance_number'] ?? ''));
                $expiryDate = trim((string) ($insurance['expiry_date'] ?? ''));
                $rawCoveredAmount = $insurance['insurance_covered_amount'] ?? null;
                $coveredAmount = is_numeric($rawCoveredAmount) ? round((float) $rawCoveredAmount, 2) : 0.0;
                $dateParts = explode('-', $expiryDate);

                if (
                    $insuranceType === ''
                    || $insuranceNumber === ''
                    || count($dateParts) !== 3
                    || !preg_match('/^\d{4}-\d{2}-\d{2}$/', $expiryDate)
                    || !checkdate((int) $dateParts[1], (int) $dateParts[2], (int) $dateParts[0])
                    || !is_numeric($rawCoveredAmount)
                    || $coveredAmount <= 0
                    || abs($coveredAmount - $amount) > 0.01
                ) {
                    throw new InvalidArgumentException('Insurance type, number, valid expiry date, and covered amount matching the payment are required.');
                }

                $insurancePayment = [
                    'insurance_type' => $insuranceType,
                    'company' => trim((string) ($insurance['company'] ?? '')),
                    'insurance_number' => $insuranceNumber,
                    'insurance_category' => trim((string) ($insurance['insurance_category'] ?? '')),
                    'expiry_date' => $expiryDate,
                    'insurance_covered_amount' => $coveredAmount,
                ];
            }
        } elseif ($method !== '' || $transactionId !== '') {
            throw new InvalidArgumentException('A payment method is not needed when no fee is due.');
        }

        return [
            'amount' => $amount,
            'method' => $method,
            'transaction_id' => $transactionId !== '' ? $transactionId : null,
            'insurance' => $insurancePayment,
        ];
    }

    public static function createPaidBill(
        PDO $pdo,
        int $patientId,
        string $patientName,
        array $fees,
        array $payment,
        int $receptionistId,
        string $branch,
    ): array {
        if (!$pdo->inTransaction()) {
            throw new LogicException('Walk-in billing must be saved inside the patient or assignment transaction.');
        }

        $total = round((float) $fees['registration_fee'] + (float) $fees['consultation_fee'], 2);
        $paid = (float) $payment['amount'];
        $remaining = max(0, round($total - $paid, 2));
        $status = $remaining > 0.009 ? 'partially_paid' : 'completed';
        $notes = [];

        if ((float) $fees['registration_fee'] > 0) {
            $notes[] = 'Registration fee: GHS ' . number_format((float) $fees['registration_fee'], 2);
        }
        if ((float) $fees['consultation_fee'] > 0) {
            $notes[] = 'Consultation fee: GHS ' . number_format((float) $fees['consultation_fee'], 2);
        }
        if ($paid > 0) {
            $notes[] = 'Payment processed: ' . ucfirst(str_replace('_', ' ', $payment['method']))
                . ' GHS ' . number_format($paid, 2);
        }

        $insertBill = $pdo->prepare(
            'INSERT INTO billing_records (
                patient_id,
                patient_name,
                amount,
                remaining_amount,
                status,
                created_at,
                notes,
                procedures_data,
                bill_type,
                registration_fee,
                consultation_fee,
                branch
            ) VALUES (
                :patient_id,
                :patient_name,
                :amount,
                :remaining_amount,
                :status,
                CURRENT_TIMESTAMP,
                :notes,
                :procedures_data,
                :bill_type,
                :registration_fee,
                :consultation_fee,
                :branch
            )'
        );
        $insertBill->execute([
            'patient_id' => $patientId,
            'patient_name' => $patientName,
            'amount' => $total,
            'remaining_amount' => $remaining,
            'status' => $status,
            'notes' => implode(' | ', $notes),
            'procedures_data' => json_encode([], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
            'bill_type' => 'frontdesk_fees',
            'registration_fee' => $fees['registration_fee'],
            'consultation_fee' => $fees['consultation_fee'],
            'branch' => $branch !== '' ? $branch : null,
        ]);
        $billingId = (int) $pdo->lastInsertId();
        $receiptNumber = null;

        if ($paid > 0) {
            $receiptNumber = self::nextReceiptNumber($pdo);
            if ($payment['method'] === 'insurance') {
                $insurance = $payment['insurance'];
                $insertInsurance = $pdo->prepare(
                    'INSERT INTO health_insurance (
                        billing_id,
                        receipt_number,
                        patient_name,
                        insurance_type,
                        company,
                        insurance_number,
                        insurance_category,
                        expiry_date,
                        created_at,
                        insurance_covered_amount
                    ) VALUES (
                        :billing_id,
                        :receipt_number,
                        :patient_name,
                        :insurance_type,
                        :company,
                        :insurance_number,
                        :insurance_category,
                        :expiry_date,
                        CURRENT_TIMESTAMP,
                        :insurance_covered_amount
                    )'
                );
                $insertInsurance->execute([
                    'billing_id' => $billingId,
                    'receipt_number' => $receiptNumber,
                    'patient_name' => $patientName,
                    'insurance_type' => $insurance['insurance_type'],
                    'company' => $insurance['company'] !== '' ? $insurance['company'] : null,
                    'insurance_number' => $insurance['insurance_number'],
                    'insurance_category' => $insurance['insurance_category'] !== '' ? $insurance['insurance_category'] : null,
                    'expiry_date' => $insurance['expiry_date'],
                    'insurance_covered_amount' => $paid,
                ]);

                $insertReceipt = $pdo->prepare(
                    'INSERT INTO receipts (
                        receipt_number,
                        billing_id,
                        payment_id,
                        patient_id,
                        receptionist_id,
                        branch,
                        created_at,
                        patient_name
                    ) VALUES (
                        :receipt_number,
                        :billing_id,
                        NULL,
                        :patient_id,
                        :receptionist_id,
                        :branch,
                        CURRENT_TIMESTAMP,
                        :patient_name
                    )'
                );
                $insertReceipt->execute([
                    'receipt_number' => $receiptNumber,
                    'billing_id' => $billingId,
                    'patient_id' => $patientId,
                    'receptionist_id' => $receptionistId > 0 ? $receptionistId : null,
                    'branch' => $branch !== '' ? $branch : null,
                    'patient_name' => $patientName,
                ]);
            } else {
                $insertPayment = $pdo->prepare(
                    'INSERT INTO payments (
                        billing_id,
                        patient_id,
                        patient_name,
                        amount,
                        payment_method,
                        transaction_id,
                        payment_date,
                        receptionist_id,
                        branch
                    ) VALUES (
                        :billing_id,
                        :patient_id,
                        :patient_name,
                        :amount,
                        :payment_method,
                        :transaction_id,
                        CURRENT_DATE,
                        :receptionist_id,
                        :branch
                    )'
                );
                $insertPayment->execute([
                    'billing_id' => $billingId,
                    'patient_id' => $patientId,
                    'patient_name' => $patientName,
                    'amount' => $paid,
                    'payment_method' => $payment['method'],
                    'transaction_id' => $payment['transaction_id'],
                    'receptionist_id' => $receptionistId > 0 ? $receptionistId : null,
                    'branch' => $branch !== '' ? $branch : null,
                ]);
                $paymentId = (int) $pdo->lastInsertId();

                $insertPaymentReference = $pdo->prepare(
                    'INSERT INTO payments_new (payment_id, billing_id, amount, created_at)
                     VALUES (:payment_id, :billing_id, :amount, CURRENT_TIMESTAMP)'
                );
                $insertPaymentReference->execute([
                    'payment_id' => self::nextPaymentReference(),
                    'billing_id' => $billingId,
                    'amount' => $paid,
                ]);

                $insertReceipt = $pdo->prepare(
                    'INSERT INTO receipts (
                        receipt_number,
                        billing_id,
                        payment_id,
                        patient_id,
                        receptionist_id,
                        branch,
                        created_at,
                        patient_name
                    ) VALUES (
                        :receipt_number,
                        :billing_id,
                        :payment_id,
                        :patient_id,
                        :receptionist_id,
                        :branch,
                        CURRENT_TIMESTAMP,
                        :patient_name
                    )'
                );
                $insertReceipt->execute([
                    'receipt_number' => $receiptNumber,
                    'billing_id' => $billingId,
                    'payment_id' => $paymentId,
                    'patient_id' => $patientId,
                    'receptionist_id' => $receptionistId > 0 ? $receptionistId : null,
                    'branch' => $branch !== '' ? $branch : null,
                    'patient_name' => $patientName,
                ]);
            }
        }

        return [
            'billingId' => $billingId,
            'amount' => $total,
            'amountPaid' => $paid,
            'remainingAmount' => $remaining,
            'status' => $status,
            'receiptNumber' => $receiptNumber,
            'registrationFee' => (float) $fees['registration_fee'],
            'consultationFee' => (float) $fees['consultation_fee'],
        ];
    }

    public static function nextReceiptNumber(PDO $pdo): string
    {
        $statement = $pdo->query(
            "SELECT receipt_number
             FROM receipts
             WHERE receipt_number LIKE 'EDC/RCPT-%'
             ORDER BY id DESC
             LIMIT 1"
        );
        $lastReceipt = (string) ($statement->fetchColumn() ?: '');
        $nextNumber = 1;

        if ($lastReceipt !== '' && preg_match('/(\d+)$/', $lastReceipt, $matches)) {
            $nextNumber = ((int) $matches[1]) + 1;
        }

        return 'EDC/RCPT-' . str_pad((string) $nextNumber, 4, '0', STR_PAD_LEFT);
    }

    public static function nextPaymentReference(): string
    {
        return 'PAY-' . str_pad((string) (int) fmod(microtime(true) * 10000, 100000000), 8, '0', STR_PAD_LEFT);
    }
}
