import server from './interfaces/http/server';
import db from './infrastructure/db';

const start = async () => {
  try {
    // Run migrations on startup (for demo purposes)
    await db.migrate.latest();
    
    await server.listen({ port: 3000, host: '0.0.0.0' });
    console.log('Server running at http://localhost:3000');
  } catch (err) {
    server.log.error(err);
    process.exit(1);
  }
};

start();
