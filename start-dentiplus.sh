#!/bin/bash
set -euo pipefail

ROOT="$(cd -- "$(dirname -- "$0")" && pwd)"
FRONTEND_ROOT="$ROOT/frontend"
RUN_LOGS="$ROOT/run-logs"
FRONTEND_PID_FILE="$RUN_LOGS/frontend.pid"
BACKEND_PID_FILE="$RUN_LOGS/backend.pid"
VITE_CLI="$FRONTEND_ROOT/node_modules/vite/bin/vite.js"
ROUTER="$ROOT/backend/public/router.php"
COMPOSE_FILE="$ROOT/compose.yaml"
COMPOSE_PROJECT="dentiplus"
BACKEND_PORT="${DENTIPLUS_API_PORT:-8000}"
NODE="$(command -v node || true)"
PHP="$(command -v php || true)"

if [[ -z "$NODE" ]]; then
    for candidate in /opt/homebrew/bin/node /usr/local/bin/node "$HOME/.volta/bin/node" "$HOME/.asdf/shims/node"; do
        if [[ -x "$candidate" ]]; then
            NODE="$candidate"
            break
        fi
    done
fi

if [[ -z "$NODE" ]]; then
    NVM_DIR="${NVM_DIR:-$HOME/.nvm}"
    if [[ -s "$NVM_DIR/nvm.sh" ]]; then
        . "$NVM_DIR/nvm.sh"
        if nvm use --silent default >/dev/null 2>&1; then
            NODE="$(command -v node || true)"
        fi
    fi
fi

if [[ -z "$NODE" ]]; then
    echo "Node.js was not found. Install it with 'brew install node', then open a new Terminal and retry." >&2
    exit 1
fi

if [[ -z "$PHP" ]]; then
    for candidate in /opt/homebrew/bin/php /usr/local/bin/php "$HOME/.config/herd/bin/php" "$HOME/Library/Application Support/Herd/bin/php"; do
        if [[ -x "$candidate" ]]; then
            PHP="$candidate"
            break
        fi
    done
fi

DOCKER_BACKEND=false
if [[ -z "$PHP" ]]; then
    if ! command -v docker >/dev/null 2>&1 || ! docker compose version >/dev/null 2>&1; then
        echo "PHP was not found and Docker Compose is unavailable. Install PHP or enable Docker Desktop with Docker Compose." >&2
        exit 1
    fi
    DOCKER_BACKEND=true
fi

if [[ ! -f "$VITE_CLI" ]]; then
    echo "Vite was not found at $VITE_CLI. Run 'npm install' inside frontend first." >&2
    exit 1
fi

mkdir -p "$RUN_LOGS"

process_matches() {
    local pid="$1"
    local expected="$2"
    local command

    [[ "$pid" =~ ^[0-9]+$ ]] || return 1
    kill -0 "$pid" 2>/dev/null || return 1
    command="$(ps -p "$pid" -o command= 2>/dev/null)" || return 1
    [[ "$command" == *"$expected"* ]]
}

docker_backend_running() {
    [[ -n "$(docker compose -p "$COMPOSE_PROJECT" -f "$COMPOSE_FILE" ps --status running -q backend 2>/dev/null)" ]]
}

docker_backend_port() {
    docker compose -p "$COMPOSE_PROJECT" -f "$COMPOSE_FILE" port backend 8000 2>/dev/null |
        sed -nE 's/.*:([0-9]+)$/\1/p' | head -n 1
}

frontend_pid=""
backend_pid=""
if [[ -f "$FRONTEND_PID_FILE" ]]; then
    frontend_pid="$(<"$FRONTEND_PID_FILE")"
fi
if [[ -f "$BACKEND_PID_FILE" ]]; then
    backend_pid="$(<"$BACKEND_PID_FILE")"
fi

frontend_running=false
backend_running=false
backend_docker=false
process_matches "$frontend_pid" "$VITE_CLI" && frontend_running=true
process_matches "$backend_pid" "$ROUTER" && backend_running=true
if command -v docker >/dev/null 2>&1 && docker compose version >/dev/null 2>&1 && docker_backend_running; then
    backend_running=true
    backend_docker=true
    running_backend_port="$(docker_backend_port)"
    [[ "$running_backend_port" =~ ^[0-9]+$ ]] && BACKEND_PORT="$running_backend_port"
fi

