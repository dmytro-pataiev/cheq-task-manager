import { Inject, Injectable } from '@nestjs/common';
import { TaskRepository } from './task.repository';

@Injectable()
export class TaskService {
  constructor(@Inject(TaskRepository) private readonly tasks: Pick<TaskRepository, 'list' | 'create'>) {}

  health() {
    return { status: 'ok', uptime: process.uptime() };
  }

  list() {
    return this.tasks.list();
  }

  create(title: string) {
    return this.tasks.create(title);
  }
}
