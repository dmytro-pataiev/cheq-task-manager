import { Exclude, Expose, Transform } from 'class-transformer';

@Exclude()
export class TaskResponseDto {
  @Expose()
  readonly id!: number;

  @Expose()
  readonly title!: string;

  @Expose()
  @Transform(({ value }: { value: Date }) => value.toISOString(), { toClassOnly: true })
  readonly createdAt!: string;
}
