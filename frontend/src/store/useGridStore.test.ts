import { describe, expect, it } from 'vitest';
import { useGridStore } from './useGridStore';

describe('useGridStore', () => {
  it('toggles reducedMotion and updates role', () => {
    const initial = useGridStore.getState().reducedMotion;
    useGridStore.getState().toggleReducedMotion();
    expect(useGridStore.getState().reducedMotion).toBe(!initial);

    useGridStore.getState().setRole('admin');
    expect(useGridStore.getState().role).toBe('admin');
  });
});
