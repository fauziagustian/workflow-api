export enum TaskPriority {
  LOW = 'LOW',
  MEDIUM = 'MEDIUM',
  HIGH = 'HIGH',
}

export enum TaskState {
  NEW = 'NEW',
  IN_PROGRESS = 'IN_PROGRESS',
  DONE = 'DONE',
  CANCELLED = 'CANCELLED',
}

export enum UserRole {
  AGENT = 'agent',
  MANAGER = 'manager',
}

export interface Task {
  id: string;
  tenant_id: string;
  workspace_id: string;
  title: string;
  priority: TaskPriority;
  state: TaskState;
  assignee_id: string | null;
  version: number;
  created_at: Date;
  updated_at: Date;
}

export enum EventType {
  TASK_CREATED = 'TaskCreated',
  TASK_ASSIGNED = 'TaskAssigned',
  TASK_STATE_CHANGED = 'TaskStateChanged',
}

export interface TaskEvent {
  id?: number;
  task_id: string;
  event_type: EventType;
  payload: any;
  created_at?: Date;
}

export interface IdempotencyRecord {
  key: string;
  response: any;
  created_at?: Date;
}
