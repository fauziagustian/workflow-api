import { FastifyRequest, FastifyReply } from 'fastify';
import { TaskService } from '../../../application/TaskService';
import { UserRole, TaskPriority, TaskState } from '../../../domain/entities';

interface CreateTaskBody {
  title: string;
  priority?: TaskPriority;
}

interface AssignTaskBody {
  assignee_id: string;
}

interface TransitionTaskBody {
  to_state: TaskState;
}

export class TaskController {
  constructor(private taskService: TaskService) {}

  createTask = async (req: FastifyRequest<{ 
    Params: { workspaceId: string }, 
    Body: CreateTaskBody,
    Headers: { 'x-tenant-id': string; 'x-role': string; 'idempotency-key'?: string } 
  }>, reply: FastifyReply) => {
    const { workspaceId } = req.params;
    const tenantId = req.headers['x-tenant-id'];
    const role = req.headers['x-role'] as UserRole;
    const idempotencyKey = req.headers['idempotency-key'];

    if (!tenantId) {
      return reply.status(400).send({ error: 'Missing X-Tenant-Id header' });
    }
    if (!role) {
      return reply.status(400).send({ error: 'Missing X-Role header' });
    }

    const task = await this.taskService.createTask(
      tenantId,
      workspaceId,
      role,
      req.body,
      idempotencyKey
    );

    return reply.status(201).send(task);
  };

  assignTask = async (req: FastifyRequest<{ 
    Params: { workspaceId: string; taskId: string }, 
    Body: AssignTaskBody,
    Headers: { 'if-match-version': string; 'x-role': string } 
  }>, reply: FastifyReply) => {
    const { workspaceId, taskId } = req.params;
    const role = req.headers['x-role'] as UserRole;
    const versionStr = req.headers['if-match-version'];

    if (!role) {
      return reply.status(400).send({ error: 'Missing X-Role header' });
    }
    if (!versionStr) {
      return reply.status(400).send({ error: 'Missing If-Match-Version header' });
    }

    const version = parseInt(versionStr, 10);
    if (isNaN(version)) {
      return reply.status(400).send({ error: 'Invalid version header' });
    }

    const task = await this.taskService.assignTask(
      workspaceId,
      taskId,
      role,
      req.body.assignee_id,
      version
    );

    return reply.send(task);
  };

  transitionTask = async (req: FastifyRequest<{ 
    Params: { workspaceId: string; taskId: string }, 
    Body: TransitionTaskBody,
    Headers: { 'if-match-version': string; 'x-role': string; 'x-user-id': string } 
  }>, reply: FastifyReply) => {
    const { workspaceId, taskId } = req.params;
    const role = req.headers['x-role'] as UserRole;
    const userId = req.headers['x-user-id'] || 'unknown'; // In real app, from JWT
    const versionStr = req.headers['if-match-version'];

    if (!role) {
      return reply.status(400).send({ error: 'Missing X-Role header' });
    }
    if (!versionStr) {
      return reply.status(400).send({ error: 'Missing If-Match-Version header' });
    }

    const version = parseInt(versionStr, 10);
    const task = await this.taskService.transitionTask(
      workspaceId,
      taskId,
      role,
      userId,
      req.body.to_state,
      version
    );

    return reply.send(task);
  };

  getTask = async (req: FastifyRequest<{ Params: { workspaceId: string; taskId: string } }>, reply: FastifyReply) => {
    const { workspaceId, taskId } = req.params;
    const result = await this.taskService.getTask(workspaceId, taskId);
    return reply.send(result);
  };

  listTasks = async (req: FastifyRequest<{ 
    Params: { workspaceId: string },
    Querystring: { state?: TaskState; assignee_id?: string; limit?: number; cursor?: string }
  }>, reply: FastifyReply) => {
    const { workspaceId } = req.params;
    const { state, assignee_id, limit, cursor } = req.query;

    const tasks = await this.taskService.listTasks(
      workspaceId,
      { state, assignee_id },
      limit,
      cursor
    );

    // Build next cursor
    let nextCursor = null;
    if (tasks.length > 0) {
      const lastTask = tasks[tasks.length - 1];
      // Cursor format: "timestamp,id"
      const raw = `${new Date(lastTask.created_at).getTime()},${lastTask.id}`;
      nextCursor = Buffer.from(raw).toString('base64');
    }

    return reply.send({
      data: tasks,
      meta: {
        next_cursor: nextCursor
      }
    });
  };
}
