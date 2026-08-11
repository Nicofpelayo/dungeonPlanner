# Dungeon Planner

Webapp local para planificar dungeons de juegos de rol. Permite diseñar el grafo de
salas, conexiones, elementos, descripciones y patrullas de enemigos.

## Ejecutar el proyecto

Requiere Node.js 20 o superior.

```bash
npm install
npm run dev
```

Abrir la URL indicada por Vite, normalmente `http://localhost:5173`.

Comandos disponibles:

```bash
npm run lint
npm test
npm run build
```

Los dungeons se guardan localmente en IndexedDB. La barra superior permite
exportarlos a JSON e importar un JSON compatible.

## Despliegue público

El repositorio está preparado para desplegarse en Vercel. En Vercel, elegir
**Add New → Project**, importar el repositorio de GitHub y conservar:

- Framework preset: `Vite`
- Build command: `npm run build`
- Output directory: `dist`

Al hacer clic en **Deploy**, Vercel publicará una URL HTTPS. Los `push` a `main`
actualizarán automáticamente el sitio. `vercel.json` añade una política de contenido
y cabeceras que impiden iframes, tipos MIME ambiguos y permisos no necesarios. Las
imágenes de las descripciones deben usar HTTPS.

La aplicación no tiene backend: los dungeons siguen siendo privados de cada
navegador en IndexedDB y no se comparten al publicar la web.

## Capacidades actuales

- Salas movibles, grupos y conexiones de uno o dos sentidos.
- Tipos de conexión: pasadizo, acceso, escalera, teletransporte y pasaje secreto.
- Trampas, llaves, puertas y tesoros, con formularios de atributos.
- Iconos y filtros de visibilidad por tipo de elemento.
- Descripciones Markdown e imagen externa opcional para salas, conexiones y
  elementos.
- Patrullas con composición, color, visibilidad, circuito, velocidad y rutas que
  pueden ignorar una dirección con confirmación explícita.
- Importación y exportación de JSON.

## JSON para IA generativa

Una IA puede generar un dungeon directamente como JSON e importarlo desde la
aplicación. Los IDs pueden ser strings arbitrarios; lo importante es que toda
referencia apunte a un ID existente dentro del mismo archivo.

El importador exige `schemaVersion: 1`, `id`, `name` y las cuatro capas. Conserva
los IDs y posiciones provistos. Si una sala no tiene `position`, asigna una posición
automática basada en la conectividad del grafo.

### Reglas de referencias

- `edge.sourceNodeId` y `edge.targetNodeId` deben apuntar a salas existentes.
- `groupIds` debe contener IDs de grupos existentes.
- Las ubicaciones de elementos deben apuntar a la clase correcta de objeto.
- Las rutas de patrulla contienen IDs de salas, en el orden del recorrido.
- `lockLabel` vincula llaves con puertas o tesoros. Una llave funciona cuando el
  label coincide exactamente.

### Plantilla mínima válida

```json
{
  "schemaVersion": 1,
  "id": "dungeon-demo",
  "name": "La cripta de ceniza",
  "createdAt": "2026-08-08T00:00:00.000Z",
  "updatedAt": "2026-08-08T00:00:00.000Z",
  "layers": {
    "structure": {
      "nodes": [
        { "id": "entrada", "name": "Entrada", "groupIds": [] },
        { "id": "cripta", "name": "Cripta central", "groupIds": ["nivel-1"] }
      ],
      "edges": [
        {
          "id": "entrada-cripta",
          "sourceNodeId": "entrada",
          "targetNodeId": "cripta",
          "direction": "two-way",
          "kind": "passage"
        }
      ],
      "groups": [{ "id": "nivel-1", "name": "Nivel 1" }]
    },
    "features": { "items": [] },
    "descriptions": { "entries": [] },
    "enemies": { "patrols": [] }
  }
}
```

Las posiciones opcionales usan este formato:

```json
"position": { "x": 240, "y": 160 }
```

### Elementos

Todos tienen `id`, `kind`, `name` y `placement`.

```json
{
  "id": "trampa-1",
  "kind": "trap",
  "name": "Dardos ocultos",
  "placement": { "kind": "edge", "edgeId": "entrada-cripta" },
  "trapType": "physical",
  "trigger": "Abrir la puerta",
  "effect": "Dardos envenenados",
  "disarmDc": 14,
  "detectionDc": 13
}
```

Puertas usan ubicación `edge` y requieren `lockLabel`, `lockpickDc`, `hitPoints` y
`armorClass`. Tesoros usan ubicación `node`, pueden tener `lockLabel: null` y
añaden el campo `treasure`. Llaves usan un `lockLabel` y pueden ubicarse en una sala,
tesoro o patrulla.

### Descripciones

Las descripciones se almacenan separadas del objeto:

```json
{
  "id": "desc-entrada",
  "target": { "kind": "node", "nodeId": "entrada" },
  "markdown": "## Entrada\nUna escalera húmeda desciende a la oscuridad.",
  "imageUrl": "https://example.com/entrada.jpg"
}
```

Los destinos permitidos son `dungeon`, `node`, `edge`, `group` y `feature`.

### Patrullas

```json
{
  "id": "patrulla-guardias",
  "name": "Guardias de la cripta",
  "color": "#dc2626",
  "visible": true,
  "composition": [
    { "id": "esqueleto", "enemyName": "Esqueleto", "quantity": 2 }
  ],
  "route": ["entrada", "cripta", "entrada"],
  "speedPattern": [1, 2]
}
```

La ruta debe comenzar y terminar en la misma sala para estar cerrada. El patrón de
velocidad se repite: `[1, 2]` significa avanzar un tramo, luego dos, y repetir.

## Arquitectura

- React + TypeScript + Vite.
- React Flow para el canvas de grafos.
- Zustand para estado de edición.
- Dexie / IndexedDB para persistencia local.
- Dominio y decisiones de producto en [AGENTS.md](AGENTS.md) y `.agents/`.
