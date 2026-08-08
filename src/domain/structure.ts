import type {
  ConnectionEdge,
  ConnectionOptions,
  Dungeon,
  Point,
  RoomNode,
  StructureLayer,
} from './model';

export function createId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function createDungeon(name = 'Dungeon sin nombre'): Dungeon {
  const now = new Date().toISOString();

  return {
    schemaVersion: 1,
    id: createId(),
    name,
    createdAt: now,
    updatedAt: now,
    layers: {
      structure: { nodes: [], edges: [], groups: [] },
      features: { items: [] },
      descriptions: { entries: [] },
      enemies: { patrols: [] },
    },
  };
}

export function createRoom(name: string, position: Point): RoomNode {
  const trimmedName = name.trim();
  if (!trimmedName) {
    throw new Error('Una sala necesita un nombre.');
  }

  return { id: createId(), name: trimmedName, position, groupIds: [] };
}

export function createConnection(
  sourceNodeId: string,
  targetNodeId: string,
  options: ConnectionOptions,
): ConnectionEdge {
  if (sourceNodeId === targetNodeId) {
    throw new Error('Una conexión no puede unir una sala consigo misma.');
  }

  return { id: createId(), sourceNodeId, targetNodeId, ...options };
}

export function addOrUpdateConnection(
  structure: StructureLayer,
  sourceNodeId: string,
  targetNodeId: string,
  options: ConnectionOptions,
): StructureLayer {
  const existing = structure.edges.find((edge) => (
    (edge.sourceNodeId === sourceNodeId && edge.targetNodeId === targetNodeId)
    || (edge.sourceNodeId === targetNodeId && edge.targetNodeId === sourceNodeId)
  ));

  if (!existing) {
    return { ...structure, edges: [...structure.edges, createConnection(sourceNodeId, targetNodeId, options)] };
  }

  if (existing.direction === options.direction) return structure;

  return {
    ...structure,
    edges: structure.edges.map((edge) => {
      if (edge.id !== existing.id) return edge;
      return {
        ...edge,
        direction: options.direction,
        kind: options.kind,
        ...(options.direction === 'one-way' ? { sourceNodeId, targetNodeId } : {}),
      };
    }),
  };
}

export function findAvailableRoomPosition(preferred: Point, rooms: RoomNode[]): Point {
  const horizontalGap = 160;
  const verticalGap = 110;
  const isFree = (candidate: Point) => rooms.every((room) => (
    Math.abs(room.position.x - candidate.x) > 120 || Math.abs(room.position.y - candidate.y) > 80
  ));

  if (isFree(preferred)) return preferred;

  for (let radius = 1; radius <= 10; radius += 1) {
    for (let column = -radius; column <= radius; column += 1) {
      for (const row of [-radius, radius]) {
        const candidate = { x: preferred.x + column * horizontalGap, y: preferred.y + row * verticalGap };
        if (isFree(candidate)) return candidate;
      }
    }
    for (let row = -radius + 1; row < radius; row += 1) {
      for (const column of [-radius, radius]) {
        const candidate = { x: preferred.x + column * horizontalGap, y: preferred.y + row * verticalGap };
        if (isFree(candidate)) return candidate;
      }
    }
  }

  return { x: preferred.x + horizontalGap * 11, y: preferred.y + verticalGap * 11 };
}

export function reverseConnection(edge: ConnectionEdge): ConnectionEdge {
  return {
    ...edge,
    sourceNodeId: edge.targetNodeId,
    targetNodeId: edge.sourceNodeId,
  };
}

export function validateStructure(structure: StructureLayer): string[] {
  const issues: string[] = [];
  const nodeIds = new Set<string>();
  const edgeIds = new Set<string>();
  const groupIds = new Set<string>();
  const groupNames = new Set<string>();

  for (const node of structure.nodes) {
    if (nodeIds.has(node.id)) issues.push(`La sala "${node.name}" tiene un ID duplicado.`);
    nodeIds.add(node.id);
    if (!node.name.trim()) issues.push('Hay una sala sin nombre.');
  }

  for (const group of structure.groups) {
    if (groupIds.has(group.id)) issues.push(`El grupo "${group.name}" tiene un ID duplicado.`);
    groupIds.add(group.id);
    const normalizedName = group.name.trim().toLocaleLowerCase();
    if (!normalizedName) issues.push('Hay un grupo sin nombre.');
    if (groupNames.has(normalizedName)) issues.push(`El grupo "${group.name}" tiene un nombre duplicado.`);
    groupNames.add(normalizedName);
  }

  for (const node of structure.nodes) {
    for (const groupId of node.groupIds) {
      if (!groupIds.has(groupId)) issues.push(`La sala "${node.name}" referencia un grupo inexistente.`);
    }
  }

  for (const edge of structure.edges) {
    if (edgeIds.has(edge.id)) issues.push('Hay una conexión con ID duplicado.');
    edgeIds.add(edge.id);
    if (edge.sourceNodeId === edge.targetNodeId) issues.push('Hay una conexión de una sala hacia sí misma.');
    if (!nodeIds.has(edge.sourceNodeId) || !nodeIds.has(edge.targetNodeId)) {
      issues.push('Hay una conexión que referencia una sala inexistente.');
    }
  }

  return issues;
}
