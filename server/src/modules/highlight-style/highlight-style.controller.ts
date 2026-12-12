import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseIntPipe, Patch, Post, Query } from '@nestjs/common';

import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { RequestUser } from '../../common/types/request-user';
import {
  CreateHighlightPaletteDto,
  CreateHighlightStyleDto,
  DuplicateHighlightDto,
  ImportHighlightPaletteDto,
  ListHighlightQueryDto,
  ReorderHighlightPalettesDto,
  ReorderHighlightStylesDto,
  UpdateHighlightPaletteDto,
  UpdateHighlightStyleDto,
} from './dto/highlight-style.dto';
import { HighlightStyleService } from './highlight-style.service';

/** Highlight palettes. Owner-only; deletes are soft and restorable. */
@Controller('highlight-palettes')
export class HighlightPaletteController {
  constructor(private readonly service: HighlightStyleService) {}

  @Get()
  list(@CurrentUser() user: RequestUser, @Query() query: ListHighlightQueryDto) {
    return this.service.listPalettes(user, query);
  }

  @Post()
  create(@CurrentUser() user: RequestUser, @Body() dto: CreateHighlightPaletteDto) {
    return this.service.createPalette(user, dto);
  }

  @Post('starter')
  createStarter(@CurrentUser() user: RequestUser) {
    return this.service.createStarterPalette(user);
  }

  @Post('reorder')
  @HttpCode(HttpStatus.NO_CONTENT)
  reorder(@CurrentUser() user: RequestUser, @Body() dto: ReorderHighlightPalettesDto) {
    return this.service.reorderPalettes(user, dto);
  }

  @Post(':id/duplicate')
  duplicate(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: RequestUser, @Body() dto: DuplicateHighlightDto) {
    return this.service.duplicatePalette(id, user, dto);
  }

  @Post('import')
  importFile(@CurrentUser() user: RequestUser, @Body() dto: ImportHighlightPaletteDto) {
    return this.service.importPalette(user, dto);
  }

  @Get(':id/export')
  exportFile(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: RequestUser) {
    return this.service.exportPalette(id, user);
  }

  @Patch(':id')
  update(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: RequestUser, @Body() dto: UpdateHighlightPaletteDto) {
    return this.service.updatePalette(id, user, dto);
  }

  @Delete(':id')
  remove(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: RequestUser) {
    return this.service.setPaletteDeleted(id, user, true);
  }

  @Post(':id/restore')
  restore(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: RequestUser) {
    return this.service.setPaletteDeleted(id, user, false);
  }
}

/** Highlight styles. Owner-only; deletes are soft so highlights keep their look. */
@Controller('highlight-styles')
export class HighlightStyleController {
  constructor(private readonly service: HighlightStyleService) {}

  @Get()
  list(@CurrentUser() user: RequestUser, @Query() query: ListHighlightQueryDto) {
    return this.service.listStyles(user, query);
  }

  @Post()
  create(@CurrentUser() user: RequestUser, @Body() dto: CreateHighlightStyleDto) {
    return this.service.createStyle(user, dto);
  }

  @Get('recent')
  recent(@CurrentUser() user: RequestUser) {
    return this.service.recentStyles(user);
  }

  @Post('reorder')
  @HttpCode(HttpStatus.NO_CONTENT)
  reorder(@CurrentUser() user: RequestUser, @Body() dto: ReorderHighlightStylesDto) {
    return this.service.reorderStyles(user, dto);
  }

  @Post(':id/duplicate')
  duplicate(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: RequestUser, @Body() dto: DuplicateHighlightDto) {
    return this.service.duplicateStyle(id, user, dto);
  }

  @Patch(':id')
  update(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: RequestUser, @Body() dto: UpdateHighlightStyleDto) {
    return this.service.updateStyle(id, user, dto);
  }

  @Delete(':id')
  remove(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: RequestUser) {
    return this.service.setStyleDeleted(id, user, true);
  }

  @Post(':id/restore')
  restore(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: RequestUser) {
    return this.service.setStyleDeleted(id, user, false);
  }
}
