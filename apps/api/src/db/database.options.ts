import {readFileSync} from 'node:fs';
import {DataSourceOptions} from 'typeorm';

import {CreateTasks1767225600000} from "./migrations/1767225600000-create-tasks";
import {TaskEntity} from "../modules/task/entity/task.entity";

export function databaseOptions(url = process.env.DATABASE_URL): DataSourceOptions {
    if (!url) {
        throw new Error('DATABASE_URL is required');
    }

    const caFile = process.env.RDS_CA_FILE;
    return {
        type: 'postgres',
        schema: 'public',
        url,
        ssl: caFile ? {ca: readFileSync(caFile, 'utf8'), rejectUnauthorized: true} : undefined,
        connectTimeoutMS: 5_000,
        installExtensions: false,
        synchronize: false,
        migrationsRun: false,
        entities: [TaskEntity],
        migrations: [CreateTasks1767225600000],
    };
}
