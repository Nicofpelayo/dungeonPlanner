# UX del editor

## Estructura de pantalla

- Barra superior: nombre del dungeon, guardado, importar/exportar y deshacer/rehacer.
- Barra inferior fija: herramientas con iconos para crear salas, conexiones,
  obstáculos, patrullas y grupos. Al activar una herramienta, el canvas guía la
  colocación y `Escape` la cancela.
- Panel izquierdo: herramientas de creación y filtros de capas/grupos.
- Centro: canvas infinito con pan, zoom, selección múltiple y ajuste opcional a grilla.
- Panel derecho: inspector contextual de la sala, conexión, obstáculo o grupo de
  enemigos seleccionado.

En pantallas angostas, los paneles laterales se convierten en paneles superpuestos;
el canvas sigue siendo la zona principal.

## Interacciones base

- Arrastrar una sala solo modifica su posición.
- Al crear una sala, aparece en el centro visible del canvas o en una posición libre
  próxima si ese lugar ya está ocupado.
- El botón **Optimizar layout** calcula y guarda una nueva disposición para favorecer la
  cercanía de salas conectadas y repartir sus conexiones entre los lados del nodo.
  Considera el tamaño visual de los bloques y un margen de separación para evitar
  superposiciones. Modifica las posiciones guardadas, exportadas e importadas del
  dungeon.
- Cada sala ofrece un único puerto neutro en cada uno de sus cuatro lados. Cualquier
  puerto puede iniciar o recibir una conexión; su dirección se muestra de forma
  inequívoca cuando corresponde y se puede invertir desde el inspector. La arista
  se dibuja automáticamente entre los lados que queden más próximos según la
  posición relativa de sus dos salas y se actualiza durante el arrastre.
- Seleccionar un objeto con descripción muestra su contenido Markdown e imagen URL
  opcional. Seleccionar una sala muestra además sus vecinas y obstáculos en la sala
  y las conexiones salientes.
- En modo visual, las fichas de sala enlazan fichas independientes de cada objeto.
  Una conexión con puerta cerrada muestra un candado y enlaza la puerta.
- Las capas controlan visibilidad y capacidad de selección, no borran ni alteran
  sus entidades.
- La capa de elementos muestra iconos sobre la sala o conexión que los contiene:
  calavera para trampa, llave, puerta, tesoro y tesoro bloqueado. Puede ocultarse o
  mostrarse sin modificar el dungeon.
- Se pueden seleccionar varios grupos para resaltar las salas que pertenecen a
  cualquiera de ellos y todas sus conexiones incidentes; el resto del grafo queda
  atenuado, no oculto.
- Una ruta de patrulla se edita como una secuencia visible y ordenada sobre el
  grafo; los tramos inválidos se indican antes de permitir guardar. El inspector
  muestra también su composición y patrón cíclico de velocidad en nodos por turno.

## Accesibilidad y feedback

- Todo control importante debe ser alcanzable por teclado y tener nombre accesible.
- No comunicar tipo, estado o dirección únicamente con color.
- Las acciones destructivas requieren una advertencia con los objetos afectados y
  confirmación antes de eliminar contenido en cascada. Las patrullas invalidadas se
  resaltan y no se eliminan automáticamente.
- El autosave muestra estado claro: guardando, guardado o error recuperable.
