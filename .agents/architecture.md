# Arquitectura y modelo de dominio inicial

## Dirección técnica

La aplicación será una SPA en React + TypeScript construida con Vite. React Flow
renderiza e interactúa con el grafo, pero sus tipos son un adaptador de UI: el
modelo de dominio de este documento no debe importarlo. El estado transitorio del
editor vive en Zustand y los dungeons persistidos localmente en IndexedDB mediante
Dexie. Las validaciones de entrada/salida se implementarán con Zod.

## Límites

```text
dominio puro  ←→  casos de uso/validación  ←→  adaptadores
                                               ├─ React Flow
                                               ├─ Zustand
                                               └─ Dexie / JSON
```

El dominio se serializa como JSON versionado. Los adaptadores no son fuente de
verdad: posiciones, conexiones y contenido se convierten hacia/desde el dominio.

## Borrador de entidades

```ts
type DungeonId = string;
type NodeId = string;
type EdgeId = string;
type GroupId = string;
type FeatureId = string;
type TreasureId = FeatureId;
type PatrolId = string;
type DescriptionId = string;

interface Dungeon {
  schemaVersion: 1;
  id: DungeonId;
  name: string;
  createdAt: string;
  updatedAt: string;
  layers: DungeonLayers;
}

interface DungeonLayers {
  structure: StructureLayer;
  features: FeatureLayer;
  descriptions: DescriptionLayer;
  enemies: EnemyLayer;
}

interface StructureLayer {
  nodes: RoomNode[];
  edges: ConnectionEdge[];
  groups: RoomGroup[];
}

interface RoomNode {
  id: NodeId;
  name: string;
  position: { x: number; y: number };
  groupIds: GroupId[];
}

interface ConnectionEdge {
  id: EdgeId;
  sourceNodeId: NodeId;
  targetNodeId: NodeId;
  direction: 'one-way' | 'two-way';
  kind: ConnectionKind;
  name?: string;
}

type ConnectionKind = 'passage' | 'doorway' | 'stairs' | 'teleport' | 'secret';

interface RoomGroup { id: GroupId; name: string; color?: string; }

type DungeonFeature = Trap | Key | Door | Treasure;
type FeaturePlacement =
  | { kind: 'node'; nodeId: NodeId }
  | { kind: 'edge'; edgeId: EdgeId };

type NodeFeaturePlacement = { kind: 'node'; nodeId: NodeId };
type EdgeFeaturePlacement = { kind: 'edge'; edgeId: EdgeId };
type TreasurePlacement = { kind: 'treasure'; treasureId: TreasureId };
type PatrolPlacement = { kind: 'patrol'; patrolId: PatrolId };
type TrapPlacement = FeaturePlacement | TreasurePlacement;
type KeyPlacement = NodeFeaturePlacement | TreasurePlacement | PatrolPlacement;

interface FeatureBase { id: FeatureId; name: string; notes?: string; }
interface Trap extends FeatureBase {
  kind: 'trap';
  placement: TrapPlacement;
  trapType: 'magical' | 'physical';
  trigger: string;
  effect: string;
  disarmDc: number | null;
  detectionDc: number | null;
}
interface Key extends FeatureBase {
  kind: 'key';
  placement: KeyPlacement;
  lockLabel: string;
}
interface LockableFeature extends FeatureBase {
  lockLabel: string | null;
  lockpickDc: number | null;
  hitPoints: number | null;
  armorClass: number | null;
}
interface Door extends LockableFeature {
  kind: 'door';
  placement: EdgeFeaturePlacement;
  lockLabel: string;
}
interface Treasure extends LockableFeature {
  kind: 'treasure';
  placement: NodeFeaturePlacement;
  treasure: string;
}
interface FeatureLayer { items: DungeonFeature[]; }

type DescriptionTarget =
  | { kind: 'dungeon' }
  | { kind: 'node'; nodeId: NodeId }
  | { kind: 'edge'; edgeId: EdgeId }
  | { kind: 'group'; groupId: GroupId }
  | { kind: 'feature'; featureId: FeatureId };

interface ObjectDescription {
  id: DescriptionId;
  target: DescriptionTarget;
  markdown: string;
  imageUrl?: string;
}
interface DescriptionLayer { entries: ObjectDescription[]; }

interface EnemyPatrol {
  id: PatrolId;
  name: string;
  composition: EnemyCompositionEntry[];
  route: NodeId[];
  speedPattern: Array<0 | 1 | 2 | 3>;
  notes?: string;
}
interface EnemyCompositionEntry {
  enemyName: string;
  quantity: number;
  notes?: string;
}
interface EnemyLayer { patrols: EnemyPatrol[]; }
```

