import Fastify from 'fastify';
import cors from '@fastify/cors';
import taskRoutes from './routes';
import { 
  DomainError, ConcurrencyError, InvalidStateTransitionError, UnauthorizedError, NotFoundError 
} from '../../domain/errors';

const server = Fastify({
  logger: true
});

server.register(cors);
server.register(taskRoutes, { prefix: '/v1' });

// Global Error Handler
server.setErrorHandler((error, request, reply) => {
  if (error instanceof ConcurrencyError) {
    return reply.status(409).send({ error: error.message, type: 'ConcurrencyError' });
  }
  if (error instanceof InvalidStateTransitionError) {
    return reply.status(409).send({ error: error.message, type: 'InvalidStateTransitionError' });
  }
  if (error instanceof UnauthorizedError) {
    return reply.status(403).send({ error: error.message, type: 'UnauthorizedError' });
  }
  if (error instanceof NotFoundError) {
    return reply.status(404).send({ error: error.message, type: 'NotFoundError' });
  }
  if (error instanceof DomainError) {
    return reply.status(400).send({ error: error.message, type: 'DomainError' });
  }

  server.log.error(error);
  return reply.status(500).send({ error: 'Internal Server Error' });
});

export default server;
