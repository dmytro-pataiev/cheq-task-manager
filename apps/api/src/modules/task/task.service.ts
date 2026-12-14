import { Inject, Injectable } from '@nestjs/common';
import type { HealthResponseDto } from './dto/health-response.dto';
import type { TaskResponseDto } from './dto/task-response.dto';
import { TaskRepository } from './task.repository';

@Injectable()
export class TaskService {
  constructor(@Inject(TaskRepository) private readonly tasks: Pick<TaskRepository, 'list' | 'create'>) {}

  health(): HealthResponseDto {
    return { status: 'ok', uptime: process.uptime() };
  }

  list(): Promise<TaskResponseDto[]> {
    return this.tasks.list();
  }

  create(title: string): Promise<TaskResponseDto> {
    return this.tasks.create(title);
  }
}
