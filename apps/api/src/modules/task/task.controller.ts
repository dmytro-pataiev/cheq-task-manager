import { Body, Controller, Get, Post } from '@nestjs/common';
import { TaskService } from './task.service';
import {CreateTaskDto} from "./dto/create-task.dto";

@Controller()
export class TaskController {
  constructor(private readonly app: TaskService) {}

  @Get('health')
  health() {
    return this.app.health();
  }

  @Get('tasks')
  listTasks() {
    return this.app.list();
  }

  @Post('tasks')
  createTask(@Body() task: CreateTaskDto) {
    return this.app.create(task.title);
  }

}
