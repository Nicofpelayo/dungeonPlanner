import type { Dungeon } from '../domain/model';

export function parseDungeonImport(value: unknown): Dungeon {
  if (!value || typeof value !== 'object') throw new Error('El archivo no contiene un dungeon válido.');
  const candidate = value as Partial<Dungeon>;
  if (candidate.schemaVersion !== 1 || typeof candidate.id !== 'string' || typeof candidate.name !== 'string' || !candidate.layers || typeof candidate.layers !== 'object') {
    throw new Error('El archivo no tiene un formato de dungeon compatible.');
  }
  const layers = candidate.layers as Dungeon['layers'];
  if (!layers.structure || !Array.isArray(layers.structure.nodes) || !Array.isArray(layers.structure.edges) || !Array.isArray(layers.structure.groups) || !layers.features || !Array.isArray(layers.features.items) || !layers.descriptions || !Array.isArray(layers.descriptions.entries) || !layers.enemies || !Array.isArray(layers.enemies.patrols)) throw new Error('Faltan capas requeridas en el archivo.');
  const dungeon = candidate as Dungeon;
  const nodes = dungeon.layers.structure.nodes;
  const edges = dungeon.layers.structure.edges;
  const positionIsValid = (position: unknown): position is { x: number; y: number } => Boolean(position && typeof position === 'object' && Number.isFinite((position as { x?: unknown }).x) && Number.isFinite((position as { y?: unknown }).y));
  const incoming = new Map(nodes.map((node) => [node.id, 0]));
  const adjacent = new Map(nodes.map((node) => [node.id, [] as string[]]));
  for (const edge of edges) {
    adjacent.get(edge.sourceNodeId)?.push(edge.targetNodeId);
    adjacent.get(edge.targetNodeId)?.push(edge.sourceNodeId);
    incoming.set(edge.targetNodeId, (incoming.get(edge.targetNodeId) ?? 0) + 1);
  }
  const depth = new Map<string, number>();
  const visit = (start: string) => { const queue = [start]; depth.set(start, depth.get(start) ?? 0); while (queue.length) { const id = queue.shift()!; for (const next of adjacent.get(id) ?? []) if (!depth.has(next)) { depth.set(next, (depth.get(id) ?? 0) + 1); queue.push(next); } } };
  nodes.filter((node) => incoming.get(node.id) === 0).forEach((node) => visit(node.id));
  nodes.forEach((node) => { if (!depth.has(node.id)) visit(node.id); });
  const rowAtDepth = new Map<number, number>();
  const normalizedNodes = nodes.map((node) => {
    if (positionIsValid(node.position)) return node;
    const column = depth.get(node.id) ?? 0;
    const row = rowAtDepth.get(column) ?? 0;
    rowAtDepth.set(column, row + 1);
    return { ...node, position: { x: 120 + column * 220, y: 100 + row * 140 } };
  });
  return { ...dungeon, layers: { ...dungeon.layers, structure: { ...dungeon.layers.structure, nodes: normalizedNodes } } };
}

export function downloadDungeon(dungeon: Dungeon): void {
  const blob = new Blob([JSON.stringify(dungeon, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url; link.download = `${dungeon.name.trim() || 'dungeon'}.json`; link.click();
  URL.revokeObjectURL(url);
}
