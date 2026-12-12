import { Body, Controller, Get, Post } from '@nestjs/common';
import { AppService } from './app.service';

@Controller()
export class AppController {
  constructor(private readonly app: AppService) {}

  @Get('health')
  health() {
    return this.app.health();
  }

  @Get('tasks')
  listTasks() {
    return this.app.list();
  }

  @Post('tasks')
  createTask(@Body('title') title: unknown) {
    return this.app.create(title);
  }

}
