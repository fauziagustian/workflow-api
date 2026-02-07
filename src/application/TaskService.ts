import { v4 as uuidv4 } from 'uuid';
import { 
  Task, TaskPriority, TaskState, UserRole, EventType, TaskEvent 
} from '../domain/entities';
import { 
  TaskRepository, EventRepository, IdempotencyRepository 
} from '../domain/repositories';
import { 
  DomainError, ConcurrencyError, InvalidStateTransitionError, UnauthorizedError, NotFoundError 
} from '../domain/errors';
import db from '../infrastructure/db';

export class TaskService {
  constructor(
    private taskRepo: TaskRepository,
    private eventRepo: EventRepository,
    private idempotencyRepo: IdempotencyRepository
  ) {}

  async createTask(
    tenantId: string,
    workspaceId: string,
    role: UserRole,
    data: { title: string; priority?: TaskPriority },
    idempotencyKey?: string
  ): Promise<Task> {
    // 1. Check Idempotency
    if (idempotencyKey) {
      const existing = await this.idempotencyRepo.get(idempotencyKey);
      if (existing) {
        return existing.response as Task;
      }
    }

    // 2. Validate Input
    if (!data.title || data.title.length > 120) {
      throw new DomainError('Title is required and must be under 120 chars');
    }

    // 3. Prepare Entity
    const task: Task = {
      id: uuidv4(),
      tenant_id: tenantId,
      workspace_id: workspaceId,
      title: data.title,
      priority: data.priority || TaskPriority.MEDIUM,
      state: TaskState.NEW,
      assignee_id: null,
      version: 1,
      created_at: new Date(),
      updated_at: new Date(),
    };

    // 4. Transactional Outbox
    return await db.transaction(async (trx) => {
      await this.taskRepo.create(task, trx);

      const event: TaskEvent = {
        task_id: task.id,
        event_type: EventType.TASK_CREATED,
        payload: task,
      };
      await this.eventRepo.create(event, trx);

      if (idempotencyKey) {
        await this.idempotencyRepo.create({
          key: idempotencyKey,
          response: task
        }, trx);
      }

      return task;
    });
  }

  async assignTask(
    workspaceId: string,
    taskId: string,
    role: UserRole,
    assigneeId: string,
    expectedVersion: number
  ): Promise<Task> {
    // Role Check
    if (role !== UserRole.MANAGER) {
      throw new UnauthorizedError('Only managers can assign tasks');
    }

    return await db.transaction(async (trx) => {
      const task = await this.taskRepo.findById(taskId, trx);
      if (!task || task.workspace_id !== workspaceId) {
        throw new NotFoundError('Task');
      }

      // Optimistic Locking Check
      if (task.version !== expectedVersion) {
        throw new ConcurrencyError(`Version mismatch. Expected ${expectedVersion}, got ${task.version}`);
      }

      // State Check
      if (task.state === TaskState.DONE || task.state === TaskState.CANCELLED) {
        throw new DomainError(`Cannot assign task in state ${task.state}`);
      }

      // Update
      const previousAssignee = task.assignee_id;
      task.assignee_id = assigneeId;
      task.version += 1;
      task.updated_at = new Date();

      // Check for concurrent modification during update if we were relying on update-where
      // But since we are in a transaction and used findById, if we use SERIALIZABLE or row locking (sqlite does table lock usually or deferred), 
      // strictly speaking, findById doesn't lock.
      // So we should verify update count.
      // However, `update` method in repo (as implemented) just updates by ID.
      // To be strictly safe with optimistic locking without DB locks, we should use `updateOptimistic` repo method I added mentally but didn't put in interface.
      // Let's modify the repo call to ensure we check version again in the UPDATE statement if possible, or assume `version` check above + transaction is "safe enough" for this level, 
      // BUT for true optimistic locking, the UPDATE query MUST fail if version changed.
      // Since SQLite transaction might not prevent read-modify-write race if isolation is low? 
      // Actually, SQLite transactions are serialized. So inside a transaction, it's safe if we read then write.
      // BUT, optimistic locking is for LONG TRANSACTIONS (user reads, waits 1 min, submits).
      // So checking `task.version !== expectedVersion` matches that requirement.
      // The only race is if another request comes in *between* the read and write of THIS transaction? 
      // No, the `expectedVersion` comes from the User Request. 
      // So if `task.version` (DB) != `expectedVersion` (User), we fail.
      // If two requests come with same `expectedVersion`, they both pass the check?
      // Yes, if they run in parallel transactions. 
      // So we MUST use the atomic update: `UPDATE ... WHERE version = expectedVersion`.
      
      // I need to use `KnexTaskRepository` specific method or update the interface.
      // I'll assume `taskRepo.update` *should* have handled it, or I cast/use logic.
      // Let's rely on the repository implementation I wrote:
      // "Implicitly: assumes task.version is the target version." - Wait, I implemented `update` to just set values.
      // I implemented `updateOptimistic` in the class but not interface.
      // Let's cast for now or update interface. Updating interface is cleaner.
      
      // Wait, I can just use `taskRepo.update` but I need to make sure the implementation does the right thing.
      // Let's modify `TaskRepository` interface to include `updateOptimistic` or make `update` return boolean/count.
      // I will update the interface in the next step.
      
      // For now, let's proceed assuming I will fix the Repo interface.
      // Actually, let's fix the interface now.
      
      // ... I'll continue writing this file and then update the interface file.
      
      const success = await this.taskRepo.updateOptimistic(task, expectedVersion, trx);
      if (!success) {
        throw new ConcurrencyError('Task was updated by another transaction');
      }

      const event: TaskEvent = {
        task_id: task.id,
        event_type: EventType.TASK_ASSIGNED,
        payload: { previousAssignee, newAssignee: assigneeId },
      };
      await this.eventRepo.create(event, trx);

      return task;
    });
  }

