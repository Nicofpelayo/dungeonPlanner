export type DungeonId = string;
export type NodeId = string;
export type EdgeId = string;
export type GroupId = string;
export type FeatureId = string;
export type DescriptionId = string;
export type PatrolId = string;

export type ConnectionDirection = 'one-way' | 'two-way';
export type ConnectionKind = 'passage' | 'doorway' | 'stairs' | 'teleport' | 'secret';

export interface Point {
  x: number;
  y: number;
}

export interface RoomNode {
  id: NodeId;
  name: string;
  position: Point;
  groupIds: GroupId[];
}

export interface ConnectionEdge {
  id: EdgeId;
  sourceNodeId: NodeId;
  targetNodeId: NodeId;
  direction: ConnectionDirection;
  kind: ConnectionKind;
  name?: string;
}

export interface RoomGroup {
  id: GroupId;
  name: string;
  color?: string;
}

export interface StructureLayer {
  nodes: RoomNode[];
  edges: ConnectionEdge[];
  groups: RoomGroup[];
}

export interface DungeonLayers {
  structure: StructureLayer;
  features: FeatureLayer;
  descriptions: DescriptionLayer;
  enemies: EnemyLayer;
}

export interface EnemyCompositionEntry { id: string; enemyName: string; quantity: number; }
export interface EnemyPatrol { id: PatrolId; name: string; color: string; visible: boolean; composition: EnemyCompositionEntry[]; route: NodeId[]; speedPattern: Array<0 | 1 | 2 | 3>; notes?: string; }
export interface EnemyLayer { patrols: EnemyPatrol[]; }

export type DescriptionTarget = { kind: 'dungeon' } | { kind: 'node'; nodeId: NodeId } | { kind: 'edge'; edgeId: EdgeId } | { kind: 'group'; groupId: GroupId } | { kind: 'feature'; featureId: FeatureId };
export interface ObjectDescription { id: DescriptionId; target: DescriptionTarget; markdown: string; imageUrl?: string; }
export interface DescriptionLayer { entries: ObjectDescription[]; }

export type FeatureKind = 'trap' | 'key' | 'door' | 'treasure';
export type FeaturePlacement = { kind: 'node'; nodeId: NodeId } | { kind: 'edge'; edgeId: EdgeId };
export type TreasurePlacement = { kind: 'treasure'; treasureId: FeatureId };
export type PatrolPlacement = { kind: 'patrol'; patrolId: PatrolId };

export interface FeatureBase { id: FeatureId; name: string; notes?: string; }
export interface Trap extends FeatureBase {
  kind: 'trap';
  placement: FeaturePlacement | TreasurePlacement;
  trapType: 'magical' | 'physical';
  trigger: string;
  effect: string;
  disarmDc: number | null;
  detectionDc: number | null;
}
export interface Key extends FeatureBase {
  kind: 'key';
  placement: { kind: 'node'; nodeId: NodeId } | TreasurePlacement | PatrolPlacement;
  lockLabel: string;
}
export interface LockableFeature extends FeatureBase {
  lockLabel: string | null;
  lockpickDc: number | null;
  hitPoints: number | null;
  armorClass: number | null;
}
export interface Door extends LockableFeature { kind: 'door'; placement: { kind: 'edge'; edgeId: EdgeId }; lockLabel: string; }
export interface Treasure extends LockableFeature { kind: 'treasure'; placement: { kind: 'node'; nodeId: NodeId }; treasure: string; }
export type DungeonFeature = Trap | Key | Door | Treasure;
export interface FeatureLayer { items: DungeonFeature[]; }

export interface Dungeon {
  schemaVersion: 1;
  id: DungeonId;
  name: string;
  createdAt: string;
  updatedAt: string;
  layers: DungeonLayers;
}

export interface ConnectionOptions {
  direction: ConnectionDirection;
  kind: ConnectionKind;
}

export const connectionKinds: ReadonlyArray<{ value: ConnectionKind; label: string }> = [
  { value: 'passage', label: 'Pasadizo' },
  { value: 'doorway', label: 'Acceso' },
  { value: 'stairs', label: 'Escalera' },
  { value: 'teleport', label: 'Teletransporte' },
  { value: 'secret', label: 'Pasaje secreto' },
];

export const defaultConnectionOptions: ConnectionOptions = {
  direction: 'two-way',
  kind: 'passage',
};
