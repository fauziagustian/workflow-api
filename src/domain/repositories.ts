import { Task, TaskEvent, IdempotencyRecord } from './entities';

// Unit of Work pattern or similar transaction handling
// We will pass the transaction object (unknown type to domain, but generic)
export interface ITransaction {
  // Marker interface for transaction object (Knex.Transaction)
}

export interface TaskRepository {
  create(task: Task, trx?: ITransaction): Promise<Task>;
  findById(id: string, trx?: ITransaction): Promise<Task | null>;
  update(task: Task, trx?: ITransaction): Promise<Task>;
  updateOptimistic(task: Task, previousVersion: number, trx?: ITransaction): Promise<boolean>;
  list(
    workspaceId: string,
    filters: { state?: string; assignee_id?: string },
    pagination: { limit: number; cursor?: string }
  ): Promise<Task[]>;
}

export interface EventRepository {
  create(event: TaskEvent, trx?: ITransaction): Promise<void>;
  list(limit: number): Promise<TaskEvent[]>;
  getByTaskId(taskId: string, limit: number): Promise<TaskEvent[]>;
}

export interface IdempotencyRepository {
  get(key: string, trx?: ITransaction): Promise<IdempotencyRecord | null>;
  create(record: IdempotencyRecord, trx?: ITransaction): Promise<void>;
}
