import { Body, Controller, Get, Post } from '@nestjs/common';
import type { HealthResponseDto } from './dto/health-response.dto';
import type { TaskResponseDto } from './dto/task-response.dto';
import { TaskService } from './task.service';
import { CreateTaskDto } from './dto/create-task.dto';

@Controller()
export class TaskController {
  constructor(private readonly app: TaskService) {}

  @Get('health')
  health(): HealthResponseDto {
    return this.app.health();
  }

  @Get('tasks')
  listTasks(): Promise<TaskResponseDto[]> {
    return this.app.list();
  }

  @Post('tasks')
  createTask(@Body() task: CreateTaskDto): Promise<TaskResponseDto> {
    return this.app.create(task.title);
  }
}
