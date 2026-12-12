import { INestApplication, Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/create-app';
import { TaskEntity } from '../src/modules/task/entity/task.entity';

describe('Task API over HTTP', () => {
  let app: INestApplication;
  let url: string;
  const log = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => {});
  const previousEnv = process.env;
  const stored: TaskEntity[] = [];
  const find = jest.fn(async () => [...stored]);
  const insert = jest.fn(async (task: TaskEntity) => {
    expect(task.id).toBeUndefined();
    const createdAt = new Date('2026-01-01T00:00:00Z');
    const id = stored.length + 1;
    stored.push({ ...task, id, createdAt });
    return { generatedMaps: [{ id, createdAt }] };
  });
  const repository = {
    find, insert,
    create: (value: Partial<TaskEntity>) => Object.assign(new TaskEntity(), value),
    merge: (entity: TaskEntity, values: Partial<TaskEntity>) => Object.assign(entity, values),
  };

  beforeAll(async () => {
    process.env = { ...previousEnv, DATABASE_URL: 'postgresql://example.invalid:5432/cheq' };
    delete process.env.RDS_CA_FILE;
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(DataSource).useValue({ isInitialized: false })
      .overrideProvider(getRepositoryToken(TaskEntity)).useValue(repository)
      .compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.listen(0, '127.0.0.1');
    url = await app.getUrl();
  });

  afterAll(async () => {
    await app?.close();
    process.env = previousEnv;
    log.mockRestore();
  });

  it('reports health and logs method, path, status and duration', async () => {
    const response = await fetch(url + '/health?ignored=yes');
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: 'ok', uptime: expect.any(Number) });
    expect(log).toHaveBeenCalledWith(expect.stringMatching(
      /"method":"GET","path":"\/health","statusCode":200,"durationMs":\d+/,
    ));
  });

  it('starts empty and lists the task after creation', async () => {
    const empty = await fetch(url + '/tasks');
    expect(empty.status).toBe(200);
    expect(await empty.json()).toEqual([]);

    const response = await fetch(url + '/tasks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: '  Write tests  ' }),
    });
    expect(response.status).toBe(201);
    const task = await response.json();
    expect(task).toEqual({ title: 'Write tests', id: 1, createdAt: expect.any(String) });
    const list = await fetch(url + '/tasks');
    expect(await list.json()).toEqual([task]);
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({ title: task.title }));
    expect(find).toHaveBeenCalledWith({ order: { createdAt: 'ASC', id: 'ASC' } });
  });

  it.each([{}, { title: null }, { title: 123 }, { title: '' }, { title: '   ' }])(
    'rejects invalid input %j before calling the repository',
    async (body) => {
      insert.mockClear();
      const response = await fetch(url + '/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({
        message: expect.arrayContaining(['title must be a non-empty string']),
      });
      expect(insert).not.toHaveBeenCalled();
    },
  );

  it('rejects unexpected fields', async () => {
    const response = await fetch(url + '/tasks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Task', id: 123 }),
    });
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ message: ['property id should not exist'] });
  });

  it.each([
    { body: [], description: 'an array body' },
    { body: { title: 'before\u0000after' }, description: 'a title PostgreSQL cannot store' },
  ])('rejects $description', async ({ body }) => {
    insert.mockClear();
    const response = await fetch(url + '/tasks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    expect(response.status).toBe(400);
    expect(insert).not.toHaveBeenCalled();
  });
});
