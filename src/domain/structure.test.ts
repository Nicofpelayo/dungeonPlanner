import { describe, expect, it } from 'vitest';
import type { StructureLayer } from './model';
import { addOrUpdateConnection, createConnection, createRoom, findAvailableRoomPosition, reverseConnection, validateStructure } from './structure';

describe('estructura del dungeon', () => {
  it('requiere un nombre para cada sala', () => {
    expect(() => createRoom('   ', { x: 0, y: 0 })).toThrow('Una sala necesita un nombre.');
  });

  it('rechaza conexiones de una sala hacia sí misma', () => {
    expect(() => createConnection('room-1', 'room-1', { direction: 'two-way', kind: 'passage' }))
      .toThrow('Una conexión no puede unir una sala consigo misma.');
  });

  it('invierte origen y destino sin cambiar los datos de la conexión', () => {
    const edge = createConnection('entrada', 'salida', { direction: 'one-way', kind: 'stairs' });

    expect(reverseConnection(edge)).toMatchObject({
      id: edge.id,
      sourceNodeId: 'salida',
      targetNodeId: 'entrada',
      direction: 'one-way',
      kind: 'stairs',
    });
  });

  it('mantiene una sola conexión por par y actualiza el sentido solicitado', () => {
    const structure: StructureLayer = {
      nodes: [
        { id: 'a', name: 'A', position: { x: 0, y: 0 }, groupIds: [] },
        { id: 'b', name: 'B', position: { x: 200, y: 0 }, groupIds: [] },
      ],
      groups: [],
      edges: [{ id: 'a-b', sourceNodeId: 'a', targetNodeId: 'b', direction: 'two-way', kind: 'passage' }],
    };

    const updated = addOrUpdateConnection(structure, 'b', 'a', { direction: 'one-way', kind: 'stairs' });
    const unchanged = addOrUpdateConnection(updated, 'a', 'b', { direction: 'one-way', kind: 'secret' });

    expect(updated.edges).toEqual([{ id: 'a-b', sourceNodeId: 'b', targetNodeId: 'a', direction: 'one-way', kind: 'stairs' }]);
    expect(unchanged).toBe(updated);
  });

  it('busca una posición cercana cuando el centro ya está ocupado', () => {
    const preferred = { x: 400, y: 300 };
    const rooms = [{ id: 'center', name: 'Centro', position: preferred, groupIds: [] }];

    expect(findAvailableRoomPosition(preferred, rooms)).not.toEqual(preferred);
  });

  it('detecta grupos repetidos y referencias estructurales inválidas', () => {
    const structure: StructureLayer = {
      nodes: [{ id: 'room-1', name: 'Entrada', position: { x: 0, y: 0 }, groupIds: ['missing-group'] }],
      edges: [{ id: 'edge-1', sourceNodeId: 'room-1', targetNodeId: 'missing-room', direction: 'one-way', kind: 'passage' }],
      groups: [
        { id: 'group-1', name: 'Nivel inferior' },
        { id: 'group-2', name: 'nivel inferior' },
      ],
    };

    const issues = validateStructure(structure);

    expect(issues).toContain('El grupo "nivel inferior" tiene un nombre duplicado.');
    expect(issues).toContain('La sala "Entrada" referencia un grupo inexistente.');
    expect(issues).toContain('Hay una conexión que referencia una sala inexistente.');
  });
});
