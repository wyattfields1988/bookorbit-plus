/**
 * Where to centre a pop-up of the given width so it stays fully on screen: at x when there is room,
 * nudged inward near an edge, and in the middle when it is as wide as the screen. A width of 0 (not
 * measured yet) leaves x unchanged.
 */
export function clampToViewport(x: number, width: number, viewport: number, margin = 8): number {
  if (width === 0) return x
  if (viewport - 2 * margin <= width) return viewport / 2
  const half = width / 2
  return Math.min(Math.max(x, half + margin), viewport - half - margin)
}

/**
 * The top edge for a pop-up of the given height next to a selection spanning anchorTop to
 * anchorBottom: above it when it fits, otherwise below, and when neither side has room, on the
 * roomier side kept inside the screen (it may then overlap the selection, which cannot be avoided).
 */
export function placeVertically(anchorTop: number, anchorBottom: number, height: number, viewport: number, margin = 8, gap = 10): number {
  const spaceAbove = anchorTop - gap - margin
  const spaceBelow = viewport - anchorBottom - gap - margin
  if (height <= spaceAbove) return anchorTop - gap - height
  if (height <= spaceBelow) return anchorBottom + gap
  const preferred = spaceAbove >= spaceBelow ? anchorTop - gap - height : anchorBottom + gap
  return Math.min(Math.max(preferred, margin), Math.max(margin, viewport - height - margin))
}
