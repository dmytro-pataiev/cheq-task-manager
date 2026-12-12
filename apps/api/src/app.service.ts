import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { AppRepository } from './app.repository';

@Injectable()
export class AppService {
  constructor(@Inject(AppRepository) private readonly tasks: Pick<AppRepository, 'list' | 'create'>) {}

  health() {
    return { status: 'ok', uptime: process.uptime() };
  }

  list() {
    return this.tasks.list();
  }

  async create(title: unknown) {
    if (typeof title !== 'string' || title.trim().length === 0) {
      throw new BadRequestException('title must be a non-empty string');
    }

    return this.tasks.create(title.trim());
  }
}
