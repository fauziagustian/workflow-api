import { Knex } from 'knex';
import { IdempotencyRecord } from '../../domain/entities';
import { IdempotencyRepository, ITransaction } from '../../domain/repositories';
import db from '../db';

export class KnexIdempotencyRepository implements IdempotencyRepository {
  private getDb(trx?: ITransaction): Knex {
    return (trx as Knex.Transaction) || db;
  }

  async get(key: string, trx?: ITransaction): Promise<IdempotencyRecord | null> {
    const row = await this.getDb(trx)('idempotency_keys').where({ key }).first();
    if (!row) return null;
    return {
      ...row,
      response: typeof row.response === 'string' ? JSON.parse(row.response) : row.response
    };
  }

  async create(record: IdempotencyRecord, trx?: ITransaction): Promise<void> {
    await this.getDb(trx)('idempotency_keys').insert({
        key: record.key,
        response: JSON.stringify(record.response),
        created_at: record.created_at || new Date()
    });
  }
}
