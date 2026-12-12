import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseIntPipe, Patch, Post, Put, Query, Res } from '@nestjs/common';
import type { FastifyReply } from 'fastify';

import type { StudyNoteLinks } from '@bookorbit/types';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { RequestUser } from '../../common/types/request-user';
import {
  CreateStudyNoteDto,
  CreateStudyNotebookDto,
  CreateStudyTagDto,
  StudyListQueryDto,
  StudyNoteListQueryDto,
  StudyNoteTargetDto,
  MergeStudyTagDto,
  NotebookEntriesQueryDto,
  NotebookExportQueryDto,
  NoteFeedQueryDto,
  ReorderIdsDto,
  SetStudyNoteLinksDto,
  UpdateStudyNoteDto,
  UpdateStudyNotebookDto,
} from './dto/study-notes.dto';
import { StudyNoteTagsService } from './study-note-tags.service';
import { StudyNotebooksService } from './study-notebooks.service';
import { StudyNotesFeedService } from './study-notes-feed.service';
import { StudyNotesService } from './study-notes.service';

/** Standalone notes. Owner-only; deletes go to a restorable trash. */
@Controller('notes')
export class StudyNotesController {
  constructor(
    private readonly notes: StudyNotesService,
    private readonly feedService: StudyNotesFeedService,
  ) {}

  /** The Notes page: highlights with notes and standalone notes together, searchable and filtered. */
  @Get('feed')
  feed(@CurrentUser() user: RequestUser, @Query() query: NoteFeedQueryDto) {
    return this.feedService.feed(user, query);
  }

  @Get('feed/facets')
  facets(@CurrentUser() user: RequestUser) {
    return this.feedService.facets(user);
  }

  @Get()
  list(@CurrentUser() user: RequestUser, @Query() query: StudyNoteListQueryDto) {
    return this.notes.list(user, query);
  }

  @Post()
  create(@CurrentUser() user: RequestUser, @Body() dto: CreateStudyNoteDto) {
    return this.notes.create(user, dto);
  }

  @Get(':id')
  get(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: RequestUser) {
    return this.notes.get(id, user);
  }

  @Patch(':id')
  update(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: RequestUser, @Body() dto: UpdateStudyNoteDto) {
    return this.notes.update(id, user, dto);
  }

  @Delete(':id')
  remove(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: RequestUser) {
    return this.notes.setDeleted(id, user, true);
  }

  @Post(':id/restore')
  restore(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: RequestUser) {
    return this.notes.setDeleted(id, user, false);
  }
}

/** Notebooks (distinct from BookOrbit's app-only library-wide "notebook"). */
@Controller('notebooks')
export class StudyNotebooksController {
  constructor(
    private readonly notebooks: StudyNotebooksService,
    private readonly notes: StudyNotesService,
    private readonly feedService: StudyNotesFeedService,
  ) {}

  @Get(':id/export')
  async exportFile(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: RequestUser,
    @Query() query: NotebookExportQueryDto,
    @Res() reply: FastifyReply,
  ) {
    const file = await this.feedService.exportNotebook(id, user, query.format);
    return reply.header('Content-Type', file.contentType).header('Content-Disposition', `attachment; filename="${file.filename}"`).send(file.content);
  }

  @Get()
  list(@CurrentUser() user: RequestUser, @Query() query: StudyListQueryDto) {
    return this.notebooks.list(user, query);
  }

  @Post()
  create(@CurrentUser() user: RequestUser, @Body() dto: CreateStudyNotebookDto) {
    return this.notebooks.create(user, dto);
  }

  @Post('reorder')
  @HttpCode(HttpStatus.NO_CONTENT)
  reorder(@CurrentUser() user: RequestUser, @Body() dto: ReorderIdsDto) {
    return this.notebooks.reorder(user, dto.ids);
  }

  @Get(':id')
  get(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: RequestUser) {
    return this.notebooks.get(id, user);
  }

  @Patch(':id')
  update(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: RequestUser, @Body() dto: UpdateStudyNotebookDto) {
    return this.notebooks.update(id, user, dto);
  }

  @Delete(':id')
  remove(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: RequestUser) {
    return this.notebooks.setDeleted(id, user, true);
  }

  @Post(':id/restore')
  restore(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: RequestUser) {
    return this.notebooks.setDeleted(id, user, false);
  }

  @Get(':id/entries')
  entries(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: RequestUser, @Query() query: NotebookEntriesQueryDto) {
    return this.notebooks.entries(id, user, query);
  }

  @Post(':id/entries')
  @HttpCode(HttpStatus.NO_CONTENT)
  async addEntry(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: RequestUser, @Body() dto: StudyNoteTargetDto) {
    await this.notebooks.addEntry(id, user, await this.notes.resolveTarget(user, dto));
  }

  @Post(':id/entries/reorder')
  @HttpCode(HttpStatus.NO_CONTENT)
  reorderEntries(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: RequestUser, @Body() dto: ReorderIdsDto) {
    return this.notebooks.reorderEntries(id, user, dto.ids);
  }

  @Delete(':id/entries/:entryId')
  @HttpCode(HttpStatus.NO_CONTENT)
  removeEntry(@Param('id', ParseIntPipe) id: number, @Param('entryId', ParseIntPipe) entryId: number, @CurrentUser() user: RequestUser) {
    return this.notebooks.removeEntry(id, entryId, user);
  }
}

/** The user's tags for highlights and notes. */
@Controller('note-tags')
export class StudyNoteTagsController {
  constructor(private readonly tags: StudyNoteTagsService) {}

  @Get()
  list(@CurrentUser() user: RequestUser) {
    return this.tags.list(user);
  }

  @Post()
  create(@CurrentUser() user: RequestUser, @Body() dto: CreateStudyTagDto) {
    return this.tags.create(user, dto.name);
  }

  @Patch(':id')
  rename(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: RequestUser, @Body() dto: CreateStudyTagDto) {
    return this.tags.rename(id, user, dto.name);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: RequestUser) {
    return this.tags.remove(id, user);
  }

  @Post(':id/merge')
  merge(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: RequestUser, @Body() dto: MergeStudyTagDto) {
    return this.tags.merge(id, user, dto.intoTagId);
  }
}

/** The notebooks and tags of one highlight or standalone note, read and set together. */
@Controller('note-links')
export class StudyNoteLinksController {
  constructor(
    private readonly notes: StudyNotesService,
    private readonly notebooks: StudyNotebooksService,
    private readonly tags: StudyNoteTagsService,
  ) {}

  @Get()
  async get(@CurrentUser() user: RequestUser, @Query() query: StudyNoteTargetDto): Promise<StudyNoteLinks> {
    const target = await this.notes.resolveTarget(user, query);
    const [notebookIds, tags] = await Promise.all([this.notebooks.notebookIdsFor(user, target), this.tags.tagsFor(user, target)]);
    return { notebookIds, tags };
  }

  @Put()
  async set(@CurrentUser() user: RequestUser, @Body() dto: SetStudyNoteLinksDto): Promise<StudyNoteLinks> {
    const target = await this.notes.resolveTarget(user, dto);
    if (dto.notebookIds !== undefined) await this.notebooks.setMembership(user, target, dto.notebookIds);
    if (dto.tags !== undefined) await this.tags.setTags(user, target, dto.tags);
    const [notebookIds, tags] = await Promise.all([this.notebooks.notebookIdsFor(user, target), this.tags.tagsFor(user, target)]);
    return { notebookIds, tags };
  }
}
