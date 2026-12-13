import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import {TaskModule} from "./modules/task/task.module";
import { databaseOptions } from './db/data-source';

@Module({
  imports: [
    TypeOrmModule.forRootAsync({ useFactory: () => ({ ...databaseOptions(), retryAttempts: 1 }) }),
    TaskModule,
  ],
})
export class AppModule {}
