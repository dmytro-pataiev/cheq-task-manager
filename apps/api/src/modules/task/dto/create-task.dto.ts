import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, NotContains } from 'class-validator';

const invalidTitle = 'title must be a non-empty string';

export class CreateTaskDto {
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @NotContains('\u0000', { message: 'title must not contain a null character' })
  @IsNotEmpty({ message: invalidTitle })
  @IsString({ message: invalidTitle })
  title!: string;
}