Las capas del modelo son secciones de contenido con tipo propio. No se modelan como
una lista genérica porque sus entidades e invariantes son diferentes. La visibilidad,
bloqueo y orden visual de las capas son estado de interfaz y no se persisten dentro
del dungeon.

Una descripción es un objeto independiente para poder asociarse a cualquier entidad
no relacionada con enemigos. El campo `markdown` contiene texto Markdown y
`imageUrl` es una URL externa opcional: la aplicación no guarda ni gestiona archivos
de imagen.

## Invariantes a implementar

- IDs únicos dentro de su colección y toda referencia apunta a una entidad existente.
- Los grupos tienen nombre no vacío y único dentro del dungeon. Se permiten grupos
  sin salas.
- `sourceNodeId !== targetNodeId` en esta primera versión.
- Una conexión `two-way` se puede recorrer en ambos sentidos; una `one-way`, solo
  de origen a destino.
- Solo puede existir una conexión por par de salas, sin importar su orientación ni
  dirección. Intentar crear otra con el mismo sentido no cambia nada; si el sentido
  solicitado difiere, se actualiza la conexión existente, incluido su tipo de
  acceso.
- Una trampa posee tipo, disparador, efecto y sus DC de desarmado y detección. Una
  DC es un entero positivo o `null` cuando la acción no corresponde (por ejemplo,
  una trampa que no puede desarmarse). Puede situarse en una sala, conexión o
  tesoro; más de una trampa puede referenciar el mismo tesoro.
- Una llave es compatible con una puerta o tesoro cuando su `lockLabel` no vacío
  coincide exactamente. Puertas solo se sitúan en conexiones y tesoros solo en
  salas. `lockpickDc` es un entero positivo o `null` si no se puede abrir con
  herramientas. Para un objeto rompible, `hitPoints` y `armorClass` son ambos
  enteros positivos; para un objeto irrompible, ambos son `null`.
- Un tesoro sin cerradura tiene `lockLabel: null` y también `lockpickDc: null`.
- Hay como máximo una descripción por objetivo. Una descripción puede asociarse al
  dungeon, sala, conexión, grupo o elemento; no a patrullas ni a sus entradas de
  composición. Toda trampa debe tener una descripción asociada en esta capa; en los
  demás objetivos es opcional.
- `EnemyPatrol.composition` no está vacía y cada entrada tiene un nombre no vacío y
  una cantidad entera positiva. Se utiliza una lista, no un diccionario, para
  preservar el orden y permitir atributos futuros por entrada.
- `EnemyPatrol.route` tiene al menos tres elementos, el primero es igual al último y
  cada par consecutivo es transitable. Es la secuencia ordenada de la patrulla: al
  llegar al final vuelve al inicio y continúa por el siguiente turno.
- `EnemyPatrol.speedPattern` no está vacío y contiene solo 0, 1, 2 o 3. Es un
  patrón cíclico: en el turno `n` se avanza `speedPattern[n % speedPattern.length]`
  tramos de la ruta. Un valor 0 deja la patrulla en el nodo actual ese turno.

## Borrado y referencias dependientes

Antes de borrar, el dominio calcula un plan de borrado con todos los elementos
contenidos o dependientes. La interfaz muestra la advertencia y solicita
confirmación; si se rechaza, no se modifica ningún dato. Si se acepta, se borra el
objetivo y su contenido de forma transitiva, incluidas sus descripciones.

Ejemplos de contenido: una conexión contiene puertas y trampas situadas en ella; un
tesoro contiene llaves y trampas situadas en él; una sala contiene tesoros, llaves y
trampas situadas en ella. Al borrar una sala, sus conexiones también se eliminan y
se aplica la misma regla a sus contenidos.

Las patrullas nunca se borran en cascada. Tras cualquier borrado, se validan sus
rutas; las que ya no puedan recorrer cada tramo se devuelven como patrullas
inválidas para resaltarlas en el editor. Este estado es derivado, no se persiste.
- Al borrar una sala se decide explícitamente cómo tratar aristas, ubicaciones y
  rutas dependientes; nunca quedan referencias colgantes.

## Decisiones aún abiertas

- Estrategia de almacenamiento de imágenes grandes y límite de tamaño local.
- Si el historial de deshacer/rehacer es persistente o solo de sesión.
- Si el contenido de `Treasure.treasure` evoluciona a una lista estructurada de
  objetos, cantidades y monedas.
