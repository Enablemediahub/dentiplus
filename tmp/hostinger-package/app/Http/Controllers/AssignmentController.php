<?php

declare(strict_types=1);

namespace App\Http\Controllers;

use App\Support\Auth;
use App\Support\Database;
use App\Support\Env;
use App\Support\Request;
use App\Support\Response;
use PDO;
use Throwable;

final class AssignmentController extends Controller
{
    public function index(): void
    {
        $user = $this->authUser();
        $role = $this->normalizedRole($user);
        $staffId = isset($user['staff_id']) ? (int) $user['staff_id'] : 0;
        $branch = trim((string) ($user['branch'] ?? ''));
        $pdo = Database::connection();
        $this->ensureAssignmentBillingSchema($pdo);

        Response::json([
            'items' => $this->activeAssignments($pdo, $role, $staffId, $branch),
            'reportItems' => $this->activeAssignments($pdo, $role, $staffId, $branch, true),
            'candidatePatients' => $this->candidatePatients($pdo, $role, $staffId, $branch),
            'dentists' => $this->dentists($pdo, $role, $staffId, $branch),
        ]);
    }

    public function store(): void
    {
        $user = $this->authUser();
        $role = $this->normalizedRole($user);
        if (!in_array($role, ['receptionist', 'admin'], true)) {
            Response::json(['message' => 'Only reception or admin can assign walk-in patients.'], 403);
        }

        $staffId = isset($user['staff_id']) ? (int) $user['staff_id'] : 0;
        $branch = trim((string) ($user['branch'] ?? ''));
        $payload = Request::json();
        $pdo = Database::connection();
        $this->ensureAssignmentBillingSchema($pdo);

        $patientId = isset($payload['patient_id']) ? (int) $payload['patient_id'] : 0;
        $dentistId = isset($payload['dentist_id']) ? (int) $payload['dentist_id'] : 0;
        $visitReason = trim((string) ($payload['assignment_visit_reason'] ?? ''));

        if ($patientId <= 0 || $dentistId <= 0 || $visitReason === '') {
            Response::json(['message' => 'Patient, dentist, and reason for visit are required.'], 422);
        }

        if ($role === 'receptionist' && $branch !== '' && !$this->dentistBelongsToBranch($pdo, $dentistId, $branch)) {
            Response::json(['message' => 'The selected dentist is not available for your branch.'], 422);
        }

        $pdo->beginTransaction();

        try {
            $patientStatement = $pdo->prepare(
                'SELECT id
                 FROM patients
                 WHERE id = :patient_id
                 FOR UPDATE'
            );
            $patientStatement->execute(['patient_id' => $patientId]);
            $patient = $patientStatement->fetch(PDO::FETCH_ASSOC);
            if (!$patient) {
                $pdo->rollBack();
                Response::json(['message' => 'The selected patient could not be found.'], 404);
            }

            $existing = $pdo->prepare(
                'SELECT id
                 FROM patient_assignments
                 WHERE patient_id = :patient_id
                   AND status = :status
                 ORDER BY id DESC
                 LIMIT 1'
            );
            $existing->execute([
                'patient_id' => $patientId,
                'status' => 'waiting',
            ]);
            $existingAssignmentId = (int) ($existing->fetchColumn() ?: 0);

            $assignmentTime = date('Y-m-d H:i:s');

            if ($existingAssignmentId > 0) {
                $updateAssignment = $pdo->prepare(
                    'UPDATE patient_assignments
                     SET dentist_id = :dentist_id,
                         receptionist_id = :receptionist_id,
                         assignment_visit_reason = :assignment_visit_reason,
                         assignment_time = :assignment_time
                     WHERE id = :id
                       AND status = :status'
                );
                $updateAssignment->execute([
                    'dentist_id' => $dentistId,
                    'receptionist_id' => $staffId,
                    'assignment_visit_reason' => $visitReason,
                    'assignment_time' => $assignmentTime,
                    'id' => $existingAssignmentId,
                    'status' => 'waiting',
                ]);
                $assignmentId = $existingAssignmentId;
            } else {
                $insert = $pdo->prepare(
                    'INSERT INTO patient_assignments (patient_id, dentist_id, receptionist_id, assignment_visit_reason, assignment_time, status)
                     VALUES (:patient_id, :dentist_id, :receptionist_id, :assignment_visit_reason, :assignment_time, :status)'
                );
                $insert->execute([
                    'patient_id' => $patientId,
                    'dentist_id' => $dentistId,
                    'receptionist_id' => $staffId,
                    'assignment_visit_reason' => $visitReason,
                    'assignment_time' => $assignmentTime,
                    'status' => 'waiting',
                ]);
                $assignmentId = (int) $pdo->lastInsertId();
            }

            $updatePatient = $pdo->prepare(
                'UPDATE patients
                 SET status = :status,
                     dentist_id = :dentist_id,
                     assignment_visit_reason = :assignment_visit_reason,
                     assignment_time = :assignment_time
                 WHERE id = :id'
            );
            $updatePatient->execute([
                'status' => 'waiting',
                'dentist_id' => $dentistId,
                'assignment_visit_reason' => $visitReason,
                'assignment_time' => date('H:i:s'),
                'id' => $patientId,
            ]);

            $pdo->commit();
        } catch (Throwable $exception) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            Response::json([
                'message' => 'Unable to assign the patient. No changes were saved.',
                'details' => Env::get('APP_DEBUG', 'false') === 'true' ? $exception->getMessage() : null,
            ], 500);
        }

