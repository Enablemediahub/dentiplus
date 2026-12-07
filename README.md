# Dentiplus

Dentiplus is a multi-user dental management portal built as a design sibling of Opticplus. This repository contains:

- `frontend/`: the React + Vite portal shell, role-aware dashboards, login screen, session-restore state, and reusable design system.
- `backend/`: a lightweight Laravel-style PHP API structure that connects to the provided `u363431941_edental` MySQL schema.

## Structure

```text
dentiplus/
  frontend/
  backend/
```

## Quick Start

1. Start the local MySQL database and phpMyAdmin with Docker: `docker compose up -d --wait database phpmyadmin`.
2. Set the local backend database settings in `backend/.env` (see `backend/.env.example`).
3. Import your eDental schema/data into the `u363431941_edental` database. For example:
   - `docker compose exec -T database mysql -u root u363431941_edental < /path/to/your-edental-dump.sql`
4. Install frontend dependencies:
   - `cd frontend`
   - `npm install`
5. Start the frontend from the project root:
   - `npm run frontend`
6. Start the backend API from the project root:
   - `npm run backend`

### macOS start/stop scripts

After installing the frontend dependencies, run these from the project root:

- Start the database and phpMyAdmin: `docker compose up -d --wait database phpmyadmin`
- Start both servers in the background: `bash ./start-dentiplus.sh`
- Stop both servers: `bash ./stop-dentiplus.sh`
- Stop the database without deleting its data: `docker compose stop database`

The Docker database is isolated from other local MySQL containers, listens only on `127.0.0.1:3308`, and keeps its files in the `dentiplus-mysql-data` volume. It has no password and both MySQL and phpMyAdmin are bound to localhost only. Open `http://127.0.0.1:8083` and log in as `root` with the password field left blank. Do not expose these services beyond your machine without setting a password. The included SQL dump is not bundled with this repository, so import your own copy before using the API.

The start/stop scripts write logs to `run-logs/`. They require Node.js, PHP, and the frontend dependencies to be installed.

Default local URLs:

- Frontend: `http://localhost:5176`
- Backend API: `http://127.0.0.1:8000/api/v1`
- phpMyAdmin: `http://127.0.0.1:8083`

If you prefer, you can still run the frontend directly inside `frontend/` with `npm run dev`.

## API Notes

The API is organized with small Laravel-style layers:

- `app/Http/Controllers`
- `app/Support`
- `routes/api.php`
- `public/index.php`

Core endpoints included in this scaffold:

- `POST /api/v1/auth/login`
- `GET /api/v1/auth/session`
- `POST /api/v1/auth/logout`
- `GET /api/v1/dashboard`
- `GET /api/v1/appointments`
- `GET /api/v1/patients`
- `POST /api/v1/patients`
- `POST /api/v1/patient-assignments`
- `GET /api/v1/billing`
- `GET /api/v1/messages`
- `GET /api/v1/staff`
- `GET /api/v1/settings`

Walk-in patient registration and assignment both record frontdesk billing in the same transaction as the patient or assignment. New patients are billed GHS 100 for registration and GHS 100 for consultation. Existing patients are not charged a registration fee; a GHS 100 consultation fee applies when there is no consultation payment within the last six months. Walk-in registration requires first name, last name, phone, gender, birth date, and address; visit reason and history/referral details are optional. The API requires a payment amount and method before saving when a fee is due, and requires a transaction ID for Mobile Money or Card. Insurance payments require a provider, membership number, expiry date, and covered amount. Partial payments are recorded with the remaining balance on the bill. Successful walk-in registrations and assignments automatically open a print window with two receipt copies; the browser may still require confirming the print dialog.

## Schema Direction

Dentiplus is built around the imported eDental schema instead of a speculative replacement. The UI and API map directly to existing tables such as:

- `users`, `staff`, `staff_branches`, `sessions`
- `appointments`, `patients`, `patient_assignments`
- `clinical_details`, `medical_records`, `prescriptions`, `procedures`
- `billing_records`, `payments`, `payments_new`, `receipts`, `refunds`
- `expenses`, `health_insurance`
- `conversations`, `conversation_participants`, `messages`, `message_reads`, `message_templates`
- `settings`

## Frontend Themes

The shell intentionally mirrors the Opticplus family feel without copying optical workflows:

- full-height independent shell scrolling
- fixed desktop sidebar
- left drawer navigation on mobile
- dashboard hero surfaces
- branded session restore
- dense but polished operational layouts

## Current Scope

This first pass focuses on:

- brand-ready shell and design system
- multi-role dashboard experience
- schema-aware authentication/session bootstrap
- core data workspaces for appointments, patients, billing, messages, staff, and settings

It is ready to extend into deeper dental workflows without throwing away the current schema or shell.
