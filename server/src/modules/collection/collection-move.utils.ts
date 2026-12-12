export interface CollectionMemberPosition {
  bookId: number;
  position: number;
}

export type CollectionMovePlan = { outcome: 'not-member' } | { outcome: 'moved'; changes: CollectionMemberPosition[] };

/**
 * Plans moving one member so it sits directly before `beforeBookId`, or last when that is null.
 * `members` must be in position order. Only the rows between the old and new place change, and they
 * take over the position values already in that span, so books outside it keep their positions and
 * books added later still sort last.
 */
export function planCollectionMove(members: readonly CollectionMemberPosition[], bookId: number, beforeBookId: number | null): CollectionMovePlan {
  const currentOrder = members.map((member) => member.bookId);
  const from = currentOrder.indexOf(bookId);
  if (from === -1) return { outcome: 'not-member' };
  if (beforeBookId !== null && !currentOrder.includes(beforeBookId)) return { outcome: 'not-member' };
  if (beforeBookId === bookId) return { outcome: 'moved', changes: [] };

  const nextOrder = currentOrder.filter((id) => id !== bookId);
  const to = beforeBookId === null ? nextOrder.length : nextOrder.indexOf(beforeBookId);
  nextOrder.splice(to, 0, bookId);

  const changes: CollectionMemberPosition[] = [];
  for (let index = Math.min(from, to); index <= Math.max(from, to); index += 1) {
    const nextBookId = nextOrder[index]!;
    if (nextBookId !== currentOrder[index]) changes.push({ bookId: nextBookId, position: members[index]!.position });
  }
  return { outcome: 'moved', changes };
}
