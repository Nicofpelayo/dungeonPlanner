import type { ConnectionEdge, Point, RoomNode } from './model';

export type LayoutPositions = Record<string, Point>;

const roomDistance = 290;
const roomWidth = 180;
const roomHeight = 100;
const roomGap = 70;

function distanceVector(from: Point, to: Point): { x: number; y: number; length: number } {
  const x = to.x - from.x;
  const y = to.y - from.y;
  const length = Math.hypot(x, y) || 0.001;
  return { x, y, length };
}

function separateOverlappingRooms(positions: LayoutPositions, roomIds: string[]): void {
  for (let first = 0; first < roomIds.length; first += 1) {
    for (let second = first + 1; second < roomIds.length; second += 1) {
      const firstPosition = positions[roomIds[first]];
      const secondPosition = positions[roomIds[second]];
      const deltaX = secondPosition.x - firstPosition.x;
      const deltaY = secondPosition.y - firstPosition.y;
      const overlapX = roomWidth + roomGap - Math.abs(deltaX);
      const overlapY = roomHeight + roomGap - Math.abs(deltaY);
      if (overlapX <= 0 || overlapY <= 0) continue;

      if (overlapX < overlapY) {
        const shift = overlapX / 2 + 1;
        firstPosition.x -= Math.sign(deltaX || 1) * shift;
        secondPosition.x += Math.sign(deltaX || 1) * shift;
      } else {
        const shift = overlapY / 2 + 1;
        firstPosition.y -= Math.sign(deltaY || 1) * shift;
        secondPosition.y += Math.sign(deltaY || 1) * shift;
      }
    }
  }
}

/** Calculates a temporary, port-aware layout without changing dungeon data. */
export function optimizeRoomLayout(rooms: RoomNode[], edges: ConnectionEdge[]): LayoutPositions {
  if (rooms.length === 0) return {};

  const positions: LayoutPositions = {};
  const neighbors = new Map<string, string[]>();
  const roomIds = rooms.map((room) => room.id).sort();
  const roomIdSet = new Set(roomIds);
  roomIds.forEach((id) => neighbors.set(id, []));
  edges.forEach((edge) => {
    if (!roomIdSet.has(edge.sourceNodeId) || !roomIdSet.has(edge.targetNodeId)) return;
    neighbors.get(edge.sourceNodeId)?.push(edge.targetNodeId);
    neighbors.get(edge.targetNodeId)?.push(edge.sourceNodeId);
  });

  const columns = Math.ceil(Math.sqrt(roomIds.length));
  roomIds.forEach((id, index) => {
    positions[id] = { x: (index % columns) * roomDistance * 1.35, y: Math.floor(index / columns) * roomDistance * 1.2 };
  });

  for (let iteration = 0; iteration < 220; iteration += 1) {
    const forces: LayoutPositions = Object.fromEntries(roomIds.map((id) => [id, { x: 0, y: 0 }]));
    const cooling = 0.9 - iteration * 0.003;
    for (let first = 0; first < roomIds.length; first += 1) for (let second = first + 1; second < roomIds.length; second += 1) {
      const firstId = roomIds[first]; const secondId = roomIds[second]; const vector = distanceVector(positions[firstId], positions[secondId]);
      const strength = 26000 / (vector.length * vector.length); const x = vector.x / vector.length * strength; const y = vector.y / vector.length * strength;
      forces[firstId].x -= x; forces[firstId].y -= y; forces[secondId].x += x; forces[secondId].y += y;
    }
    edges.forEach((edge) => {
      if (!positions[edge.sourceNodeId] || !positions[edge.targetNodeId]) return;
      const vector = distanceVector(positions[edge.sourceNodeId], positions[edge.targetNodeId]); const strength = (vector.length - roomDistance) * 0.055;
      const x = vector.x / vector.length * strength; const y = vector.y / vector.length * strength;
      forces[edge.sourceNodeId].x += x; forces[edge.sourceNodeId].y += y; forces[edge.targetNodeId].x -= x; forces[edge.targetNodeId].y -= y;
    });
    roomIds.forEach((roomId) => {
      const adjacent = neighbors.get(roomId) ?? []; if (adjacent.length < 2) return;
      const ordered = [...adjacent].sort((firstId, secondId) => Math.atan2(positions[firstId].y - positions[roomId].y, positions[firstId].x - positions[roomId].x) - Math.atan2(positions[secondId].y - positions[roomId].y, positions[secondId].x - positions[roomId].x));
      ordered.forEach((neighborId, index) => {
        const desired = { x: Math.cos(Math.PI * 2 * index / ordered.length) * roomDistance, y: Math.sin(Math.PI * 2 * index / ordered.length) * roomDistance };
        const actual = distanceVector(positions[roomId], positions[neighborId]); const x = (desired.x - actual.x) * 0.012; const y = (desired.y - actual.y) * 0.012;
        forces[neighborId].x += x; forces[neighborId].y += y; forces[roomId].x -= x; forces[roomId].y -= y;
      });
    });
    roomIds.forEach((id) => { positions[id] = { x: positions[id].x + Math.max(-18, Math.min(18, forces[id].x)) * cooling, y: positions[id].y + Math.max(-18, Math.min(18, forces[id].y)) * cooling }; });
    separateOverlappingRooms(positions, roomIds);
  }
  const minX = Math.min(...roomIds.map((id) => positions[id].x)); const minY = Math.min(...roomIds.map((id) => positions[id].y));
  roomIds.forEach((id) => { positions[id] = { x: Math.round(positions[id].x - minX), y: Math.round(positions[id].y - minY) }; });
  return positions;
}
