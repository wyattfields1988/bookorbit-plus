import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';

import { cleanNoteTagName, normalizeNoteTagName, type StudyNoteTag, type StudyNoteTarget } from '@bookorbit/types';
import type { RequestUser } from '../../common/types/request-user';
import { StudyNotesRepository } from './study-notes.repository';

const TAG_NOT_FOUND = 'Tag not found';

/** The user's own tags for highlights and notes. Names compare case-insensitively. */
@Injectable()
export class StudyNoteTagsService {
  private readonly logger = new Logger(StudyNoteTagsService.name);

  constructor(private readonly repo: StudyNotesRepository) {}

  private cleaned(raw: string): { name: string; normalizedName: string } {
    const name = cleanNoteTagName(raw);
    if (!name) throw new BadRequestException('A tag needs a name');
    return { name, normalizedName: normalizeNoteTagName(name) };
  }

  private async owned(id: number, user: RequestUser) {
    const tag = await this.repo.findTag(id);
    if (!tag || tag.userId !== user.id) throw new NotFoundException(TAG_NOT_FOUND);
    return tag;
  }

  async list(user: RequestUser): Promise<StudyNoteTag[]> {
    const rows = await this.repo.listTags(user.id);
    return rows.map((row) => ({ id: row.id, name: row.name, usageCount: Number(row.usageCount ?? 0) }));
  }

  /** Creating a tag that already exists (in any capitalisation) returns the existing one. */
  async create(user: RequestUser, rawName: string): Promise<StudyNoteTag> {
    const [tag] = await this.repo.ensureTags(user.id, [this.cleaned(rawName)]);
    return { id: tag.id, name: tag.name };
  }

  async rename(id: number, user: RequestUser, rawName: string): Promise<StudyNoteTag> {
    await this.owned(id, user);
    const { name, normalizedName } = this.cleaned(rawName);
    if (await this.repo.tagNameTaken(user.id, normalizedName, id)) {
      throw new ConflictException({ message: 'Another tag already has this name; merge them instead', errorCode: 'TAG_EXISTS' });
    }
    await this.repo.renameTag(id, user.id, name, normalizedName);
    return { id, name };
  }

  async remove(id: number, user: RequestUser): Promise<void> {
    await this.owned(id, user);
    await this.repo.deleteTag(id, user.id);
  }

  async merge(id: number, user: RequestUser, intoTagId: number): Promise<StudyNoteTag> {
    const event = 'study_notes.merge_tag';
    const startedAt = Date.now();
    if (id === intoTagId) throw new BadRequestException('A tag cannot be merged into itself');
    await this.owned(id, user);
    const into = await this.owned(intoTagId, user);
    const moved = await this.repo.mergeTag(user.id, id, intoTagId);
    this.logger.log(
      `[${event}] [end] userId=${user.id} fromTagId=${id} intoTagId=${intoTagId} durationMs=${Date.now() - startedAt} linksMoved=${moved} - tags merged`,
    );
    return { id: into.id, name: into.name };
  }

  tagsFor(user: RequestUser, target: StudyNoteTarget): Promise<StudyNoteTag[]> {
    return this.repo.tagsFor(user.id, target);
  }

  /** Gives the item exactly these tags, creating any that do not exist yet. */
  async setTags(user: RequestUser, target: StudyNoteTarget, names: string[]): Promise<void> {
    const unique = new Map<string, { name: string; normalizedName: string }>();
    for (const raw of names) {
      const name = cleanNoteTagName(raw);
      const normalizedName = normalizeNoteTagName(name);
      if (name && !unique.has(normalizedName)) unique.set(normalizedName, { name, normalizedName });
    }
    const tags = await this.repo.ensureTags(user.id, [...unique.values()]);
    await this.repo.setTags(
      user.id,
      target,
      tags.map((tag) => tag.id),
    );
  }
}
