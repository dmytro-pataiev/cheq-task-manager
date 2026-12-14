import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { plainToInstance } from 'class-transformer';
import { Repository } from 'typeorm';
import { TaskResponseDto } from './dto/task-response.dto';
import { TaskEntity } from './entity/task.entity';

@Injectable()
export class TaskRepository {
  constructor(@InjectRepository(TaskEntity) private readonly tasks: Repository<TaskEntity>) {}

  async list(): Promise<TaskResponseDto[]> {
    const tasks = await this.tasks.find({ order: { createdAt: 'ASC', id: 'ASC' } });
    return plainToInstance(TaskResponseDto, tasks);
  }

  async create(title: string): Promise<TaskResponseDto> {
    const task = this.tasks.create({ title });
    const result = await this.tasks.insert(task);
    const savedTask = this.tasks.merge(task, result.generatedMaps[0]);
    return plainToInstance(TaskResponseDto, savedTask);
  }
}
