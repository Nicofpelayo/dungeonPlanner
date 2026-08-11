import { create } from 'zustand';
import type { ConnectionOptions, DescriptionTarget, Dungeon, DungeonFeature, EnemyPatrol, FeatureKind, FeaturePlacement, ObjectDescription, Point } from '../domain/model';
import { createFeature } from '../domain/features';
import { createPatrol } from '../domain/patrols';
import { addOrUpdateConnection, createId, createRoom, findAvailableRoomPosition, reverseConnection } from '../domain/structure';
import { loadOrCreateDungeon, saveDungeon } from '../data/dungeonRepository';

const historyLimit = 50;

interface DungeonState {
  dungeon: Dungeon | null;
  isLoading: boolean;
  error: string | null;
  past: Dungeon[];
  future: Dungeon[];
  canUndo: boolean;
  canRedo: boolean;
  load: () => Promise<void>;
  undo: () => void;
  redo: () => void;
  addRoom: (name: string, preferredPosition?: Point) => void;
  renameDungeon: (name: string) => void;
  renameRoom: (roomId: string, name: string) => void;
  moveRoom: (roomId: string, position: Point) => void;
  moveRooms: (positions: Record<string, Point>) => void;
  removeRoom: (roomId: string) => void;
  addConnection: (sourceNodeId: string, targetNodeId: string, options: ConnectionOptions) => void;
  updateConnection: (edgeId: string, options: ConnectionOptions) => void;
  reverseConnection: (edgeId: string) => void;
  removeConnection: (edgeId: string) => void;
  addGroup: (name: string) => void;
  removeGroup: (groupId: string) => void;
  toggleRoomGroup: (roomId: string, groupId: string) => void;
  addFeature: (kind: FeatureKind, placement: FeaturePlacement) => DungeonFeature | undefined;
  updateFeature: (feature: DungeonFeature) => void;
  removeFeature: (featureId: string) => void;
  upsertDescription: (target: DescriptionTarget, markdown: string, imageUrl?: string) => void;
  addPatrol: () => EnemyPatrol | undefined;
  updatePatrol: (patrol: EnemyPatrol) => void;
  removePatrol: (patrolId: string) => void;
  replaceDungeon: (dungeon: Dungeon) => Promise<void>;
}

function withTimestamp(dungeon: Dungeon): Dungeon {
  return { ...dungeon, updatedAt: new Date().toISOString() };
}

type StoreSet = (partial: Partial<DungeonState> | ((state: DungeonState) => Partial<DungeonState>)) => void;

function persist(set: StoreSet, dungeon: Dungeon): Promise<void> {
  set((state) => {
    const past = state.dungeon ? [...state.past, state.dungeon].slice(-historyLimit) : state.past;
    return { dungeon, error: null, past, future: [], canUndo: past.length > 0, canRedo: false };
  });
  return saveDungeon(dungeon).catch(() => {
    set({ error: 'No se pudo guardar el dungeon localmente.' });
  });
}

