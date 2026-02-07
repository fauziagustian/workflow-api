# Task Workflow API

A production-quality Node.js backend service demonstrating Clean Architecture, Idempotency, Optimistic Locking, State Machines, and the Transactional Outbox pattern.

## Tech Stack

- **Language**: TypeScript / Node.js
- **Framework**: Fastify (v4)
- **Database**: SQLite (via Knex)
- **Testing**: Jest + Supertest

## Getting Started

### Prerequisites

- Node.js (v18+)
- NPM

### Installation

```bash
npm install
```

### Running the Application

To start the server in development mode:

```bash
npm run dev
```

The server will start at `http://localhost:3000`.

### Running Tests

To run the integration tests:

```bash
npm test
```

## Architecture

The project follows **Clean Architecture** principles, separating concerns into distinct layers:

1.  **Domain Layer** (`src/domain`): Contains business entities, enums, repository interfaces, and domain errors. This layer has zero dependencies on external frameworks.
2.  **Application Layer** (`src/application`): Contains Use Cases (Services) that orchestrate business logic. It implements the "what" of the system (e.g., `createTask`, `assignTask`).
3.  **Infrastructure Layer** (`src/infrastructure`): Contains concrete implementations of interfaces (Repositories), Database configuration, and external adapters.
4.  **Interface Layer** (`src/interfaces`): Contains the HTTP API (Fastify), Controllers, and Routes.

## Key Features & Design Decisions

### 1. Idempotency (Create Task)
- **Goal**: Prevent duplicate tasks if the client retries a request (e.g., due to network failure).
- **Implementation**: 
  - Clients send a unique `Idempotency-Key` header.
  - The server checks the `idempotency_keys` table.
  - If a key exists, the saved response is returned immediately without re-processing.
  - If not, the task is created, and the response is saved in the same transaction.

### 2. Optimistic Locking (Concurrency Control)
- **Goal**: Prevent lost updates when multiple users edit the same task simultaneously.
- **Implementation**:
  - Each task has a `version` column.
  - Updates require an `If-Match-Version` header matching the current DB version.
  - The update query explicitly checks: `UPDATE tasks SET ... WHERE id = ? AND version = ?`.
  - If the version doesn't match (0 rows updated), a `ConcurrencyError` (HTTP 409) is thrown.

### 3. State Machine
- **Goal**: Enforce valid task transitions (e.g., `NEW` -> `IN_PROGRESS` -> `DONE`).
- **Implementation**:
  - Validations are performed in the Domain/Application layer before any update.
  - Invalid transitions throw `InvalidStateTransitionError` (HTTP 409).
  - Role-based constraints (Agent vs Manager) are also enforced here.

### 4. Transactional Outbox Pattern
- **Goal**: Ensure reliable event publishing (e.g., for audit logs or downstream services) without distributed transactions.
- **Implementation**:
  - Events are inserted into a `task_events` table **within the same database transaction** as the task update.
  - This guarantees atomicity: either both happen, or neither does.
  - An external worker (not implemented here, but simulated via API) would poll `task_events` to publish to a message broker (Kafka/RabbitMQ).

## API Endpoints & Sample Curl Commands

### 1. Create Task
```bash
curl -X POST http://localhost:3000/v1/workspaces/ws_1/tasks \
  -H "Content-Type: application/json" \
  -H "X-Tenant-Id: t_1" \
  -H "X-Role: manager" \
  -H "Idempotency-Key: key_123" \
  -d '{ "title": "Review PR", "priority": "HIGH" }'
```

### 2. Assign Task (Manager Only)
```bash
curl -X POST http://localhost:3000/v1/workspaces/ws_1/tasks/<TASK_ID>/assign \
  -H "Content-Type: application/json" \
  -H "X-Role: manager" \
  -H "If-Match-Version: 1" \
  -d '{ "assignee_id": "agent_1" }'
```

### 3. Transition Task State
```bash
curl -X POST http://localhost:3000/v1/workspaces/ws_1/tasks/<TASK_ID>/transition \
  -H "Content-Type: application/json" \
  -H "X-Role: agent" \
  -H "X-User-Id: agent_1" \
  -H "If-Match-Version: 2" \
  -d '{ "to_state": "IN_PROGRESS" }'
```

### 4. List Tasks (Pagination)
```bash
curl "http://localhost:3000/v1/workspaces/ws_1/tasks?state=NEW&limit=10"
```

### 5. View Outbox Events
```bash
curl http://localhost:3000/v1/events
```

## Project Structure

```
src/
├── application/       # Business Logic (Services)
├── domain/            # Entities, Interfaces, Errors
├── infrastructure/    # DB, Repositories, Migrations
├── interfaces/        # HTTP Server, Controllers, Routes
└── index.ts           # Entry Point
tests/                 # Integration Tests
```
