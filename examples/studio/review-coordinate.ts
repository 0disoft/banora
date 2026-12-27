import type { Point } from '@0disoft/banora/core';
export function reviewCoordinate(point: Point, height: number) {
  return ('ABCDEFGHJKLMNOPQRSTUVWXYZ'[point.x] ?? String(point.x + 1)) + String(height - point.y);
}
