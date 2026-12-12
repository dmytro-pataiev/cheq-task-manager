import { TaskService } from '../src/modules/task/task.service';

const task = { id: 1, title: 'Write tests', createdAt: '2026-01-01T00:00:00.000Z' };

describe(TaskService.name, () => {
  const list = jest.fn().mockResolvedValue([task]);
  const create = jest.fn().mockResolvedValue(task);
  const service = new TaskService({ list, create });

  beforeEach(() => jest.clearAllMocks());

  it('lists tasks from the repository', async () => {
    await expect(service.list()).resolves.toEqual([task]);
    expect(list).toHaveBeenCalledTimes(1);
  });

  it('passes the validated title to the repository', async () => {
    await expect(service.create('Write tests')).resolves.toEqual(task);
    expect(create).toHaveBeenCalledWith('Write tests');
  });
});
