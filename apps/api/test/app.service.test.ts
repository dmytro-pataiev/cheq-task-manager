import { AppService } from '../src/app.service';

const task = { id: 'task-1', title: 'Write tests', createdAt: '2026-01-01T00:00:00.000Z' };

describe(AppService.name, () => {
  const list = jest.fn().mockResolvedValue([task]);
  const create = jest.fn().mockResolvedValue(task);
  const service = new AppService({ list, create });

  beforeEach(() => jest.clearAllMocks());

  it('lists tasks from the repository', async () => {
    await expect(service.list()).resolves.toEqual([task]);
    expect(list).toHaveBeenCalledTimes(1);
  });

  it('trims the title before saving', async () => {
    await expect(service.create('  Write tests  ')).resolves.toEqual(task);
    expect(create).toHaveBeenCalledWith('Write tests');
  });

  it.each([undefined, null, 123, '', '  '])('rejects invalid title %p', async (title) => {
    await expect(service.create(title)).rejects.toMatchObject({ status: 400 });
    expect(create).not.toHaveBeenCalled();
  });
});
