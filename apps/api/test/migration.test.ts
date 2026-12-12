import { QueryRunner } from 'typeorm';
import { CreateTasks1767225600000 } from '../src/db/migrations/1767225600000-create-tasks';

describe(CreateTasks1767225600000.name, () => {
  const migration = new CreateTasks1767225600000();

  it('creates the task table with the three entity fields', async () => {
    const query = jest.fn().mockResolvedValue(undefined);
    await migration.up({ query } as unknown as QueryRunner);
    expect(query).toHaveBeenCalledTimes(1);
    expect(query).toHaveBeenCalledWith(expect.stringContaining('id serial PRIMARY KEY'));
    expect(query).toHaveBeenCalledWith(expect.stringContaining('title text NOT NULL'));
    expect(query).toHaveBeenCalledWith(expect.stringContaining('created_at timestamptz NOT NULL DEFAULT now()'));
  });

  it('drops the table on explicit rollback', async () => {
    const query = jest.fn().mockResolvedValue(undefined);
    await migration.down({ query } as unknown as QueryRunner);
    expect(query).toHaveBeenCalledWith('DROP TABLE public.tasks');
  });
});
