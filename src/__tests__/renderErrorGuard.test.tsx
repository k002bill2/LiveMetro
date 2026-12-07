import React, { useEffect, useState } from 'react';
import { render } from '@testing-library/react-native';
import { takeRenderErrors } from '@/__tests__/renderErrorGuard';

const LateBoom = (): React.ReactElement => {
  const [boom, setBoom] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setBoom(true), 0);
    return () => clearTimeout(id);
  }, []);
  if (boom) throw new Error('late render failure');
  return <></>;
};

describe('renderErrorGuard', () => {
  afterEach(() => {
    takeRenderErrors();
  });

  it('captures the error React reports when a mounted component throws on a late async update', async () => {
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const win = (globalThis as { window?: { dispatchEvent?: unknown } }).window;
    const hadDispatch = typeof win?.dispatchEvent === 'function';
    if (win && !hadDispatch) {
      win.dispatchEvent = () => true;
    }

    try {
      render(<LateBoom />);
      await new Promise<void>((resolve) => setTimeout(resolve, 20));
    } finally {
      if (win && !hadDispatch) {
        delete win.dispatchEvent;
      }
    }

    const errors = takeRenderErrors();
    expect(errors.length).toBeGreaterThanOrEqual(1);
    expect(errors[0]).toContain('An error occurred in the <LateBoom> component');
  });

  it('ignores unrelated warnings', () => {
    console.warn('unrelated warning');
    expect(takeRenderErrors()).toEqual([]);
  });
});
