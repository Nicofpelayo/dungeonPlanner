import type { Point } from './model';

export type ConnectionSide = 'top' | 'right' | 'bottom' | 'left';

export interface ConnectionHandles {
  sourceHandle: ConnectionSide;
  targetHandle: ConnectionSide;
}

/**
 * Elige el par de conectores que mira hacia la otra sala. Las posiciones son las
 * coordenadas del canvas, por lo que no dependen del lado desde el que el usuario
 * haya iniciado el gesto de conexión.
 */
export function getClosestConnectionHandles(source: Point, target: Point): ConnectionHandles {
  const deltaX = target.x - source.x;
  const deltaY = target.y - source.y;

  if (Math.abs(deltaX) >= Math.abs(deltaY)) {
    return deltaX >= 0
      ? { sourceHandle: 'right', targetHandle: 'left' }
      : { sourceHandle: 'left', targetHandle: 'right' };
  }

  return deltaY >= 0
    ? { sourceHandle: 'bottom', targetHandle: 'top' }
    : { sourceHandle: 'top', targetHandle: 'bottom' };
}
