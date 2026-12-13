import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import { DataSource, type DataSourceOptions } from 'typeorm';
import { TaskEntity } from '../modules/task/entity/task.entity';
import { CreateTasks1767225600000 } from './migrations/1767225600000-create-tasks';

export function databaseOptions(url = process.env.DATABASE_URL): DataSourceOptions {
  if (!url) {
    throw new Error('DATABASE_URL is required');
  }

  const caFile = process.env.RDS_CA_FILE;
  return {
    type: 'postgres',
    schema: 'public',
    url,
    ssl: caFile ? { ca: readFileSync(caFile, 'utf8'), rejectUnauthorized: true } : undefined,
    connectTimeoutMS: 5_000,
    installExtensions: false,
    synchronize: false,
    migrationsRun: false,
    entities: [TaskEntity],
    migrations: [CreateTasks1767225600000],
  };
}

// The CLI reads this export. Nest uses the factory when it initializes.
export default process.env.DATABASE_URL ? new DataSource(databaseOptions()) : undefined;
