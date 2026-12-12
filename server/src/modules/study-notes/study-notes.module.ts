import { Module } from '@nestjs/common';

import { AnnotationModule } from '../annotation/annotation.module';
import { BookModule } from '../book/book.module';
import { HighlightStyleModule } from '../highlight-style/highlight-style.module';
import { StudyNoteTagsService } from './study-note-tags.service';
import { StudyNotebooksService } from './study-notebooks.service';
import { StudyNoteLinksController, StudyNotebooksController, StudyNotesController, StudyNoteTagsController } from './study-notes.controller';
import { StudyNotesFeedService } from './study-notes-feed.service';
import { StudyNotesRepository } from './study-notes.repository';
import { StudyNotesService } from './study-notes.service';

@Module({
  imports: [AnnotationModule, BookModule, HighlightStyleModule],
  controllers: [StudyNotesController, StudyNotebooksController, StudyNoteTagsController, StudyNoteLinksController],
  providers: [StudyNotesRepository, StudyNotesService, StudyNotebooksService, StudyNoteTagsService, StudyNotesFeedService],
})
export class StudyNotesModule {}