        $message = $existingAssignmentId > 0
            ? 'Patient assignment updated successfully.'
            : 'Patient assigned successfully.';

        Response::json([
            'message' => $message,
            'items' => $this->activeAssignments($pdo, $role, $staffId, $branch),
            'candidatePatients' => $this->candidatePatients($pdo, $role, $staffId, $branch),
            'dentists' => $this->dentists($pdo, $role, $staffId, $branch),
        ]);
    }

    public function complete(): void
    {
        $user = $this->authUser();
        $role = $this->normalizedRole($user);
        $staffId = isset($user['staff_id']) ? (int) $user['staff_id'] : 0;
        $branch = trim((string) ($user['branch'] ?? ''));
        $payload = Request::json();
        $pdo = Database::connection();
        $this->ensureAssignmentBillingSchema($pdo);

        $assignmentId = isset($payload['assignment_id']) ? (int) $payload['assignment_id'] : 0;
        $patientId = isset($payload['patient_id']) ? (int) ($payload['patient_id'] ?? 0) : 0;

        if ($assignmentId <= 0 || $patientId <= 0) {
            Response::json(['message' => 'Assignment and patient IDs are required.'], 422);
        }

        $pdo->beginTransaction();

        try {
            $updateAssignment = $pdo->prepare(
                'UPDATE patient_assignments
                 SET status = :status
                 WHERE id = :id AND status = :current_status'
            );
            $updateAssignment->execute([
                'status' => 'completed',
                'id' => $assignmentId,
                'current_status' => 'waiting',
            ]);

            $updatePatient = $pdo->prepare(
                'UPDATE patients
                 SET status = :status,
                     dentist_id = NULL,
                     completed_time = :completed_time
                 WHERE id = :id'
            );
            $updatePatient->execute([
                'status' => 'completed',
                'completed_time' => date('Y-m-d H:i:s'),
                'id' => $patientId,
            ]);

            $pdo->commit();
        } catch (Throwable $exception) {
            $pdo->rollBack();
            Response::json(['message' => 'Unable to update the assignment right now.'], 500);
        }

        Response::json([
            'message' => 'Patient removed from the waiting queue.',
            'items' => $this->activeAssignments($pdo, $role, $staffId, $branch),
            'candidatePatients' => $this->candidatePatients($pdo, $role, $staffId, $branch),
            'dentists' => $this->dentists($pdo, $role, $staffId, $branch),
        ]);
    }

    public function cancel(): void
    {
        $user = $this->authUser();
        $role = $this->normalizedRole($user);
        $staffId = isset($user['staff_id']) ? (int) $user['staff_id'] : 0;
        $branch = trim((string) ($user['branch'] ?? ''));
        if (!in_array($role, ['receptionist', 'admin'], true) || ($role === 'receptionist' && $staffId <= 0)) {
            Response::json(['message' => 'Only reception or admin can cancel a waiting-list assignment.'], 403);
        }

        $payload = Request::json();
        $assignmentId = isset($payload['assignment_id']) ? (int) $payload['assignment_id'] : 0;
        if ($assignmentId <= 0) {
            Response::json(['message' => 'A valid assignment ID is required.'], 422);
        }

        $pdo = Database::connection();

        try {
            $this->ensureRegisteredPatientStatus($pdo);
            $pdo->beginTransaction();

            $sql = 'SELECT pa.id, pa.patient_id
                    FROM patient_assignments pa
                    WHERE pa.id = :assignment_id
                      AND pa.status = :status';
            $params = [
                'assignment_id' => $assignmentId,
                'status' => 'waiting',
            ];

            if ($role === 'receptionist') {
                $sql .= ' AND pa.receptionist_id = :receptionist_id';
                $params['receptionist_id'] = $staffId;

                if ($branch !== '') {
                    $sql .= ' AND (
                        EXISTS (
                            SELECT 1
                            FROM staff_branches sb
                            WHERE sb.staff_id = pa.dentist_id
                              AND (sb.branch = :matching_branch OR sb.branch IS NULL)
                        )
                        OR NOT EXISTS (
                            SELECT 1
                            FROM staff_branches sb
                            WHERE sb.staff_id = pa.dentist_id
                        )
                    )';
                    $params['matching_branch'] = $branch;
                }
            }

            $sql .= ' FOR UPDATE';
            $assignmentStatement = $pdo->prepare($sql);
            $assignmentStatement->execute($params);
            $assignment = $assignmentStatement->fetch(PDO::FETCH_ASSOC);
            if (!$assignment) {
                $pdo->rollBack();
                Response::json(['message' => 'The waiting-list assignment was not found or is no longer available.'], 404);
            }

            $updateAssignment = $pdo->prepare(
                'UPDATE patient_assignments
                 SET status = :status
                 WHERE id = :id AND status = :current_status'
            );
            $updateAssignment->execute([
                'status' => 'cancelled',
                'id' => $assignmentId,
                'current_status' => 'waiting',
            ]);

            $updatePatient = $pdo->prepare(
                'UPDATE patients
                 SET status = :status,
                     dentist_id = NULL
                 WHERE id = :id AND status = :current_status'
            );
            $updatePatient->execute([
                'status' => 'registered',
                'id' => (int) $assignment['patient_id'],
                'current_status' => 'waiting',
            ]);

            $pdo->commit();
        } catch (Throwable $exception) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            error_log(sprintf(
                'Unable to cancel waiting-list assignment %d: %s',
                $assignmentId,
                $exception->getMessage(),
            ));
            Response::json([
                'message' => 'Unable to cancel the waiting-list assignment right now.',
                'details' => Env::get('APP_DEBUG', 'false') === 'true' ? $exception->getMessage() : null,
            ], 500);
        }

        Response::json([
            'message' => 'Patient cancelled from the waiting list. Assignment history was retained.',
            'items' => $this->activeAssignments($pdo, $role, $staffId, $branch),
            'candidatePatients' => $this->candidatePatients($pdo, $role, $staffId, $branch),
            'dentists' => $this->dentists($pdo, $role, $staffId, $branch),
        ]);
    }

    private function activeAssignments(PDO $pdo, string $role, int $staffId, string $branch, bool $includeHistory = false): array
    {
        $sql = "
            SELECT
                pa.id,
                pa.patient_id,
                pa.dentist_id,
                pa.receptionist_id,
                pa.assignment_visit_reason,
                pa.assignment_time,
                pa.status,
                p.folder_id,
                p.old_folder_id,
                p.phone,
                p.first_name,
                p.last_name,
                p.other_names,
                s.first_name AS dentist_first_name,
                s.last_name AS dentist_last_name,
                s.other_names AS dentist_other_names,
                r.first_name AS receptionist_first_name,
                r.last_name AS receptionist_last_name,
                r.other_names AS receptionist_other_names
            FROM patient_assignments pa
            INNER JOIN patients p ON p.id = pa.patient_id
            LEFT JOIN staff s ON s.id = pa.dentist_id
            LEFT JOIN staff r ON r.id = pa.receptionist_id
            WHERE 1 = 1";

        $params = [];
        if (!$includeHistory) {
            $sql .= ' AND pa.status = :status';
            $params['status'] = 'waiting';
        }

        if ($role === 'receptionist' && $staffId > 0) {
            $sql .= ' AND pa.receptionist_id = :receptionist_id';
            $params['receptionist_id'] = $staffId;
        } elseif ($role === 'dentist' && $staffId > 0) {
            $sql .= ' AND pa.dentist_id = :dentist_id';
            $params['dentist_id'] = $staffId;
        }

        if ($role === 'receptionist' && $branch !== '') {
            $sql .= ' AND (
                EXISTS (
                    SELECT 1
                    FROM staff_branches sb
                    WHERE sb.staff_id = pa.dentist_id
                      AND (sb.branch = :branch OR sb.branch IS NULL)
                )
                OR NOT EXISTS (
                    SELECT 1
                    FROM staff_branches sb
                    WHERE sb.staff_id = pa.dentist_id
                )
            )';
            $params['branch'] = $branch;
        }

        $sql .= $includeHistory
            ? ' ORDER BY pa.assignment_time DESC, pa.id DESC'
            : ' ORDER BY pa.assignment_time ASC, pa.id ASC';

        $statement = $pdo->prepare($sql);
        $statement->execute($params);
        $rows = $statement->fetchAll(PDO::FETCH_ASSOC);
        $dentistBillingAudits = $includeHistory
            ? $this->dentistBillingAuditsByAssignment($pdo, $rows)
            : [];
        $frontdeskPaymentAudits = $includeHistory
            ? $this->frontdeskPaymentAuditsByPatient($pdo, $rows)
            : [];

        return array_map(static function (array $row) use ($dentistBillingAudits, $frontdeskPaymentAudits): array {
            $name = trim(implode(' ', array_filter([
                $row['first_name'] ?? '',
                $row['other_names'] ?? '',
                $row['last_name'] ?? '',
            ])));
            $dentistBillingAudit = $dentistBillingAudits[(int) $row['id']] ?? [];
            $frontdeskPaymentAudit = $frontdeskPaymentAudits[(int) $row['patient_id']] ?? [];

            return [
                'id' => (int) $row['id'],
                'assignmentId' => (int) $row['id'],
                'patientId' => (int) $row['patient_id'],
                'receptionistId' => isset($row['receptionist_id']) ? (int) $row['receptionist_id'] : null,
                'dentistId' => isset($row['dentist_id']) ? (int) $row['dentist_id'] : null,
                'folderId' => (string) ($row['folder_id'] ?? ''),
                'oldFolderId' => (string) ($row['old_folder_id'] ?? ''),
                'patientName' => $name,
                'phone' => (string) ($row['phone'] ?? ''),
                'visitReason' => (string) ($row['assignment_visit_reason'] ?? ''),
                'dentistName' => !empty($row['dentist_first_name']) ? Auth::staffDisplayName([
                    'first_name' => $row['dentist_first_name'] ?? '',
                    'last_name' => $row['dentist_last_name'] ?? '',
                    'other_names' => $row['dentist_other_names'] ?? '',
                    'staff_role' => 'dentist',
                ]) : 'Unassigned',
                'receptionistName' => !empty($row['receptionist_first_name']) ? Auth::staffDisplayName([
                    'first_name' => $row['receptionist_first_name'] ?? '',
                    'last_name' => $row['receptionist_last_name'] ?? '',
                    'other_names' => $row['receptionist_other_names'] ?? '',
                    'staff_role' => 'receptionist',
                ]) : 'Unknown receptionist',
                'assignmentDate' => isset($row['assignment_time']) ? date('Y-m-d', strtotime((string) $row['assignment_time'])) : '',
                'assignmentTime' => isset($row['assignment_time']) ? date('g:i A', strtotime((string) $row['assignment_time'])) : '',
                'status' => ucfirst((string) ($row['status'] ?? 'waiting')),
                'frontdeskBillCount' => (int) ($frontdeskPaymentAudit['billCount'] ?? 0),
                'frontdeskBillingIds' => implode(', ', $frontdeskPaymentAudit['billingIds'] ?? []),
                'billAmount' => isset($frontdeskPaymentAudit['billAmount']) ? (float) $frontdeskPaymentAudit['billAmount'] : null,
                'billBalance' => isset($frontdeskPaymentAudit['billBalance']) ? (float) $frontdeskPaymentAudit['billBalance'] : null,
                'registrationFee' => (float) ($frontdeskPaymentAudit['registrationFee'] ?? 0),
                'registrationFeePaid' => (float) ($frontdeskPaymentAudit['registrationFeePaid'] ?? 0),
                'registrationFeeUnallocated' => (float) ($frontdeskPaymentAudit['registrationFeeUnallocated'] ?? 0),
                'consultationFee' => (float) ($frontdeskPaymentAudit['consultationFee'] ?? 0),
                'consultationFeePaid' => (float) ($frontdeskPaymentAudit['consultationFeePaid'] ?? 0),
                'consultationFeeUnallocated' => (float) ($frontdeskPaymentAudit['consultationFeeUnallocated'] ?? 0),
                'paymentRecordCount' => (int) ($frontdeskPaymentAudit['paymentRecordCount'] ?? 0),
                'paymentMethods' => implode(', ', $frontdeskPaymentAudit['paymentMethods'] ?? []),
                'paymentTransactions' => implode(', ', $frontdeskPaymentAudit['paymentTransactions'] ?? []),
                'receiptCount' => (int) ($frontdeskPaymentAudit['receiptCount'] ?? 0),
                'receiptNumbers' => implode(', ', $frontdeskPaymentAudit['receiptNumbers'] ?? []),
                'unpaidFrontdeskBillCount' => (int) ($frontdeskPaymentAudit['unpaidBillCount'] ?? 0),
                'dentistBillCount' => (int) ($dentistBillingAudit['billCount'] ?? 0),
                'dentistBillingIds' => implode(', ', $dentistBillingAudit['billingIds'] ?? []),
                'dentistBillLinkType' => (string) ($dentistBillingAudit['linkType'] ?? ''),
                'dentistProcedureSummary' => implode('; ', array_unique($dentistBillingAudit['procedures'] ?? [])),
                'dentistBillAmount' => isset($dentistBillingAudit['billAmount']) ? (float) $dentistBillingAudit['billAmount'] : null,
                'dentistBillBalance' => isset($dentistBillingAudit['billBalance']) ? (float) $dentistBillingAudit['billBalance'] : null,
                'dentistPaymentRecordCount' => (int) ($dentistBillingAudit['paymentRecordCount'] ?? 0),
                'dentistPaymentMethods' => implode(', ', $dentistBillingAudit['paymentMethods'] ?? []),
                'dentistPaymentTransactions' => implode(', ', $dentistBillingAudit['paymentTransactions'] ?? []),
                'dentistReceiptCount' => (int) ($dentistBillingAudit['receiptCount'] ?? 0),
                'dentistReceiptNumbers' => implode(', ', $dentistBillingAudit['receiptNumbers'] ?? []),
                'unlinkedDentistBillCount' => (int) ($dentistBillingAudit['unlinkedBillCount'] ?? 0),
            ];
        }, $rows);
    }

    private function frontdeskPaymentAuditsByPatient(PDO $pdo, array $assignmentRows): array
    {
        $patientIds = array_values(array_unique(array_filter(array_map(
            static fn (array $row): int => (int) ($row['patient_id'] ?? 0),
            $assignmentRows,
        ))));
        if ($patientIds === []) {
            return [];
        }

        $placeholders = [];
        $params = [];
        foreach ($patientIds as $index => $patientId) {
            $placeholder = ':patient_id_' . $index;
            $placeholders[] = $placeholder;
            $params['patient_id_' . $index] = $patientId;
        }

        $statement = $pdo->prepare(
            "SELECT
                br.id AS billing_id,
                br.patient_id,
                br.amount,
                br.remaining_amount,
                br.registration_fee,
                br.consultation_fee,
                (SELECT COUNT(*) FROM payments audit_payment WHERE audit_payment.billing_id = br.id) AS payment_count,
                (SELECT COUNT(*) FROM health_insurance audit_insurance WHERE audit_insurance.billing_id = br.id) AS insurance_count,
                (SELECT GROUP_CONCAT(DISTINCT audit_payment.payment_method ORDER BY audit_payment.payment_method SEPARATOR ', ')
                 FROM payments audit_payment WHERE audit_payment.billing_id = br.id) AS payment_methods,
                (SELECT GROUP_CONCAT(DISTINCT audit_payment.transaction_id ORDER BY audit_payment.transaction_id SEPARATOR ', ')
                 FROM payments audit_payment
                 WHERE audit_payment.billing_id = br.id
                   AND NULLIF(TRIM(audit_payment.transaction_id), '') IS NOT NULL) AS payment_transactions,
                (SELECT COUNT(*)
                 FROM receipts audit_receipt
                 WHERE audit_receipt.billing_id = br.id
                   AND NULLIF(TRIM(audit_receipt.receipt_number), '') IS NOT NULL) AS receipt_count,
                (SELECT GROUP_CONCAT(DISTINCT audit_receipt.receipt_number ORDER BY audit_receipt.receipt_number SEPARATOR ', ')
                 FROM receipts audit_receipt
                 WHERE audit_receipt.billing_id = br.id
                   AND NULLIF(TRIM(audit_receipt.receipt_number), '') IS NOT NULL) AS receipt_numbers
             FROM billing_records br
             WHERE br.bill_type = 'frontdesk_fees'
               AND br.patient_id IN (" . implode(', ', $placeholders) . ')
             ORDER BY br.created_at ASC, br.id ASC'
        );
        $statement->execute($params);
        $audits = [];
        foreach ($statement->fetchAll(PDO::FETCH_ASSOC) as $bill) {
            $patientId = (int) $bill['patient_id'];
            $audit = $audits[$patientId] ?? [
                'billCount' => 0,
                'billingIds' => [],
                'billAmount' => 0.0,
                'billBalance' => 0.0,
                'registrationFee' => 0.0,
                'registrationFeePaid' => 0.0,
                'registrationFeeUnallocated' => 0.0,
                'consultationFee' => 0.0,
                'consultationFeePaid' => 0.0,
                'consultationFeeUnallocated' => 0.0,
                'paymentRecordCount' => 0,
                'paymentMethods' => [],
                'paymentTransactions' => [],
                'receiptCount' => 0,
                'receiptNumbers' => [],
                'unpaidBillCount' => 0,
            ];
            $amount = max(0.0, (float) ($bill['amount'] ?? 0));
            $balance = max(0.0, (float) ($bill['remaining_amount'] ?? 0));
            $paidAmount = max(0.0, $amount - $balance);
            $registrationFee = max(0.0, (float) ($bill['registration_fee'] ?? 0));
            $consultationFee = max(0.0, (float) ($bill['consultation_fee'] ?? 0));
            $isFullyPaid = $amount > 0.009 && $balance <= 0.009;

            $audit['billCount']++;
            $audit['billingIds'][] = (int) $bill['billing_id'];
            $audit['billAmount'] += $amount;
            $audit['billBalance'] += $balance;
            $audit['registrationFee'] += $registrationFee;
            $audit['consultationFee'] += $consultationFee;
            if ($isFullyPaid) {
                $audit['registrationFeePaid'] += $registrationFee;
                $audit['consultationFeePaid'] += $consultationFee;
            } elseif ($paidAmount > 0.009) {
                $audit['registrationFeeUnallocated'] += $registrationFee;
                $audit['consultationFeeUnallocated'] += $consultationFee;
            }
            if ($amount > 0.009 && $paidAmount <= 0.009) {
                $audit['unpaidBillCount']++;
            }
            $insuranceCount = (int) ($bill['insurance_count'] ?? 0);
            $audit['paymentRecordCount'] += (int) ($bill['payment_count'] ?? 0) + $insuranceCount;
            $audit['paymentMethods'] = array_values(array_unique(array_merge(
                $audit['paymentMethods'],
                array_map(
                    static fn (string $method): string => ucwords(str_replace('_', ' ', trim($method))),
                    explode(',', (string) ($bill['payment_methods'] ?? '')),
                ),
                $insuranceCount > 0 ? ['Insurance'] : [],
            )));
            $audit['paymentTransactions'] = array_values(array_unique(array_merge(
                $audit['paymentTransactions'],
                array_map('trim', explode(',', (string) ($bill['payment_transactions'] ?? ''))),
            )));
            $audit['receiptCount'] += (int) ($bill['receipt_count'] ?? 0);
            $audit['receiptNumbers'] = array_values(array_unique(array_merge(
                $audit['receiptNumbers'],
                array_map('trim', explode(',', (string) ($bill['receipt_numbers'] ?? ''))),
            )));
            $audits[$patientId] = $audit;
        }

        foreach ($audits as &$audit) {
            foreach (['paymentMethods', 'paymentTransactions', 'receiptNumbers'] as $field) {
                $audit[$field] = array_values(array_filter($audit[$field]));
            }
        }
        unset($audit);

        return $audits;
    }

    private function dentistBillingAuditsByAssignment(PDO $pdo, array $assignmentRows): array
    {
        // Legacy dentist bills had no assignment ID, so infer only unique patient/dentist assignments.
        $assignmentIds = array_values(array_unique(array_filter(array_map(
            static fn (array $row): int => (int) ($row['id'] ?? 0),
            $assignmentRows,
        ))));
        if ($assignmentIds === []) {
            return [];
        }

        $idPlaceholders = [];
        $params = [];
        foreach ($assignmentIds as $index => $assignmentId) {
            $placeholder = ':assignment_id_' . $index;
            $idPlaceholders[] = $placeholder;
            $params['assignment_id_' . $index] = $assignmentId;
        }

        $billStatement = $pdo->prepare(
            "SELECT
                pa.id AS assignment_id,
                br.id AS billing_id,
                br.amount AS bill_amount,
                br.remaining_amount AS bill_balance,
                br.procedures_data,
                CASE WHEN br.assignment_id = pa.id THEN 'linked' ELSE 'legacy' END AS link_type
             FROM patient_assignments pa
             INNER JOIN billing_records br
               ON br.bill_type = 'procedure_charge'
              AND br.patient_id = pa.patient_id
              AND br.dentist_id = pa.dentist_id
              AND (
                  br.assignment_id = pa.id
                  OR (
                      br.assignment_id IS NULL
                      AND br.created_at >= pa.assignment_time
                      AND (
                          SELECT COUNT(*)
                          FROM patient_assignments unique_assignment
                          WHERE unique_assignment.patient_id = pa.patient_id
                            AND unique_assignment.dentist_id = pa.dentist_id
                      ) = 1
                  )
              )
             WHERE pa.id IN (" . implode(', ', $idPlaceholders) . ')'
        );
        $billStatement->execute($params);
        $billingIdsByAssignment = [];
        $assignmentByBillingId = [];
        foreach ($billStatement->fetchAll(PDO::FETCH_ASSOC) as $bill) {
            $assignmentId = (int) $bill['assignment_id'];
            $billingId = (int) $bill['billing_id'];
            $audit = $billingIdsByAssignment[$assignmentId] ?? [
                'billCount' => 0,
                'billAmount' => 0.0,
                'billBalance' => 0.0,
                'procedures' => [],
                'billingIds' => [],
                'linkType' => 'linked',
                'paymentRecordCount' => 0,
                'paymentMethods' => [],
                'paymentTransactions' => [],
                'receiptCount' => 0,
                'receiptNumbers' => [],
            ];
            $audit['billCount']++;
            $audit['billAmount'] += (float) ($bill['bill_amount'] ?? 0);
            $audit['billBalance'] += (float) ($bill['bill_balance'] ?? 0);
            $audit['billingIds'][] = $billingId;
            $procedures = json_decode((string) ($bill['procedures_data'] ?? '[]'), true);
            if (is_array($procedures)) {
                foreach ($procedures as $procedure) {
                    $procedureName = trim((string) ($procedure['name'] ?? ''));
                    if ($procedureName !== '') {
                        $audit['procedures'][] = $procedureName
                            . ' (GHS ' . number_format((float) ($procedure['amount'] ?? 0), 2) . ')';
                    }
                }
            }
            if ($bill['link_type'] === 'legacy') {
                $audit['linkType'] = $audit['linkType'] === 'linked'
                    ? ($audit['billCount'] === 1 ? 'legacy' : 'mixed')
                    : $audit['linkType'];
            } elseif ($audit['linkType'] === 'legacy') {
                $audit['linkType'] = 'mixed';
            }
            $billingIdsByAssignment[$assignmentId] = $audit;
            $assignmentByBillingId[$billingId] = $assignmentId;
        }

        $unlinkedStatement = $pdo->prepare(
            "SELECT pa.id AS assignment_id, COUNT(DISTINCT br.id) AS bill_count
             FROM patient_assignments pa
             INNER JOIN billing_records br
               ON br.patient_id = pa.patient_id
              AND br.dentist_id = pa.dentist_id
              AND br.bill_type = 'procedure_charge'
              AND br.assignment_id IS NULL
              AND br.created_at >= pa.assignment_time
             WHERE pa.id IN (" . implode(', ', $idPlaceholders) . ")
               AND (
                   SELECT COUNT(*)
                   FROM patient_assignments repeated_assignment
                   WHERE repeated_assignment.patient_id = pa.patient_id
                     AND repeated_assignment.dentist_id = pa.dentist_id
               ) > 1
             GROUP BY pa.id"
        );
        $unlinkedStatement->execute($params);
        foreach ($unlinkedStatement->fetchAll(PDO::FETCH_ASSOC) as $unlinked) {
            $assignmentId = (int) $unlinked['assignment_id'];
            if (!isset($billingIdsByAssignment[$assignmentId])) {
                $billingIdsByAssignment[$assignmentId] = [
                    'billCount' => 0,
                    'billingIds' => [],
                    'unlinkedBillCount' => (int) $unlinked['bill_count'],
                ];
            }
        }

        if ($assignmentByBillingId === []) {
            return $billingIdsByAssignment;
        }

        $billPlaceholders = [];
        $billParams = [];
        foreach (array_keys($assignmentByBillingId) as $index => $billingId) {
            $placeholder = ':billing_id_' . $index;
            $billPlaceholders[] = $placeholder;
            $billParams['billing_id_' . $index] = $billingId;
        }
        $detailsStatement = $pdo->prepare(
            "SELECT
                br.id AS billing_id,
                (SELECT COUNT(*) FROM payments audit_payment WHERE audit_payment.billing_id = br.id) AS payment_count,
                (SELECT COUNT(*) FROM health_insurance audit_insurance WHERE audit_insurance.billing_id = br.id) AS insurance_count,
                (SELECT GROUP_CONCAT(DISTINCT audit_payment.payment_method ORDER BY audit_payment.payment_method SEPARATOR ', ')
                 FROM payments audit_payment WHERE audit_payment.billing_id = br.id) AS payment_methods,
                (SELECT GROUP_CONCAT(DISTINCT audit_payment.transaction_id ORDER BY audit_payment.transaction_id SEPARATOR ', ')
                 FROM payments audit_payment
                 WHERE audit_payment.billing_id = br.id
                   AND NULLIF(TRIM(audit_payment.transaction_id), '') IS NOT NULL) AS payment_transactions,
                (SELECT COUNT(*)
                 FROM receipts audit_receipt
                 WHERE audit_receipt.billing_id = br.id
                   AND NULLIF(TRIM(audit_receipt.receipt_number), '') IS NOT NULL) AS receipt_count,
                (SELECT GROUP_CONCAT(DISTINCT audit_receipt.receipt_number ORDER BY audit_receipt.receipt_number SEPARATOR ', ')
                 FROM receipts audit_receipt
                 WHERE audit_receipt.billing_id = br.id
                   AND NULLIF(TRIM(audit_receipt.receipt_number), '') IS NOT NULL) AS receipt_numbers
             FROM billing_records br
             WHERE br.id IN (" . implode(', ', $billPlaceholders) . ')'
        );
        $detailsStatement->execute($billParams);
        foreach ($detailsStatement->fetchAll(PDO::FETCH_ASSOC) as $details) {
            $assignmentId = $assignmentByBillingId[(int) $details['billing_id']];
            $audit = $billingIdsByAssignment[$assignmentId];
            $audit['paymentRecordCount'] += (int) ($details['payment_count'] ?? 0)
                + (int) ($details['insurance_count'] ?? 0);
            $audit['paymentMethods'] = array_values(array_unique(array_merge(
                $audit['paymentMethods'],
                array_map('trim', explode(',', (string) ($details['payment_methods'] ?? ''))),
                (int) ($details['insurance_count'] ?? 0) > 0 ? ['Insurance'] : [],
            )));
            $audit['paymentTransactions'] = array_values(array_unique(array_merge(
                $audit['paymentTransactions'],
                array_map('trim', explode(',', (string) ($details['payment_transactions'] ?? ''))),
            )));
            $audit['receiptCount'] += (int) ($details['receipt_count'] ?? 0);
            $audit['receiptNumbers'] = array_values(array_unique(array_merge(
                $audit['receiptNumbers'],
                array_map('trim', explode(',', (string) ($details['receipt_numbers'] ?? ''))),
            )));
            $billingIdsByAssignment[$assignmentId] = $audit;
        }

        foreach ($billingIdsByAssignment as &$audit) {
            foreach (['paymentMethods', 'paymentTransactions', 'receiptNumbers'] as $field) {
                $audit[$field] = array_values(array_filter($audit[$field] ?? []));
            }
            $audit['billingIds'] = array_values(array_unique($audit['billingIds'] ?? []));
        }
        unset($audit);

        return $billingIdsByAssignment;
    }

    private function ensureAssignmentBillingSchema(PDO $pdo): void
    {
        $this->ensureNullableIntColumn($pdo, 'patient_assignments', 'billing_id');
        $this->ensureNullableIntColumn($pdo, 'billing_records', 'assignment_id');
    }

    private function ensureRegisteredPatientStatus(PDO $pdo): void
    {
        $statement = $pdo->query("SHOW FULL COLUMNS FROM patients LIKE 'status'");
        $column = $statement->fetch(PDO::FETCH_ASSOC);
        if (!$column) {
            throw new \RuntimeException('The patients.status column is missing.');
        }

        $type = (string) ($column['Type'] ?? '');
        if (!preg_match('/^enum\((.*)\)$/i', $type, $matches)
            || stripos($matches[1], "'registered'") !== false
        ) {
            return;
        }

        $enumDefinition = 'ENUM(' . $matches[1] . ', ' . $pdo->quote('registered') . ')';
        $nullability = ($column['Null'] ?? 'YES') === 'YES' ? ' NULL' : ' NOT NULL';
        $default = $column['Default'] ?? null;
        $defaultDefinition = $default !== null
            ? ' DEFAULT ' . $pdo->quote((string) $default)
            : (($column['Null'] ?? 'YES') === 'YES' ? ' DEFAULT NULL' : '');
        $collation = (string) ($column['Collation'] ?? '');
        $collationDefinition = preg_match('/^[a-zA-Z0-9_]+$/', $collation)
            ? ' COLLATE ' . $collation
            : '';
        $comment = (string) ($column['Comment'] ?? '');
        $commentDefinition = $comment !== '' ? ' COMMENT ' . $pdo->quote($comment) : '';

        $pdo->exec(
            'ALTER TABLE patients MODIFY COLUMN status '
            . $enumDefinition
            . $collationDefinition
            . $nullability
            . $defaultDefinition
            . $commentDefinition
        );
    }

    private function ensureNullableIntColumn(PDO $pdo, string $table, string $columnName): void
    {
        $column = $pdo->query("SHOW COLUMNS FROM {$table} LIKE " . $pdo->quote($columnName));
        if ($column !== false && $column->fetch(PDO::FETCH_ASSOC)) {
            return;
        }

        try {
            $pdo->exec("ALTER TABLE {$table} ADD COLUMN {$columnName} INT NULL DEFAULT NULL");
        } catch (\PDOException $exception) {
            $column = $pdo->query("SHOW COLUMNS FROM {$table} LIKE " . $pdo->quote($columnName));
            if ($column === false || !$column->fetch(PDO::FETCH_ASSOC)) {
                throw $exception;
            }
        }
    }

    private function candidatePatients(PDO $pdo, string $role, int $staffId, string $branch): array
    {
        $sql = "
            SELECT
                p.id,
                p.folder_id,
                p.old_folder_id,
                p.phone,
                p.first_name,
                p.last_name,
                p.other_names,
                COALESCE(p.assignment_visit_reason, p.visit_reason, 'General care') AS visit_reason,
                p.status,
                p.receptionist_id,
                pa.id AS active_assignment_id,
                pa.assignment_visit_reason AS active_assignment_visit_reason,
                ds.first_name AS dentist_first_name,
                ds.last_name AS dentist_last_name,
                ds.other_names AS dentist_other_names,
                consultation_visits.last_paid_consultation_at,
                sb.branch
            FROM patients p
            LEFT JOIN patient_assignments pa ON pa.patient_id = p.id AND pa.status = 'waiting'
            LEFT JOIN staff ds ON ds.id = pa.dentist_id
            LEFT JOIN staff_branches sb ON sb.staff_id = p.receptionist_id
            LEFT JOIN (
                SELECT br.patient_id, MAX(r.created_at) AS last_paid_consultation_at
                FROM billing_records br
                INNER JOIN receipts r ON r.billing_id = br.id
                WHERE COALESCE(br.bill_type, 'procedure_charge') = 'frontdesk_fees'
                  AND COALESCE(br.consultation_fee, 0) > 0
                GROUP BY br.patient_id
            ) consultation_visits ON consultation_visits.patient_id = p.id
            WHERE 1=1";

        $params = [];

        if ($role === 'receptionist' && $branch !== '') {
            $sql .= ' AND (sb.branch = :branch OR sb.branch IS NULL)';
            $params['branch'] = $branch;
        }

        $sql .= " ORDER BY pa.id IS NOT NULL DESC, p.status = 'waiting' DESC, p.created_at DESC";

        $statement = $pdo->prepare($sql);
        $statement->execute($params);

        return array_map(static function (array $row): array {
            $name = trim(implode(' ', array_filter([
                $row['first_name'] ?? '',
                $row['other_names'] ?? '',
                $row['last_name'] ?? '',
            ])));

            return [
                'id' => (int) $row['id'],
                'folderId' => (string) ($row['folder_id'] ?? ''),
                'oldFolderId' => (string) ($row['old_folder_id'] ?? ''),
                'patientName' => $name,
                'phone' => (string) ($row['phone'] ?? ''),
                'visitReason' => (string) (($row['active_assignment_visit_reason'] ?? '') ?: ($row['visit_reason'] ?? 'General care')),
                'lastVisitAt' => (string) ($row['last_paid_consultation_at'] ?? ''),
                'lastVisitLabel' => !empty($row['last_paid_consultation_at'])
                    ? date('d M Y', strtotime((string) $row['last_paid_consultation_at']))
                    : 'No consultation payment yet',
                'assignmentId' => isset($row['active_assignment_id']) ? (int) $row['active_assignment_id'] : null,
                'dentistName' => !empty($row['dentist_first_name']) ? Auth::staffDisplayName([
                    'first_name' => $row['dentist_first_name'] ?? '',
                    'last_name' => $row['dentist_last_name'] ?? '',
                    'other_names' => $row['dentist_other_names'] ?? '',
                    'staff_role' => 'dentist',
                ]) : 'Unassigned',
                'status' => ucfirst((string) ($row['status'] ?? 'registered')),
            ];
        }, $statement->fetchAll(PDO::FETCH_ASSOC));
    }

    private function dentists(PDO $pdo, string $role, int $staffId, string $branch): array
    {
        $sql = "
            SELECT DISTINCT
                s.id,
                s.first_name,
                s.last_name,
                s.other_names,
                sb.branch
            FROM staff s
            LEFT JOIN staff_branches sb ON sb.staff_id = s.id
            WHERE s.role = 'Dentist'";

        $params = [];

        if ($role === 'receptionist' && $branch !== '') {
            $sql .= ' AND sb.branch = :branch';
            $params['branch'] = $branch;
        } elseif ($role === 'dentist' && $staffId > 0) {
            $sql .= ' AND s.id = :dentist_id';
            $params['dentist_id'] = $staffId;
        }

        $sql .= ' ORDER BY s.first_name ASC, s.last_name ASC';
        $statement = $pdo->prepare($sql);
        $statement->execute($params);

        return array_map(static fn (array $row): array => [
            'id' => (int) $row['id'],
            'name' => Auth::staffDisplayName([
                'first_name' => $row['first_name'] ?? '',
                'last_name' => $row['last_name'] ?? '',
                'other_names' => $row['other_names'] ?? '',
                'staff_role' => 'dentist',
            ]),
            'branch' => (string) ($row['branch'] ?? ''),
        ], $statement->fetchAll(PDO::FETCH_ASSOC));
    }

    private function dentistBelongsToBranch(PDO $pdo, int $dentistId, string $branch): bool
    {
        $statement = $pdo->prepare(
            'SELECT COUNT(*)
             FROM staff_branches
             WHERE staff_id = :staff_id
               AND branch = :branch'
        );
        $statement->execute([
            'staff_id' => $dentistId,
            'branch' => $branch,
        ]);

        return (int) $statement->fetchColumn() > 0;
    }
}
