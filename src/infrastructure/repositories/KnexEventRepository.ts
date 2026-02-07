import { Knex } from 'knex';
import { TaskEvent } from '../../domain/entities';
import { EventRepository, ITransaction } from '../../domain/repositories';
import db from '../db';

export class KnexEventRepository implements EventRepository {
  private getDb(trx?: ITransaction): Knex {
    return (trx as Knex.Transaction) || db;
  }

  async create(event: TaskEvent, trx?: ITransaction): Promise<void> {
    await this.getDb(trx)('task_events').insert({
        task_id: event.task_id,
        event_type: event.event_type,
        payload: JSON.stringify(event.payload),
        created_at: event.created_at || new Date()
    });
  }

  async list(limit: number): Promise<TaskEvent[]> {
    const rows = await db('task_events')
      .orderBy('created_at', 'desc')
      .limit(limit);
    
    return rows.map(row => ({
      ...row,
      payload: typeof row.payload === 'string' ? JSON.parse(row.payload) : row.payload
    }));
  }

  async getByTaskId(taskId: string, limit: number): Promise<TaskEvent[]> {
    const rows = await db('task_events')
      .where({ task_id: taskId })
      .orderBy('created_at', 'desc')
      .limit(limit);

    return rows.map(row => ({
      ...row,
      payload: typeof row.payload === 'string' ? JSON.parse(row.payload) : row.payload
    }));
  }
}
