import { Module } from '@nestjs/common';

import { HighlightPaletteController, HighlightStyleController } from './highlight-style.controller';
import { HighlightStyleRepository } from './highlight-style.repository';
import { HighlightStyleService } from './highlight-style.service';

@Module({
  controllers: [HighlightPaletteController, HighlightStyleController],
  providers: [HighlightStyleService, HighlightStyleRepository],
  exports: [HighlightStyleService],
})
export class HighlightStyleModule {}
