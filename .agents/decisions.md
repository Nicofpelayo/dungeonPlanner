# Registro de decisiones

Las decisiones se escriben de forma breve. Una decisión reemplazada se conserva y
se enlaza con la nueva entrada.

## 2026-08-08 — SPA local primero

**Decisión:** construir el MVP como una SPA sin backend, autenticación ni
colaboración en tiempo real.

**Motivo:** el riesgo principal es validar el flujo del editor de grafos. Reducir
infraestructura acelera esa validación y permite persistir localmente.

**Consecuencia:** la persistencia debe quedar detrás de un repositorio y el modelo
debe ser serializable, para incorporar sincronización después.

## 2026-08-08 — Un grafo y capas referenciales

**Decisión:** salas y conexiones forman un único grafo. Obstáculos, descripciones y
enemigos referencian sus IDs; no son grafos paralelos.

**Motivo:** evita duplicación y mantiene consistentes navegación, filtros y rutas.

## 2026-08-08 — Dominio independiente del editor visual

**Decisión:** React Flow será un adaptador de renderizado e interacción, no el
formato persistido.

**Motivo:** facilita pruebas, importación/exportación, migraciones y una eventual
interfaz distinta.

## 2026-08-08 — Capas tipadas y conexiones explícitas

**Decisión:** `Dungeon` contiene cuatro secciones tipadas (`structure`, `features`,
`descriptions`, `enemies`), no una colección genérica de capas. La estructura tiene
salas, grupos y conexiones con dirección (`one-way` o `two-way`) y tipo de acceso.

**Motivo:** cada capa posee invariantes distintas; una forma genérica reduciría la
seguridad de tipos y complicaría las validaciones. La dirección explícita permite
validar rutas de patrulla correctamente.

**Consecuencia:** el estado de visualización de capas será una preferencia temporal
del editor. Se permiten conexiones paralelas, por lo que una arista siempre se
identifica por su propio ID y no solo por sus extremos.

## 2026-08-10 — Optimización de layout persistente

**Decisión:** la optimización automática actualiza las posiciones de las salas del
dungeon y se guarda localmente.

**Motivo:** permite conservar una distribución legible después de recargar y
compartirla al exportar el JSON.

**Consecuencia:** ejecutar la optimización reemplaza las posiciones manuales de las
salas; la acción se guarda en IndexedDB y se incluye en la exportación.

## 2026-08-10 — Historial de edición por sesión

**Decisión:** el editor conserva hasta 50 estados anteriores y permite deshacer y
rehacer acciones significativas durante la sesión actual. El historial no se
persiste entre recargas.

**Motivo:** ofrece recuperación de errores frecuente sin aumentar el almacenamiento
local ni serializar estados transitorios del editor.

**Consecuencia:** crear, editar, eliminar, importar, mover una sala y optimizar el
layout generan entradas reversibles; pan, zoom, selección, filtros y visibilidad no.
Deshacer y rehacer guardan el estado resultante en IndexedDB.

## 2026-08-08 — Nodo de sala mínimo y trampa descriptiva

**Decisión:** una sala contiene por ahora solo identificador, nombre, posición y
grupos. Su descripción pertenece exclusivamente a la capa de descripciones. Una
trampa es física o mágica y registra disparador, efecto, DC de desarmado, DC de
detección y descripción.

**Motivo:** separar la descripción evita duplicar el contenido de una sala. El
modelo de trampa captura toda la información de planificación solicitada sin atarlo
a un sistema de rol concreto.

**Consecuencia:** las DC admiten `null` si una acción no aplica. El disparador y el
efecto se mantienen como texto libre hasta que se justifique un catálogo de tipos.

## 2026-08-08 — Puertas y llaves vinculadas por label

**Decisión:** puertas y llaves comparten un `lockLabel` obligatorio. Una llave es
compatible con una puerta cuando sus labels son iguales. Una puerta define DC para
abrir con herramientas, puntos de golpe y clase de armadura; cada valor puede ser
`null` si esa acción no es posible.

**Motivo:** un label es comprensible al planificar y evita añadir relaciones o
catálogos complejos antes de necesitarlos.

**Consecuencia:** la comparación es exacta en esta primera versión. La interfaz
debe mostrar qué puertas coinciden con una llave y viceversa.

## 2026-08-08 — Tesoros bloqueables y trampas asociables

**Decisión:** un tesoro es un objeto bloqueable con los mismos datos de apertura y
rotura que una puerta, ubicado exclusivamente en una sala y con un campo de botín
de texto libre. Las trampas pueden referenciar una sala, conexión o tesoro; varias
trampas pueden referenciar el mismo tesoro.

