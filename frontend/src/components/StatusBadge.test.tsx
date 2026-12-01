import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { StatusBadge } from './StatusBadge';

describe('StatusBadge', () => {
  it('renders label and icon without relying on color alone', () => {
    const { container } = render(<StatusBadge tone="crit" label="FAULTED" />);
    expect(screen.getByText('FAULTED')).toBeTruthy();
    expect(container.querySelector('svg')).toBeTruthy();
  });
});
