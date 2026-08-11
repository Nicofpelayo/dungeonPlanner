import { describe, expect, it } from 'vitest';
import { optimizeRoomLayout } from './layout';
import type { RoomNode } from './model';

const rooms: RoomNode[] = [
  { id: 'a', name: 'A', position: { x: 0, y: 0 }, groupIds: [] }, { id: 'b', name: 'B', position: { x: 0, y: 0 }, groupIds: [] }, { id: 'c', name: 'C', position: { x: 0, y: 0 }, groupIds: [] },
];

describe('optimizeRoomLayout', () => {
  it('returns finite, distinct positions for every room', () => {
    const result = optimizeRoomLayout(rooms, [{ id: 'ab', sourceNodeId: 'a', targetNodeId: 'b', direction: 'two-way', kind: 'passage' }, { id: 'bc', sourceNodeId: 'b', targetNodeId: 'c', direction: 'two-way', kind: 'passage' }]);
    expect(Object.keys(result)).toEqual(['a', 'b', 'c']);
    Object.values(result).forEach((position) => expect(Number.isFinite(position.x) && Number.isFinite(position.y)).toBe(true));
    expect(new Set(Object.values(result).map((position) => `${position.x},${position.y}`)).size).toBe(3);
    const positions = Object.values(result);
    for (let first = 0; first < positions.length; first += 1) for (let second = first + 1; second < positions.length; second += 1) {
      const separatedHorizontally = Math.abs(positions[first].x - positions[second].x) >= 250;
      const separatedVertically = Math.abs(positions[first].y - positions[second].y) >= 170;
      expect(separatedHorizontally || separatedVertically).toBe(true);
    }
  });
});
