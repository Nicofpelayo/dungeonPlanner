import { describe, expect, it } from 'vitest';
import { getClosestConnectionHandles } from './connectionLayout';

describe('conectores automáticos de aristas', () => {
  it.each([
    [{ x: 0, y: 0 }, { x: 300, y: 10 }, { sourceHandle: 'right', targetHandle: 'left' }],
    [{ x: 300, y: 0 }, { x: 0, y: 10 }, { sourceHandle: 'left', targetHandle: 'right' }],
    [{ x: 0, y: 0 }, { x: 10, y: 300 }, { sourceHandle: 'bottom', targetHandle: 'top' }],
    [{ x: 0, y: 300 }, { x: 10, y: 0 }, { sourceHandle: 'top', targetHandle: 'bottom' }],
  ])('elige el lado más cercano para %o → %o', (source, target, expected) => {
    expect(getClosestConnectionHandles(source, target)).toEqual(expected);
  });
});