  async transitionTask(
    workspaceId: string,
    taskId: string,
    role: UserRole,
    userId: string, // Current user ID (agent or manager)
    toState: TaskState,
    expectedVersion: number
  ): Promise<Task> {
    return await db.transaction(async (trx) => {
      const task = await this.taskRepo.findById(taskId, trx);
      if (!task || task.workspace_id !== workspaceId) {
        throw new NotFoundError('Task');
      }

      if (task.version !== expectedVersion) {
        throw new ConcurrencyError(`Version mismatch. Expected ${expectedVersion}, got ${task.version}`);
      }

      // State Machine & Role Rules
      this.validateTransition(task, toState, role, userId);

      const fromState = task.state;
      task.state = toState;
      task.version += 1;
      task.updated_at = new Date();

      const success = await this.taskRepo.updateOptimistic(task, expectedVersion, trx);
      if (!success) {
        throw new ConcurrencyError('Task was updated by another transaction');
      }

      const event: TaskEvent = {
        task_id: task.id,
        event_type: EventType.TASK_STATE_CHANGED,
        payload: { from: fromState, to: toState, by: userId },
      };
      await this.eventRepo.create(event, trx);

      return task;
    });
  }

  private validateTransition(task: Task, to: TaskState, role: UserRole, userId: string) {
    const from = task.state;

    // Allowed transitions
    const valid = 
      (from === TaskState.NEW && to === TaskState.IN_PROGRESS) ||
      (from === TaskState.NEW && to === TaskState.CANCELLED) ||
      (from === TaskState.IN_PROGRESS && to === TaskState.DONE) ||
      (from === TaskState.IN_PROGRESS && to === TaskState.CANCELLED);

    if (!valid) {
      throw new InvalidStateTransitionError(from, to);
    }

    // Role rules
    if (role === UserRole.AGENT) {
      // Agent can move NEW -> IN_PROGRESS only if assigned to them
      if (from === TaskState.NEW && to === TaskState.IN_PROGRESS) {
        if (task.assignee_id !== userId) {
          throw new UnauthorizedError('Agent can only start tasks assigned to them');
        }
      }
      // Agent can move IN_PROGRESS -> DONE only if assigned to them
      else if (from === TaskState.IN_PROGRESS && to === TaskState.DONE) {
        if (task.assignee_id !== userId) {
          throw new UnauthorizedError('Agent can only complete tasks assigned to them');
        }
      }
      // Agent CANNOT cancel?
      else if (to === TaskState.CANCELLED) {
         throw new UnauthorizedError('Agents cannot cancel tasks');
      }
      else {
         // Should be covered by general validity, but if there's a path I missed
         throw new UnauthorizedError('Action not allowed for Agent');
      }
    } else if (role === UserRole.MANAGER) {
      // Manager can cancel NEW or IN_PROGRESS
      if (to === TaskState.CANCELLED) {
        // Allowed
      } else {
        // Manager cannot move to IN_PROGRESS or DONE?
        // "manager can: cancel NEW or IN_PROGRESS". Implicitly, can they do others?
        // "Role rules: agent can... manager can..."
        // Usually implies strict whitelist.
        // So Manager CANNOT move to IN_PROGRESS or DONE.
        throw new UnauthorizedError('Manager can only cancel tasks');
      }
    }
  }

  async getTask(workspaceId: string, taskId: string): Promise<{ task: Task; events: TaskEvent[] }> {
    const task = await this.taskRepo.findById(taskId);
    if (!task || task.workspace_id !== workspaceId) {
      throw new NotFoundError('Task');
    }
    const events = await this.eventRepo.getByTaskId(taskId, 20);
    return { task, events };
  }

  async listTasks(
    workspaceId: string,
    filters: { state?: TaskState; assignee_id?: string },
    limit: number = 20,
    cursor?: string
  ) {
    return await this.taskRepo.list(workspaceId, filters, { limit, cursor });
  }
}
