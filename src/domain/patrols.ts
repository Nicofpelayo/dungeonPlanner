import type { EnemyPatrol } from './model';
import { createId } from './structure';

export function createPatrol(): EnemyPatrol {
  return { id: createId(), name: 'Patrulla nueva', color: '#fb7185', visible: true, composition: [], route: [], speedPattern: [1] };
}
