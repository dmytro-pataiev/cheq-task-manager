import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { Pool } from 'pg';

export interface Task {
  id: string;
  title: string;
  createdAt: string;
}

interface TaskRow {
  id: string;
  title: string;
  created_at: Date;
}

function toTask(row: TaskRow): Task {
  return { id: row.id, title: row.title, createdAt: row.created_at.toISOString() };
}

@Injectable()
export class AppRepository implements OnModuleDestroy {
  private readonly pool: Pool;

  constructor() {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error('DATABASE_URL is required');
    }

    const caFile = process.env.RDS_CA_FILE;
    this.pool = new Pool({
      connectionString,
      ssl: caFile ? { ca: readFileSync(caFile, 'utf8'), rejectUnauthorized: true } : undefined,
      connectionTimeoutMillis: 5_000,
    });
  }

  async list(): Promise<Task[]> {
    const { rows } = await this.pool.query<TaskRow>(
      'SELECT id, title, created_at FROM tasks ORDER BY created_at, id',
    );
    return rows.map(toTask);
  }

  async create(title: string): Promise<Task> {
    const { rows } = await this.pool.query<TaskRow>(
      'INSERT INTO tasks (id, title) VALUES ($1, $2) RETURNING id, title, created_at',
      [randomUUID(), title],
    );
    return toTask(rows[0]);
  }

  async onModuleDestroy() {
    await this.pool.end();
  }
}
