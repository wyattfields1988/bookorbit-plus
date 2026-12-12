import { planCollectionMove, type CollectionMemberPosition } from './collection-move.utils';

// Gappy, non-sequential positions on purpose: bigserial values in a real collection rarely start at 1.
const MEMBERS: CollectionMemberPosition[] = [
  { bookId: 1, position: 10 },
  { bookId: 2, position: 14 },
  { bookId: 3, position: 15 },
  { bookId: 4, position: 30 },
  { bookId: 5, position: 31 },
];

function applyPlan(members: readonly CollectionMemberPosition[], changes: readonly CollectionMemberPosition[]): number[] {
  const positionByBook = new Map(members.map((member) => [member.bookId, member.position]));
  for (const change of changes) positionByBook.set(change.bookId, change.position);
  return [...positionByBook.entries()].sort((a, b) => a[1] - b[1]).map(([bookId]) => bookId);
}

describe('planCollectionMove', () => {
  it.each([
    ['to the top', 4, 1, [4, 1, 2, 3, 5]],
    ['to the end', 2, null, [1, 3, 4, 5, 2]],
    ['one place earlier', 3, 2, [1, 3, 2, 4, 5]],
    ['one place later', 2, 4, [1, 3, 2, 4, 5]],
    ['from the end to the middle', 5, 3, [1, 2, 5, 3, 4]],
  ] as const)('moves a book %s', (_label, bookId, beforeBookId, expectedOrder) => {
    const plan = planCollectionMove(MEMBERS, bookId, beforeBookId);

    expect(plan.outcome).toBe('moved');
    if (plan.outcome !== 'moved') return;
    expect(applyPlan(MEMBERS, plan.changes)).toEqual(expectedOrder);
  });

  it('only rewrites rows inside the moved span and reuses their existing positions', () => {
    const plan = planCollectionMove(MEMBERS, 4, 2);

    expect(plan).toEqual({
      outcome: 'moved',
      changes: [
        { bookId: 4, position: 14 },
        { bookId: 2, position: 15 },
        { bookId: 3, position: 30 },
      ],
    });
  });

  it.each([
    ['moving a book before itself', 3, 3],
    ['moving the last book to the end', 5, null],
    ['moving a book before the book already after it', 2, 3],
  ] as const)('changes nothing when %s', (_label, bookId, beforeBookId) => {
    expect(planCollectionMove(MEMBERS, bookId, beforeBookId)).toEqual({ outcome: 'moved', changes: [] });
  });

  it('refuses a book that is not in the collection', () => {
    expect(planCollectionMove(MEMBERS, 99, null)).toEqual({ outcome: 'not-member' });
  });

  it('refuses a target that is not in the collection', () => {
    expect(planCollectionMove(MEMBERS, 2, 99)).toEqual({ outcome: 'not-member' });
  });

  it('refuses any move in an empty collection', () => {
    expect(planCollectionMove([], 1, null)).toEqual({ outcome: 'not-member' });
  });
});
