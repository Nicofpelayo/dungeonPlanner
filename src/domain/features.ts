import type { DungeonFeature, FeatureKind, FeaturePlacement } from './model';
import { createId } from './structure';

export function createFeature(kind: FeatureKind, placement: FeaturePlacement): DungeonFeature {
  const id = createId();
  if (kind === 'trap') {
    return { id, kind, name: 'Trampa nueva', placement, trapType: 'physical', trigger: '', effect: '', disarmDc: null, detectionDc: null };
  }
  if (kind === 'key') {
    if (placement.kind !== 'node') throw new Error('Una llave no puede ubicarse en una conexión.');
    return { id, kind, name: 'Llave nueva', placement, lockLabel: `cerradura-${id.slice(0, 6)}` };
  }
  if (kind === 'door') {
    if (placement.kind !== 'edge') throw new Error('Una puerta debe ubicarse en una conexión.');
    return { id, kind, name: 'Puerta nueva', placement, lockLabel: `cerradura-${id.slice(0, 6)}`, lockpickDc: null, hitPoints: null, armorClass: null };
  }
  if (placement.kind !== 'node') throw new Error('Un tesoro debe ubicarse en una sala.');
  return { id, kind, name: 'Tesoro nuevo', placement, lockLabel: null, lockpickDc: null, hitPoints: null, armorClass: null, treasure: '' };
}
