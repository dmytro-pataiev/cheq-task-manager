import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TaskEntity } from './entity/task.entity';

export interface Task {
  id: number;
  title: string;
  createdAt: string;
}

function toTask(row: TaskEntity): Task {
  return { id: row.id, title: row.title, createdAt: row.createdAt.toISOString() };
}

@Injectable()
export class TaskRepository {
  constructor(@InjectRepository(TaskEntity) private readonly tasks: Repository<TaskEntity>) {}

  async list(): Promise<Task[]> {
    const tasks = await this.tasks.find({ order: { createdAt: 'ASC', id: 'ASC' } });
    return tasks.map(toTask);
  }

  async create(title: string): Promise<Task> {
    const task = this.tasks.create({ title });
    const result = await this.tasks.insert(task);
    return toTask(this.tasks.merge(task, result.generatedMaps[0]));
  }
}
