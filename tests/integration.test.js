"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const supertest_1 = __importDefault(require("supertest"));
const server_1 = __importDefault(require("../src/interfaces/http/server"));
const db_1 = __importDefault(require("../src/infrastructure/db"));
beforeAll(async () => {
    await db_1.default.migrate.latest();
    await server_1.default.ready();
});
afterAll(async () => {
    await db_1.default.destroy();
    await server_1.default.close();
});
describe('Task Workflow API', () => {
    const workspaceId = 'ws_1';
    const tenantId = 'tenant_1';
    describe('1. Idempotency', () => {
        it('should return the same task for repeated create requests', async () => {
            const key = 'idempotency-key-1';
            const payload = { title: 'Idempotent Task', priority: 'HIGH' };
            // First Request
            const res1 = await (0, supertest_1.default)(server_1.default.server)
                .post(`/v1/workspaces/${workspaceId}/tasks`)
                .set('X-Tenant-Id', tenantId)
                .set('X-Role', 'manager')
                .set('Idempotency-Key', key)
                .send(payload);
            expect(res1.status).toBe(201);
            const taskId = res1.body.id;
            // Second Request
            const res2 = await (0, supertest_1.default)(server_1.default.server)
                .post(`/v1/workspaces/${workspaceId}/tasks`)
                .set('X-Tenant-Id', tenantId)
                .set('X-Role', 'manager')
                .set('Idempotency-Key', key)
                .send(payload);
            expect(res2.status).toBe(201);
            expect(res2.body.id).toBe(taskId);
            expect(res2.body.title).toBe(payload.title);
        });
    });
    describe('2. State Machine & 3. Authorization', () => {
        let taskId;
        let version;
        beforeEach(async () => {
            const res = await (0, supertest_1.default)(server_1.default.server)
                .post(`/v1/workspaces/${workspaceId}/tasks`)
                .set('X-Tenant-Id', tenantId)
                .set('X-Role', 'manager')
                .send({ title: 'State Task' });
            taskId = res.body.id;
            version = res.body.version;
        });
        it('should prevent invalid transitions (NEW -> DONE)', async () => {
            const res = await (0, supertest_1.default)(server_1.default.server)
                .post(`/v1/workspaces/${workspaceId}/tasks/${taskId}/transition`)
                .set('X-Role', 'manager')
                .set('If-Match-Version', String(version))
                .send({ to_state: 'DONE' });
            expect(res.status).toBe(409); // InvalidStateTransitionError
            expect(res.body.type).toBe('InvalidStateTransitionError');
        });
        it('should prevent Agent from assigning tasks', async () => {
            const res = await (0, supertest_1.default)(server_1.default.server)
                .post(`/v1/workspaces/${workspaceId}/tasks/${taskId}/assign`)
                .set('X-Role', 'agent')
                .set('If-Match-Version', String(version))
                .send({ assignee_id: 'agent_1' });
            expect(res.status).toBe(403); // UnauthorizedError
        });
    });
    describe('4. Optimistic Locking', () => {
        it('should fail when version mismatches', async () => {
            // Create Task
            const createRes = await (0, supertest_1.default)(server_1.default.server)
                .post(`/v1/workspaces/${workspaceId}/tasks`)
                .set('X-Tenant-Id', tenantId)
                .set('X-Role', 'manager')
                .send({ title: 'Concurrency Task' });
            const taskId = createRes.body.id;
            const initialVersion = createRes.body.version;
            // First Update (Assign) - Should Succeed
            const update1 = await (0, supertest_1.default)(server_1.default.server)
                .post(`/v1/workspaces/${workspaceId}/tasks/${taskId}/assign`)
                .set('X-Role', 'manager')
                .set('If-Match-Version', String(initialVersion))
                .send({ assignee_id: 'u_1' });
            expect(update1.status).toBe(200);
            expect(update1.body.version).toBe(initialVersion + 1);
            // Second Update (Transition) using OLD version - Should Fail
            const update2 = await (0, supertest_1.default)(server_1.default.server)
                .post(`/v1/workspaces/${workspaceId}/tasks/${taskId}/transition`)
                .set('X-Role', 'manager')
                .set('If-Match-Version', String(initialVersion)) // Stale version
                .send({ to_state: 'CANCELLED' });
            expect(update2.status).toBe(409); // ConcurrencyError
            expect(update2.body.type).toBe('ConcurrencyError');
        });
    });
    describe('5. Outbox Pattern', () => {
        it('should create an event when task is created', async () => {
            // Create Task
            const res = await (0, supertest_1.default)(server_1.default.server)
                .post(`/v1/workspaces/${workspaceId}/tasks`)
                .set('X-Tenant-Id', tenantId)
                .set('X-Role', 'manager')
                .send({ title: 'Outbox Task' });
            const taskId = res.body.id;
            // Check Events
            const eventsRes = await (0, supertest_1.default)(server_1.default.server).get('/v1/events');
            expect(eventsRes.status).toBe(200);
            const events = eventsRes.body;
            const createdEvent = events.find((e) => e.task_id === taskId && e.event_type === 'TaskCreated');
            expect(createdEvent).toBeDefined();
            expect(createdEvent.payload.title).toBe('Outbox Task');
        });
    });
});
