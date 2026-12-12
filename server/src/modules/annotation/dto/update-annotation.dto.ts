import { IsBoolean, IsIn, IsInt, IsOptional, IsString, MaxLength, Min, ValidateIf } from 'class-validator';

import { ANNOTATION_STYLES } from '../annotation.constants';

export class UpdateAnnotationDto {
  @IsOptional()
  @ValidateIf((o: UpdateAnnotationDto) => o.note !== null)
  @IsString()
  note?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  color?: string;

  @IsOptional()
  @IsIn(ANNOTATION_STYLES)
  style?: string;

  /** Server-only metadata: toggling it alone does not bump the version devices sync from. */
  @ValidateIf((o: UpdateAnnotationDto) => o.starred !== undefined)
  @IsBoolean()
  starred?: boolean;

  /** wear this highlight style, or null to leave it. A plain color/style change also leaves it. */
  @IsOptional()
  @ValidateIf((o: UpdateAnnotationDto) => o.styleId !== null)
  @IsInt()
  @Min(1)
  styleId?: number | null;

  /** apply only if the highlight is still at this version; otherwise 409 with the current copy. */
  @IsOptional()
  @IsInt()
  @Min(1)
  baseVersion?: number;
}
