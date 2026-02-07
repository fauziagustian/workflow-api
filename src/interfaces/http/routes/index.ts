import { FastifyInstance } from 'fastify';
import { TaskController } from '../controllers/TaskController';
import { KnexTaskRepository } from '../../../infrastructure/repositories/KnexTaskRepository';
import { KnexEventRepository } from '../../../infrastructure/repositories/KnexEventRepository';
import { KnexIdempotencyRepository } from '../../../infrastructure/repositories/KnexIdempotencyRepository';
import { TaskService } from '../../../application/TaskService';

export default async function taskRoutes(fastify: FastifyInstance) {
  const taskRepo = new KnexTaskRepository();
  const eventRepo = new KnexEventRepository();
  const idempotencyRepo = new KnexIdempotencyRepository();
  const taskService = new TaskService(taskRepo, eventRepo, idempotencyRepo);
  const taskController = new TaskController(taskService);

  fastify.post('/workspaces/:workspaceId/tasks', taskController.createTask);
  fastify.post('/workspaces/:workspaceId/tasks/:taskId/assign', taskController.assignTask);
  fastify.post('/workspaces/:workspaceId/tasks/:taskId/transition', taskController.transitionTask);
  fastify.get('/workspaces/:workspaceId/tasks/:taskId', taskController.getTask);
  fastify.get('/workspaces/:workspaceId/tasks', taskController.listTasks);
  
  // Event Outbox Endpoint
  fastify.get('/events', async (req, reply) => {
    const events = await eventRepo.list(50);
    return reply.send(events);
  });
}