export const useDungeonStore = create<DungeonState>((set, get) => ({
  dungeon: null,
  isLoading: true,
  error: null,
  past: [],
  future: [],
  canUndo: false,
  canRedo: false,

  load: async () => {
    set({ isLoading: true, error: null });
    try {
      set({ dungeon: await loadOrCreateDungeon(), isLoading: false, past: [], future: [], canUndo: false, canRedo: false });
    } catch {
      set({ isLoading: false, error: 'No se pudo abrir el almacenamiento local.' });
    }
  },

  undo: () => {
    const { dungeon, past, future } = get();
    const previous = past.at(-1);
    if (!dungeon || !previous) return;
    const nextPast = past.slice(0, -1);
    const nextFuture = [dungeon, ...future].slice(0, historyLimit);
    set({ dungeon: previous, past: nextPast, future: nextFuture, canUndo: nextPast.length > 0, canRedo: true, error: null });
    void saveDungeon(previous).catch(() => set({ error: 'No se pudo guardar el dungeon localmente.' }));
  },

  redo: () => {
    const { dungeon, past, future } = get();
    const next = future[0];
    if (!dungeon || !next) return;
    const nextPast = [...past, dungeon].slice(-historyLimit);
    const nextFuture = future.slice(1);
    set({ dungeon: next, past: nextPast, future: nextFuture, canUndo: true, canRedo: nextFuture.length > 0, error: null });
    void saveDungeon(next).catch(() => set({ error: 'No se pudo guardar el dungeon localmente.' }));
  },

  addRoom: (name, preferredPosition) => {
    const dungeon = get().dungeon;
    if (!dungeon) return;
    const position = findAvailableRoomPosition(preferredPosition ?? { x: 0, y: 0 }, dungeon.layers.structure.nodes);
    const next = withTimestamp({
      ...dungeon,
      layers: {
        ...dungeon.layers,
        structure: { ...dungeon.layers.structure, nodes: [...dungeon.layers.structure.nodes, createRoom(name, position)] },
      },
    });
    persist(set, next);
  },

  renameDungeon: (name) => {
    const dungeon = get().dungeon;
    const nextName = name.trim();
    if (!dungeon || !nextName) return;
    persist(set, withTimestamp({ ...dungeon, name: nextName }));
  },

  renameRoom: (roomId, name) => {
    const dungeon = get().dungeon;
    const nextName = name.trim();
    if (!dungeon || !nextName) return;
    const next = withTimestamp({
      ...dungeon,
      layers: {
        ...dungeon.layers,
        structure: {
          ...dungeon.layers.structure,
          nodes: dungeon.layers.structure.nodes.map((node) => node.id === roomId ? { ...node, name: nextName } : node),
        },
      },
    });
    persist(set, next);
  },

  moveRoom: (roomId, position) => {
    const dungeon = get().dungeon;
    if (!dungeon) return;
    const next = withTimestamp({
      ...dungeon,
      layers: {
        ...dungeon.layers,
        structure: {
          ...dungeon.layers.structure,
          nodes: dungeon.layers.structure.nodes.map((node) => node.id === roomId ? { ...node, position } : node),
        },
      },
    });
    persist(set, next);
  },

  moveRooms: (positions) => {
    const dungeon = get().dungeon;
    if (!dungeon) return;
    const next = withTimestamp({
      ...dungeon,
      layers: {
        ...dungeon.layers,
        structure: {
          ...dungeon.layers.structure,
          nodes: dungeon.layers.structure.nodes.map((node) => positions[node.id] ? { ...node, position: positions[node.id] } : node),
        },
      },
    });
    persist(set, next);
  },

  removeRoom: (roomId) => {
    const dungeon = get().dungeon;
    if (!dungeon) return;
    const next = withTimestamp({
      ...dungeon,
      layers: {
        ...dungeon.layers,
        structure: {
          ...dungeon.layers.structure,
          nodes: dungeon.layers.structure.nodes.filter((node) => node.id !== roomId),
          edges: dungeon.layers.structure.edges.filter((edge) => edge.sourceNodeId !== roomId && edge.targetNodeId !== roomId),
        },
      },
    });
    persist(set, next);
  },

  addConnection: (sourceNodeId, targetNodeId, options) => {
    const dungeon = get().dungeon;
    if (!dungeon || sourceNodeId === targetNodeId) return;
    const structure = addOrUpdateConnection(dungeon.layers.structure, sourceNodeId, targetNodeId, options);
    if (structure === dungeon.layers.structure) return;
    const next = withTimestamp({
      ...dungeon,
      layers: {
        ...dungeon.layers,
        structure,
      },
    });
    persist(set, next);
  },

  updateConnection: (edgeId, options) => {
    const dungeon = get().dungeon;
    if (!dungeon) return;
    const next = withTimestamp({
      ...dungeon,
      layers: {
        ...dungeon.layers,
        structure: {
          ...dungeon.layers.structure,
          edges: dungeon.layers.structure.edges.map((edge) => edge.id === edgeId ? { ...edge, ...options } : edge),
        },
      },
    });
    persist(set, next);
  },

  reverseConnection: (edgeId) => {
    const dungeon = get().dungeon;
    if (!dungeon) return;
    const next = withTimestamp({
      ...dungeon,
      layers: {
        ...dungeon.layers,
        structure: {
          ...dungeon.layers.structure,
          edges: dungeon.layers.structure.edges.map((edge) => edge.id === edgeId ? reverseConnection(edge) : edge),
        },
      },
    });
    persist(set, next);
  },

  removeConnection: (edgeId) => {
    const dungeon = get().dungeon;
    if (!dungeon) return;
    const next = withTimestamp({
      ...dungeon,
      layers: {
        ...dungeon.layers,
        structure: { ...dungeon.layers.structure, edges: dungeon.layers.structure.edges.filter((edge) => edge.id !== edgeId) },
      },
    });
    persist(set, next);
  },

  addGroup: (name) => {
    const dungeon = get().dungeon;
    const groupName = name.trim();
    if (!dungeon || !groupName) return;
    if (dungeon.layers.structure.groups.some((group) => group.name.localeCompare(groupName, undefined, { sensitivity: 'accent' }) === 0)) {
      set({ error: 'Ya existe un grupo con ese nombre.' });
      return;
    }
    const next = withTimestamp({
      ...dungeon,
      layers: {
        ...dungeon.layers,
        structure: { ...dungeon.layers.structure, groups: [...dungeon.layers.structure.groups, { id: createId(), name: groupName }] },
      },
    });
    persist(set, next);
  },

  removeGroup: (groupId) => {
    const dungeon = get().dungeon;
    if (!dungeon) return;
    persist(set, withTimestamp({ ...dungeon, layers: { ...dungeon.layers, structure: { ...dungeon.layers.structure, groups: dungeon.layers.structure.groups.filter((group) => group.id !== groupId), nodes: dungeon.layers.structure.nodes.map((node) => ({ ...node, groupIds: node.groupIds.filter((id) => id !== groupId) })) } } }));
  },

  toggleRoomGroup: (roomId, groupId) => {
    const dungeon = get().dungeon;
    if (!dungeon) return;
    const next = withTimestamp({
      ...dungeon,
      layers: {
        ...dungeon.layers,
        structure: {
          ...dungeon.layers.structure,
          nodes: dungeon.layers.structure.nodes.map((node) => {
            if (node.id !== roomId) return node;
            const groupIds = node.groupIds.includes(groupId)
              ? node.groupIds.filter((id) => id !== groupId)
              : [...node.groupIds, groupId];
            return { ...node, groupIds };
          }),
        },
      },
    });
    persist(set, next);
  },

  addFeature: (kind, placement) => {
    const dungeon = get().dungeon;
    if (!dungeon) return undefined;
    const feature = createFeature(kind, placement);
    const next = withTimestamp({
      ...dungeon,
      layers: { ...dungeon.layers, features: { items: [...dungeon.layers.features.items, feature] } },
    });
    persist(set, next);
    return feature;
  },

  updateFeature: (feature) => {
    const dungeon = get().dungeon;
    if (!dungeon) return;
    const next = withTimestamp({
      ...dungeon,
      layers: { ...dungeon.layers, features: { items: dungeon.layers.features.items.map((item) => item.id === feature.id ? feature : item) } },
    });
    persist(set, next);
  },

  removeFeature: (featureId) => {
    const dungeon = get().dungeon;
    if (!dungeon) return;
    const next = withTimestamp({
      ...dungeon,
      layers: { ...dungeon.layers, features: { items: dungeon.layers.features.items.filter((item) => item.id !== featureId) } },
    });
    persist(set, next);
  },

  upsertDescription: (target, markdown, imageUrl) => {
    const dungeon = get().dungeon;
    if (!dungeon) return;
    const sameTarget = (entry: ObjectDescription) => JSON.stringify(entry.target) === JSON.stringify(target);
    const existing = dungeon.layers.descriptions.entries.find(sameTarget);
    const entry: ObjectDescription = existing ? { ...existing, markdown, imageUrl: imageUrl || undefined } : { id: createId(), target, markdown, imageUrl: imageUrl || undefined };
    const next = withTimestamp({ ...dungeon, layers: { ...dungeon.layers, descriptions: { entries: existing ? dungeon.layers.descriptions.entries.map((item) => sameTarget(item) ? entry : item) : [...dungeon.layers.descriptions.entries, entry] } } });
    persist(set, next);
  },

  addPatrol: () => {
    const dungeon = get().dungeon;
    if (!dungeon) return undefined;
    const patrol = createPatrol();
    persist(set, withTimestamp({ ...dungeon, layers: { ...dungeon.layers, enemies: { patrols: [...dungeon.layers.enemies.patrols, patrol] } } }));
    return patrol;
  },
  updatePatrol: (patrol) => {
    const dungeon = get().dungeon;
    if (!dungeon) return;
    persist(set, withTimestamp({ ...dungeon, layers: { ...dungeon.layers, enemies: { patrols: dungeon.layers.enemies.patrols.map((item) => item.id === patrol.id ? patrol : item) } } }));
  },
  removePatrol: (patrolId) => { const dungeon = get().dungeon; if (dungeon) persist(set, withTimestamp({ ...dungeon, layers: { ...dungeon.layers, enemies: { patrols: dungeon.layers.enemies.patrols.filter((item) => item.id !== patrolId) } } })); },
  replaceDungeon: (dungeon) => persist(set, withTimestamp(dungeon)),
}));
