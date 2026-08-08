import Dexie, { type EntityTable } from 'dexie';
import type { Dungeon } from '../domain/model';
import { createDungeon } from '../domain/structure';

const database = new Dexie('dungeon-planner') as Dexie & {
  dungeons: EntityTable<Dungeon, 'id'>;
};

database.version(1).stores({ dungeons: 'id, updatedAt' });

let saveQueue: Promise<unknown> = Promise.resolve();

export async function loadOrCreateDungeon(): Promise<Dungeon> {
  const existing = await database.dungeons.orderBy('updatedAt').last();
  if (existing) return existing;

  const dungeon = createDungeon();
  await database.dungeons.add(dungeon);
  return dungeon;
}

export function saveDungeon(dungeon: Dungeon): Promise<void> {
  saveQueue = saveQueue.then(() => database.dungeons.put(dungeon));
  return saveQueue.then(() => undefined);
}
