# Producto: Dungeon Planner

## Propósito

Permitir a una persona diseñar y consultar la estructura y el contenido de un
dungeon para una partida de rol. La aplicación es una herramienta de planificación,
no un VTT ni un motor de reglas.

## Alcance del MVP

Un dungeon tiene nombre y cuatro capas de contenido tipadas. Su grafo de salas y
conexiones se visualiza en un canvas. El usuario puede crear, renombrar, mover,
agrupar, conectar y eliminar salas. Las conexiones pueden ser de un solo sentido o
de dos sentidos. El editor muestra las capas apiladas y permite mostrarlas u
ocultarlas de manera independiente.

1. **Estructura:** salas (nodos), conexiones (aristas) y grupos organizativos. Una
   conexión puede ser pasadizo, acceso, escalera, teletransporte o pasaje secreto.
2. **Obstáculos:** trampas, llaves, puertas y tesoros. Las puertas se ubican en
   conexiones; los tesoros, en salas; y las trampas, en una sala, conexión o
   tesoro. Puede haber varias trampas asociadas al mismo tesoro.
   Cada trampa declara si es mágica o física, su disparador, efecto, DC de
   desarmado y DC de detección; su descripción Markdown es obligatoria. Una llave abre una puerta si ambas
   comparten el mismo label; también puede abrir un tesoro. Puertas y tesoros
   pueden tener DC de ganzuado, HP y AC; un tesoro además contiene una descripción
   de su botín.
3. **Descripción:** una única descripción Markdown por objeto, con URL de imagen
   opcional. Puede asociarse al dungeon, salas, conexiones, grupos y elementos, pero
   no a patrullas ni a su composición. Al consultar una sala se muestra además un
   resumen de sus vecinas y de los obstáculos pertinentes.
4. **Enemigos:** patrullas con una composición de enemigos, una ruta cerrada y un
   patrón cíclico de velocidades entre cero y tres nodos por turno. La ruta es una
   secuencia ordenada que determina cómo avanza la patrulla en cada turno.

## Fuera de alcance por ahora

- Jugar combates, tirar dados o aplicar reglas de un sistema.
- Gestión de personajes jugadores o fichas de monstruos normalizadas.
- Edición colaborativa, usuarios, permisos o sincronización en la nube.
- Generación procedural de dungeons.
- Mapas tácticos, grillas, iluminación o fog of war.

## Reglas funcionales iniciales

- Cada sala tiene un nombre editable y puede pertenecer a cero o más grupos
  organizativos.
- Los grupos pueden estar vacíos, pero sus nombres son únicos dentro del dungeon.
- Una conexión une dos salas; si es dirigida, solo permite tránsito desde `source`
  hacia `target` para las validaciones que respeten dirección.
- Una puerta se ubica en una conexión; un tesoro, en una sala; una trampa, en una
  sala, conexión o tesoro; y una llave, en una sala, tesoro o patrulla.
- La descripción se consulta al seleccionar cualquier objeto que la tenga. Su
  imagen es una URL externa opcional y no un archivo gestionado por la aplicación.
- Una patrulla posee una ruta no vacía, cerrada y transitable: empieza y termina en
  la misma sala y cada salto debe corresponder a una conexión existente.
- Los grupos sirven para buscar y filtrar; no alteran la conectividad física del
  dungeon.

## Criterios de éxito del primer incremento

- Crear un dungeon y recuperar su estado al recargar el navegador.
- Dibujar y reorganizar salas y conexiones con comodidad.
- Mostrar u ocultar capas sin modificar datos.
- Detectar y explicar rutas de patrulla inválidas antes de guardarlas.
- Advertir y pedir confirmación antes de borrar un objeto con contenido; al aceptar,
  borrar transitivamente los elementos y descripciones dependientes.
- Exportar e importar un dungeon en un formato versionado cuando la persistencia
  local esté lista.