**Motivo:** una caja, cofre o escondite se planifica como un punto de interés de
una sala, pero comparte la mecánica de cerradura con una puerta. La asociación por
referencia permite añadir trampas múltiples sin duplicar el tesoro.

**Consecuencia:** una llave compatible puede abrir tanto puertas como tesoros. Al
eliminar un tesoro se deben resolver sus trampas dependientes, sin dejar referencias
colgantes.

## 2026-08-08 — Enemigos modelados como patrullas

**Decisión:** la capa de enemigos contiene patrullas. Cada patrulla tiene una lista
ordenada de composición (`enemyName`, `quantity`), una ruta cerrada de nodos y una
secuencia cíclica de velocidades de 0 a 3 tramos por turno.

**Motivo:** la lista de composición conserva el orden de presentación y admite
atributos futuros por tipo de enemigo; una ruta ordenada y cerrada expresa por sí
misma el movimiento repetible sin implementar una simulación.

**Consecuencia:** en el turno `n` se avanza el valor situado en
`speedPattern[n % speedPattern.length]`. La validación debe comprobar dirección de
conexiones y continuidad en cada tramo de la ruta.

## 2026-08-08 — Descripciones universales y externas

**Decisión:** cada entidad no relacionada con enemigos puede tener una única
descripción Markdown y una `imageUrl` externa opcional. Las patrullas y sus
componentes no admiten descripción.

**Motivo:** centralizar descripciones evita duplicación y permite documentar los
elementos del dungeon sin gestionar archivos de imagen.

**Consecuencia:** la descripción referencia su objetivo; debe borrarse al eliminar
ese objetivo y se valida que ningún objetivo tenga más de una. La descripción
requerida de una trampa se representa por esta misma entidad, no se duplica como
campo dentro de la trampa.

## 2026-08-08 — Borrado en cascada confirmado y patrullas persistentes

**Decisión:** borrar un objeto elimina transitivamente su contenido y descripciones
dependientes solo tras una confirmación informada. Las patrullas afectadas por el
borrado se conservan y se marcan como inválidas si su ruta deja de ser transitable.

**Motivo:** evita datos colgantes sin ocultar el impacto de una acción destructiva
ni eliminar trabajo de planificación de una patrulla.

**Consecuencia:** se necesita un cálculo previo de impacto para la confirmación y
una validación derivada de rutas tras cada cambio estructural.

## 2026-08-08 — Ubicación de llaves y tesoros sin cerradura

**Decisión:** las llaves solo se ubican en salas, tesoros o patrullas. Los tesoros
pueden no tener cerradura mediante `lockLabel: null`; en ese caso tampoco admiten
DC de ganzuado. Los grupos admiten estar vacíos pero no comparten nombre.

**Motivo:** las ubicaciones reflejan dónde puede obtenerse una llave y un tesoro
abierto no necesita una llave asociada.

## 2026-08-08 — Primer incremento: editor estructural local

**Decisión:** el primer código implementa exclusivamente la capa de estructura:
salas, conexiones y grupos, renderizados con React Flow y persistidos localmente con
Dexie. Las demás capas permanecen modeladas en la arquitectura, pero todavía no se
editan desde la interfaz.

**Motivo:** permite validar primero el flujo central de crear, mover y conectar
salas sin mezclar la complejidad de obstáculos, descripciones y patrullas.

**Consecuencia:** borrar una sala confirma y elimina sus conexiones estructurales.
El cálculo completo de contenido afectado y de patrullas inválidas se incorporará al
añadir las capas que los utilizan.

## 2026-08-08 — Conexión única por par de salas

**Decisión:** no se permiten conexiones paralelas entre las mismas dos salas, aun
si se intenta crearlas en el orden inverso. Un nuevo gesto con igual tipo de
dirección no hace cambios; con un tipo distinto actualiza la conexión existente.

**Motivo:** el editor inicial favorece un grafo legible y una relación inequívoca
entre dos salas.

**Consecuencia:** esta decisión reemplaza la aceptación previa de conexiones
paralelas. Al actualizar la dirección, también se actualiza el tipo de acceso de la
conexión existente.

## 2026-08-10 — Despliegue estático con Vercel

**Decisión:** publicar la SPA desde Vercel, conectado al repositorio GitHub, con
cabeceras de seguridad declaradas en `vercel.json`.

**Motivo:** mantiene el proyecto sin backend y ofrece HTTPS, despliegues automáticos
y una política de contenido explícita para los datos locales e importados.

**Consecuencia:** el sitio no sincroniza dungeons entre personas; las imágenes
externas de descripciones se restringen a orígenes HTTPS por la CSP.
