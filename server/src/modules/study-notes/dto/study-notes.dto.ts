import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';

import {
  STUDY_NOTE_FEED_KINDS,
  STUDY_NOTEBOOK_EXPORT_FORMATS,
  type StudyNoteFeedKind,
  type StudyNotebookExportFormat,
  STUDY_NOTE_BODY_MAX_LENGTH,
  STUDY_NOTE_LINKS_MAX,
  STUDY_NOTE_TAG_MAX_LENGTH,
  STUDY_NOTE_TITLE_MAX_LENGTH,
  STUDY_NOTEBOOK_DESCRIPTION_MAX_LENGTH,
  STUDY_NOTEBOOK_NAME_MAX_LENGTH,
} from '@bookorbit/types';

const trimmed = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const toBoolean = ({ value }: { value: unknown }) => value === true || value === 'true';

export class StudyListQueryDto {
  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  includeDeleted?: boolean;

  @IsOptional()
  @IsDateString()
  updatedSince?: string;
}

export class StudyNoteListQueryDto extends StudyListQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  bookId?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number;
}

export class CreateStudyNoteDto {
  @IsOptional()
  @Transform(trimmed)
  @IsString()
  @MaxLength(STUDY_NOTE_TITLE_MAX_LENGTH)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(STUDY_NOTE_BODY_MAX_LENGTH)
  body?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  bookId?: number;

  @IsOptional()
  @IsUUID()
  clientId?: string;
}

export class UpdateStudyNoteDto {
  @IsOptional()
  @Transform(trimmed)
  @IsString()
  @MaxLength(STUDY_NOTE_TITLE_MAX_LENGTH)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(STUDY_NOTE_BODY_MAX_LENGTH)
  body?: string;

  /** A book id, or null to unlink the note from its book. */
  @IsOptional()
  @ValidateIf((_dto, value) => value !== null)
  @IsInt()
  @Min(1)
  bookId?: number | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  baseVersion?: number;
}

export class CreateStudyNotebookDto {
  @Transform(trimmed)
  @IsString()
  @IsNotEmpty()
  @MaxLength(STUDY_NOTEBOOK_NAME_MAX_LENGTH)
  name!: string;

  @IsOptional()
  @Transform(trimmed)
  @IsString()
  @MaxLength(STUDY_NOTEBOOK_DESCRIPTION_MAX_LENGTH)
  description?: string;

  @IsOptional()
  @IsUUID()
  clientId?: string;
}

export class UpdateStudyNotebookDto {
  @IsOptional()
  @Transform(trimmed)
  @IsString()
  @IsNotEmpty()
  @MaxLength(STUDY_NOTEBOOK_NAME_MAX_LENGTH)
  name?: string;

  @IsOptional()
  @Transform(trimmed)
  @IsString()
  @MaxLength(STUDY_NOTEBOOK_DESCRIPTION_MAX_LENGTH)
  description?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  baseVersion?: number;
}

export class ReorderIdsDto {
  @IsArray()
  @ArrayMaxSize(1000)
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(1, { each: true })
  ids!: number[];
}

export class NotebookEntriesQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number;
}

/** Exactly one of annotationId and noteId; the service checks that. */
export class StudyNoteTargetDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  annotationId?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  noteId?: number;
}

export class SetStudyNoteLinksDto extends StudyNoteTargetDto {
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(STUDY_NOTE_LINKS_MAX)
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(1, { each: true })
  notebookIds?: number[];

  /** Tag names; missing tags are created. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(STUDY_NOTE_LINKS_MAX)
  @IsString({ each: true })
  @MaxLength(STUDY_NOTE_TAG_MAX_LENGTH, { each: true })
  tags?: string[];
}

export class NoteFeedQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  search?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  notebookId?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  tagId?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  bookId?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  authorId?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  styleId?: number;

  @IsOptional()
  @IsIn(STUDY_NOTE_FEED_KINDS)
  kind?: StudyNoteFeedKind;

  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  passageNotFound?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number;
}

export class NotebookExportQueryDto {
  @IsIn(STUDY_NOTEBOOK_EXPORT_FORMATS)
  format!: StudyNotebookExportFormat;
}

export class CreateStudyTagDto {
  @Transform(trimmed)
  @IsString()
  @IsNotEmpty()
  @MaxLength(STUDY_NOTE_TAG_MAX_LENGTH)
  name!: string;
}

export class MergeStudyTagDto {
  @IsInt()
  @Min(1)
  intoTagId!: number;
}
