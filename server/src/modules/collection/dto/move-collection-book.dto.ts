import { IsInt, IsOptional, Min } from 'class-validator';

export class MoveCollectionBookDto {
  @IsInt()
  @Min(1)
  bookId!: number;

  /** The member the moved book should sit directly before. Omitted or null moves it to the end. */
  @IsOptional()
  @IsInt()
  @Min(1)
  beforeBookId?: number | null;
}
