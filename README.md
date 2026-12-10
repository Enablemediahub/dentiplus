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

1. Start the existing Docker MySQL container with the `u363431941_edental` database imported and published on host port `3308`.
2. Set the database name and credentials in `backend/.env`; the Docker backend connects to MySQL through `host.docker.internal`.
3. Install frontend dependencies: `cd frontend && npm install`.
4. Start both local servers from the project root: `bash ./start-dentiplus.sh`.

### macOS start/stop scripts

After installing the frontend dependencies, run these from the project root:

- Start both servers in the background: `bash ./start-dentiplus.sh`
- Stop both servers: `bash ./stop-dentiplus.sh`

The scripts write logs to `run-logs/`. They require Node.js and the frontend dependencies. If PHP is not installed locally, the macOS script starts the backend in Docker; Docker Desktop with Compose must be running.

The Docker backend connects to MySQL through `host.docker.internal`. By default it uses host port `3308`, matching a Docker-published MySQL port of `3308:3306`. Set `DENTIPLUS_DB_PORT` when starting if MySQL is published on a different host port:

```sh
DENTIPLUS_DB_PORT=3306 bash ./start-dentiplus.sh
```

The script uses backend port `8000` when available and automatically selects the next free port through `8010` if it is occupied. To choose a port explicitly, set `DENTIPLUS_API_PORT`.

The backend reads the database name and credentials from `backend/.env`. Make sure the schema is imported before using the API. Docker backend logs are available with `docker compose -p dentiplus -f compose.yaml logs -f backend`. Stopping Dentiplus does not stop or delete the separate MySQL container.

Default local URLs:

- Frontend: `http://localhost:5176`
- Backend API: the port printed by the startup script (usually `http://127.0.0.1:8000/api/v1`)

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
