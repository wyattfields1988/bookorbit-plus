import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsDateString,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';

import { HIGHLIGHT_PALETTE_NAME_MAX_LENGTH, HIGHLIGHT_SHORTCUT_MAX, HIGHLIGHT_SHORTCUT_MIN, HIGHLIGHT_STYLE_NAME_MAX_LENGTH } from '@bookorbit/types';

function trimmed({ value }: { value: unknown }): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

function queryBoolean({ value }: { value: unknown }): unknown {
  if (value === 'true' || value === true) return true;
  if (value === 'false' || value === false) return false;
  return value;
}

export class ListHighlightQueryDto {
  @IsOptional()
  @Transform(queryBoolean)
  @IsBoolean()
  includeDeleted?: boolean;

  /** Everything changed after this instant, including deletions (for sync clients). */
  @IsOptional()
  @IsDateString()
  updatedSince?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  paletteId?: number;
}

export class CreateHighlightPaletteDto {
  @Transform(trimmed)
  @IsString()
  @IsNotEmpty()
  @MaxLength(HIGHLIGHT_PALETTE_NAME_MAX_LENGTH)
  name!: string;

  @IsOptional()
  @IsUUID()
  clientId?: string;
}

export class UpdateHighlightPaletteDto {
  @IsOptional()
  @Transform(trimmed)
  @IsString()
  @IsNotEmpty()
  @MaxLength(HIGHLIGHT_PALETTE_NAME_MAX_LENGTH)
  name?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  sortPosition?: number;

  /** When given, the change only applies if the palette is still at this version (409 otherwise). */
  @IsOptional()
  @IsInt()
  @Min(1)
  baseVersion?: number;
}

export class CreateHighlightStyleDto {
  @IsInt()
  @Min(1)
  paletteId!: number;

  @Transform(trimmed)
  @IsString()
  @IsNotEmpty()
  @MaxLength(HIGHLIGHT_STYLE_NAME_MAX_LENGTH)
  name!: string;

  /** Checked in full by validateHighlightStyleDefinition; errors come back as a 400 with every problem. */
  @IsObject()
  definition!: Record<string, unknown>;

  @IsOptional()
  @IsUUID()
  clientId?: string;
}

export class UpdateHighlightStyleDto {
  @IsOptional()
  @IsBoolean()
  isFavorite?: boolean;

  /** A number key for the style, or null to remove it. A key already in use moves to this style. */
  @IsOptional()
  @ValidateIf((_dto, value) => value !== null)
  @IsInt()
  @Min(HIGHLIGHT_SHORTCUT_MIN)
  @Max(HIGHLIGHT_SHORTCUT_MAX)
  shortcut?: number | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  paletteId?: number;

  @IsOptional()
  @Transform(trimmed)
  @IsString()
  @IsNotEmpty()
  @MaxLength(HIGHLIGHT_STYLE_NAME_MAX_LENGTH)
  name?: string;

  @IsOptional()
  @IsObject()
  definition?: Record<string, unknown>;

  @IsOptional()
  @IsInt()
  @Min(1)
  baseVersion?: number;
}

/** Optional new name (the client sends it in the user's language) and a retry-safe client id. */
export class DuplicateHighlightDto {
  @IsOptional()
  @Transform(trimmed)
  @IsString()
  @IsNotEmpty()
  @MaxLength(HIGHLIGHT_STYLE_NAME_MAX_LENGTH)
  name?: string;

  @IsOptional()
  @IsUUID()
  clientId?: string;
}

export class ReorderHighlightPalettesDto {
  @IsArray()
  @ArrayMaxSize(200)
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(1, { each: true })
  paletteIds!: number[];
}

/** A palette file, read and checked by readHighlightPaletteFile in the service. */
export class ImportHighlightPaletteDto {
  @IsObject()
  file!: Record<string, unknown>;

  @IsOptional()
  @IsUUID()
  clientId?: string;
}

export class ReorderHighlightStylesDto {
  @IsInt()
  @Min(1)
  paletteId!: number;

  @IsArray()
  @ArrayMaxSize(500)
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(1, { each: true })
  styleIds!: number[];
}
