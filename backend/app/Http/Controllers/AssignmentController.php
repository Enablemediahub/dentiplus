<?php

declare(strict_types=1);

namespace App\Http\Controllers;

use App\Support\Auth;
use App\Support\Database;
use App\Support\Env;
use App\Support\Request;
use App\Support\Response;
use App\Support\WalkinBilling;
use InvalidArgumentException;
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
        (new BillingController())->ensureWalkinBillingSchema($pdo);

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
                'SELECT id, first_name, other_names, last_name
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

            $fees = WalkinBilling::feesForPatient($pdo, $patientId);
            try {
                $payment = WalkinBilling::validatePayment($payload, $fees);
            } catch (InvalidArgumentException $exception) {
                $pdo->rollBack();
                Response::json(['message' => $exception->getMessage()], 422);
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

            $patientName = trim(implode(' ', array_filter([
                $patient['first_name'] ?? '',
                $patient['other_names'] ?? '',
                $patient['last_name'] ?? '',
            ])));
            $billing = WalkinBilling::createPaidBill(
                $pdo,
                $patientId,
                $patientName,
                $fees,
                $payment,
                $staffId,
                $branch,
            );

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
                'message' => 'Unable to assign the patient and record payment. No changes were saved.',
                'details' => Env::get('APP_DEBUG', 'false') === 'true' ? $exception->getMessage() : null,
            ], 500);
        }

        $message = $existingAssignmentId > 0
            ? 'Patient assignment updated successfully.'
            : 'Patient assigned successfully.';
        $message .= $billing['receiptNumber'] !== null
            ? ' Consultation payment recorded. Receipt ' . $billing['receiptNumber'] . '.'
            : ' No consultation fee was due for this visit.';

        Response::json([
            'message' => $message,
            'bill' => $billing,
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

        return array_map(static function (array $row): array {
            $name = trim(implode(' ', array_filter([
                $row['first_name'] ?? '',
                $row['other_names'] ?? '',
                $row['last_name'] ?? '',
            ])));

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
            ];
        }, $statement->fetchAll(PDO::FETCH_ASSOC));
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
