# Dungeon Planner — guía para agentes

Este repositorio contiene una webapp para **planear** dungeons de juegos de rol. No
implementa una mesa virtual, combate ni ejecución de reglas de un sistema.

## Fuente de verdad

Lee estos documentos antes de cambiar comportamiento o modelo de datos:

- [Producto](.agents/product.md): alcance y reglas funcionales.
- [Arquitectura](.agents/architecture.md): límites y modelo de dominio inicial.
- [UX del editor](.agents/ux.md): interacciones y accesibilidad.
- [Decisiones](.agents/decisions.md): decisiones ya tomadas y su contexto.

Si una decisión cambia, actualiza el documento correspondiente y añade una entrada
concisa a `.agents/decisions.md` en el mismo cambio.

## Principios de implementación

- Usar TypeScript estricto. Evitar `any` y conversiones de tipo sin validación.
- El dominio no debe depender de React, React Flow, IndexedDB ni componentes UI.
- Mantener IDs estables y referencias explícitas; no almacenar objetos duplicados
  dentro de otros objetos del dominio.
- Validar los datos importados y las invariantes de dominio en una frontera definida.
- Priorizar una experiencia de editor fluida: no recalcular el dungeon completo en
  cada movimiento de nodo.
- No incorporar backend, cuentas ni colaboración en tiempo real salvo una decisión
  explícita de producto.

## Calidad

- Añadir o ajustar pruebas cuando cambien reglas de dominio, validaciones o
  interacciones críticas.
- Antes de entregar, ejecutar las comprobaciones disponibles de formato, tipos,
  pruebas y build. Informar con claridad las que no se pudieron ejecutar.
- Mantener componentes pequeños y nombrar las acciones desde el punto de vista del
  usuario (`addRoom`, `connectRooms`, `assignTrap`), no desde detalles de UI.

## Alcance de los cambios

- No modificar archivos no relacionados ni eliminar datos del usuario.
- No convertir una suposición funcional en comportamiento permanente: documentarla
  como decisión pendiente o pedir precisión si modifica materialmente el producto.
