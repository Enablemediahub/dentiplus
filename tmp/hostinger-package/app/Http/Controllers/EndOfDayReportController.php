<?php

declare(strict_types=1);

namespace App\Http\Controllers;

use App\Support\Auth;
use App\Support\Database;
use App\Support\Response;
use DateTimeImmutable;
use PDO;

final class EndOfDayReportController extends Controller
{
    public function index(): void
    {
        $user = $this->authUser();
        $role = $this->normalizedRole($user);
        if (!in_array($role, ['receptionist', 'admin'], true)) {
            Response::json(['message' => 'End-of-day reports are available to receptionists and admins.'], 403);
        }

        $date = trim((string) ($_GET['date'] ?? date('Y-m-d')));
        $parsedDate = DateTimeImmutable::createFromFormat('!Y-m-d', $date);
        if (!$parsedDate || $parsedDate->format('Y-m-d') !== $date) {
            Response::json(['message' => 'Choose a valid report date in YYYY-MM-DD format.'], 422);
        }

        $pdo = Database::connection();
        if ($role === 'receptionist') {
            $staffId = (int) ($user['staff_id'] ?? 0);
            $reportStaff = $user;
            $branch = (string) ($user['branch'] ?? '');
            if ($staffId <= 0) {
                Response::json(['message' => 'Your receptionist profile could not be identified.'], 403);
            }
        } else {
            $staffId = (int) ($_GET['receptionist_id'] ?? 0);
            if ($staffId <= 0) {
                Response::json(['message' => 'Select a receptionist to view their report.'], 422);
            }
            $staffStatement = $pdo->prepare(
                "SELECT s.id AS staff_id, s.first_name, s.other_names, s.last_name, s.role AS staff_role,
                        u.username,
                        (SELECT MAX(sb.branch) FROM staff_branches sb WHERE sb.staff_id = s.id) AS branch
                 FROM staff s
                 LEFT JOIN users u ON u.id = s.user_id
                 WHERE s.id = :staff_id
                 LIMIT 1"
            );
            $staffStatement->execute(['staff_id' => $staffId]);
            $reportStaff = $staffStatement->fetch(PDO::FETCH_ASSOC);
            if (!$reportStaff || strtolower(trim((string) ($reportStaff['staff_role'] ?? ''))) !== 'receptionist') {
                Response::json(['message' => 'Choose a valid receptionist account.'], 422);
            }
            $branch = (string) ($reportStaff['branch'] ?? '');
        }
        $parameters = ['staff_id' => $staffId, 'report_date' => $date];

        $paymentStatement = $pdo->prepare(
            "SELECT p.id, p.payment_date, p.amount, p.payment_method, p.transaction_id,
                    p.billing_id, p.patient_id,
                    COALESCE(NULLIF(p.patient_name, ''), NULLIF(TRIM(CONCAT_WS(' ', pt.first_name, pt.other_names, pt.last_name)), ''), 'Unknown patient') AS patient_name,
                    pt.folder_id,
                    COALESCE(br.bill_type, 'Payment') AS bill_type,
                    (SELECT r.receipt_number FROM receipts r WHERE r.payment_id = p.id ORDER BY r.id DESC LIMIT 1) AS receipt_number
             FROM payments p
             LEFT JOIN patients pt ON pt.id = p.patient_id
             LEFT JOIN billing_records br ON br.id = p.billing_id
             WHERE p.receptionist_id = :staff_id AND DATE(p.payment_date) = :report_date
             ORDER BY p.payment_date ASC, p.id ASC"
        );
        $paymentStatement->execute($parameters);
        $payments = array_map(static fn (array $row): array => [
            'paymentId' => (int) $row['id'],
            'time' => (string) ($row['payment_date'] ?? ''),
            'amount' => (float) ($row['amount'] ?? 0),
            'method' => (string) ($row['payment_method'] ?? 'unknown'),
            'transactionId' => (string) ($row['transaction_id'] ?? ''),
            'receiptNumber' => (string) ($row['receipt_number'] ?? ''),
            'billType' => (string) ($row['bill_type'] ?? 'Payment'),
            'patientName' => (string) ($row['patient_name'] ?? 'Unknown patient'),
            'folderId' => (string) ($row['folder_id'] ?? ''),
        ], $paymentStatement->fetchAll(PDO::FETCH_ASSOC));

        $totals = [];
        foreach ($payments as $payment) {
            $method = strtolower(trim($payment['method'])) ?: 'unknown';
            $totals[$method] ??= ['method' => $method, 'count' => 0, 'amount' => 0.0];
            $totals[$method]['count']++;
            $totals[$method]['amount'] += $payment['amount'];
        }

        $insuranceStatement = $pdo->prepare(
            "SELECT hi.created_at, hi.receipt_number, hi.patient_name, hi.company, hi.insurance_type, hi.insurance_covered_amount
             FROM health_insurance hi
             WHERE DATE(hi.created_at) = :report_date
               AND EXISTS (
                   SELECT 1 FROM receipts r
                   WHERE r.billing_id = hi.billing_id AND r.receptionist_id = :staff_id
               )
             ORDER BY hi.created_at ASC, hi.id ASC"
        );
        $insuranceStatement->execute($parameters);
        $insurance = array_map(static fn (array $row): array => [
            'time' => (string) ($row['created_at'] ?? ''),
            'receiptNumber' => (string) ($row['receipt_number'] ?? ''),
            'patientName' => (string) ($row['patient_name'] ?? ''),
            'company' => (string) ($row['company'] ?? ''),
            'insuranceType' => (string) ($row['insurance_type'] ?? ''),
            'amount' => (float) ($row['insurance_covered_amount'] ?? 0),
        ], $insuranceStatement->fetchAll(PDO::FETCH_ASSOC));

        $registrationStatement = $pdo->prepare(
            "SELECT id, folder_id, old_folder_id, first_name, other_names, last_name, phone, created_at, status
             FROM patients
             WHERE receptionist_id = :staff_id AND DATE(created_at) = :report_date
             ORDER BY created_at ASC, id ASC"
        );
        $registrationStatement->execute($parameters);
        $registrations = array_map(static function (array $row): array {
            return [
                'patientId' => (int) $row['id'],
                'folderId' => (string) ($row['folder_id'] ?? ''),
                'oldFolderId' => (string) ($row['old_folder_id'] ?? ''),
                'patientName' => trim(implode(' ', array_filter([
                    $row['first_name'] ?? '', $row['other_names'] ?? '', $row['last_name'] ?? '',
                ]))),
                'phone' => (string) ($row['phone'] ?? ''),
                'time' => (string) ($row['created_at'] ?? ''),
                'status' => (string) ($row['status'] ?? ''),
            ];
        }, $registrationStatement->fetchAll(PDO::FETCH_ASSOC));

        $storeStatement = $pdo->prepare(
            "SELECT ss.id, ss.created_at, ss.total_amount,
                    GROUP_CONCAT(CONCAT(COALESCE(si.quantity, 0), ' x ', COALESCE(st.name, 'Item'), ' @ GHS ', FORMAT(COALESCE(si.price, 0), 2)) ORDER BY si.id SEPARATOR '; ') AS items
             FROM store_sales ss
             LEFT JOIN store_sale_items si ON si.sale_id = ss.id
             LEFT JOIN store_items st ON st.id = si.item_id
             WHERE ss.receptionist_id = :staff_id AND DATE(ss.created_at) = :report_date
             GROUP BY ss.id, ss.created_at, ss.total_amount
             ORDER BY ss.created_at ASC, ss.id ASC"
        );
        $storeStatement->execute($parameters);
        $storeSales = array_map(static fn (array $row): array => [
            'saleId' => (int) $row['id'],
            'time' => (string) ($row['created_at'] ?? ''),
            'items' => (string) ($row['items'] ?? ''),
            'amount' => (float) ($row['total_amount'] ?? 0),
        ], $storeStatement->fetchAll(PDO::FETCH_ASSOC));

        $assignmentStatement = $pdo->prepare(
            "SELECT pa.id, pa.assignment_time, pa.assignment_visit_reason, pa.status,
                    p.folder_id, p.first_name, p.other_names, p.last_name,
                    d.first_name AS dentist_first_name, d.other_names AS dentist_other_names, d.last_name AS dentist_last_name
             FROM patient_assignments pa
             INNER JOIN patients p ON p.id = pa.patient_id
             LEFT JOIN staff d ON d.id = pa.dentist_id
             WHERE pa.receptionist_id = :staff_id AND DATE(pa.assignment_time) = :report_date
             ORDER BY pa.assignment_time ASC, pa.id ASC"
        );
        $assignmentStatement->execute($parameters);
        $assignments = array_map(static function (array $row): array {
            $dentistName = trim(implode(' ', array_filter([
                $row['dentist_first_name'] ?? '', $row['dentist_other_names'] ?? '', $row['dentist_last_name'] ?? '',
            ])));
            return [
                'assignmentId' => (int) $row['id'],
                'time' => (string) ($row['assignment_time'] ?? ''),
                'folderId' => (string) ($row['folder_id'] ?? ''),
                'patientName' => trim(implode(' ', array_filter([
                    $row['first_name'] ?? '', $row['other_names'] ?? '', $row['last_name'] ?? '',
                ]))),
                'dentistName' => $dentistName !== '' ? Auth::staffDisplayName([
                    'first_name' => $row['dentist_first_name'] ?? '',
                    'other_names' => $row['dentist_other_names'] ?? '',
                    'last_name' => $row['dentist_last_name'] ?? '',
                    'staff_role' => 'dentist',
                ]) : 'Unassigned',
                'visitReason' => (string) ($row['assignment_visit_reason'] ?? ''),
                'status' => (string) ($row['status'] ?? ''),
            ];
        }, $assignmentStatement->fetchAll(PDO::FETCH_ASSOC));

        Response::json([
            'date' => $date,
            'receptionistId' => $staffId,
            'receptionist' => Auth::staffDisplayName($reportStaff, 'receptionist'),
            'branch' => $branch,
            'payments' => $payments,
            'paymentTotals' => array_values($totals),
            'paymentTotal' => array_sum(array_column($payments, 'amount')),
            'insurance' => $insurance,
            'insuranceTotal' => array_sum(array_column($insurance, 'amount')),
            'registrations' => $registrations,
            'storeSales' => $storeSales,
            'storeSalesTotal' => array_sum(array_column($storeSales, 'amount')),
            'assignments' => $assignments,
        ]);
    }
}