if [[ "$frontend_running" == true || "$backend_running" == true ]]; then
    echo "Dentiplus servers are already running or partially running."
    [[ "$frontend_running" == true ]] && echo "Frontend: http://localhost:5176 (PID $frontend_pid)"
    if [[ "$backend_running" == true ]]; then
        if [[ "$backend_docker" == true ]]; then
            echo "Backend:  http://127.0.0.1:$BACKEND_PORT/api/v1 (Docker)"
        else
            echo "Backend:  http://127.0.0.1:$BACKEND_PORT/api/v1 (PID $backend_pid)"
        fi
    fi
    echo "Run 'bash ./stop-dentiplus.sh' before starting again."
    exit 1
fi

port_is_in_use() {
    lsof -nP -iTCP:"$1" -sTCP:LISTEN >/dev/null 2>&1
}

if command -v lsof >/dev/null 2>&1 && port_is_in_use "$BACKEND_PORT"; then
    if [[ -n "${DENTIPLUS_API_PORT:-}" ]]; then
        echo "Backend port $BACKEND_PORT is already in use. Set DENTIPLUS_API_PORT to an available port." >&2
        exit 1
    fi

    for candidate in {8000..8010}; do
        if ! port_is_in_use "$candidate"; then
            BACKEND_PORT="$candidate"
            break
        fi
    done
    if port_is_in_use "$BACKEND_PORT"; then
        echo "No available backend port found between 8000 and 8010. Set DENTIPLUS_API_PORT to an available port." >&2
        exit 1
    fi
fi

rm -f "$FRONTEND_PID_FILE"
if [[ "$DOCKER_BACKEND" != true ]]; then
    rm -f "$BACKEND_PID_FILE"
fi

VITE_API_BASE_URL="http://127.0.0.1:$BACKEND_PORT/api/v1" \
    nohup "$NODE" "$VITE_CLI" "$FRONTEND_ROOT" --host 0.0.0.0 --port 5176 --strictPort \
    >"$RUN_LOGS/frontend.out.log" 2>"$RUN_LOGS/frontend.err.log" \
    </dev/null &
frontend_pid=$!
printf '%s\n' "$frontend_pid" >"$FRONTEND_PID_FILE"

if [[ "$DOCKER_BACKEND" == true ]]; then
    if ! DENTIPLUS_API_PORT="$BACKEND_PORT" \
        DENTIPLUS_DB_PORT="${DENTIPLUS_DB_PORT:-3308}" \
        docker compose -p "$COMPOSE_PROJECT" -f "$COMPOSE_FILE" up -d --build backend \
        >"$RUN_LOGS/backend.docker.log" 2>&1; then
        process_matches "$frontend_pid" "$VITE_CLI" && kill "$frontend_pid" 2>/dev/null || true
        rm -f "$FRONTEND_PID_FILE"
        echo "The Docker backend failed to start. Check $RUN_LOGS/backend.docker.log." >&2
        exit 1
    fi
else
    nohup "$PHP" -d auto_prepend_file= -S "127.0.0.1:$BACKEND_PORT" -t "$ROOT/backend/public" "$ROUTER" \
        >"$RUN_LOGS/backend.out.log" 2>"$RUN_LOGS/backend.err.log" \
        </dev/null &
    backend_pid=$!
    printf '%s\n' "$backend_pid" >"$BACKEND_PID_FILE"
fi

sleep 1
backend_started=false
if [[ "$DOCKER_BACKEND" == true ]]; then
    docker_backend_running && backend_started=true
else
    process_matches "$backend_pid" "$ROUTER" && backend_started=true
fi

if ! process_matches "$frontend_pid" "$VITE_CLI" || [[ "$backend_started" != true ]]; then
    process_matches "$frontend_pid" "$VITE_CLI" && kill "$frontend_pid" 2>/dev/null || true
    if [[ "$DOCKER_BACKEND" == true ]]; then
        docker compose -p "$COMPOSE_PROJECT" -f "$COMPOSE_FILE" stop backend >/dev/null 2>&1 || true
    else
        process_matches "$backend_pid" "$ROUTER" && kill "$backend_pid" 2>/dev/null || true
    fi
    rm -f "$FRONTEND_PID_FILE"
    if [[ "$DOCKER_BACKEND" != true ]]; then
        rm -f "$BACKEND_PID_FILE"
    fi
    echo "One or more Dentiplus servers failed to start. Check logs in $RUN_LOGS." >&2
    exit 1
fi

echo "Dentiplus servers started."
echo "Frontend: http://localhost:5176"
echo "Backend:  http://127.0.0.1:$BACKEND_PORT/api/v1"
echo "Logs: $RUN_LOGS"
if [[ "$DOCKER_BACKEND" == true ]]; then
    echo "Docker backend logs: docker compose -p $COMPOSE_PROJECT -f compose.yaml logs -f backend"
fi
