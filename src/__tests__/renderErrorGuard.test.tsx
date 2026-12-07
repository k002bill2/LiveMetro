import { takeRenderErrors } from '@/__tests__/renderErrorGuard';

describe('renderErrorGuard', () => {
  it('records the React uncaught-render-error warning (name passed as %s) and ignores other warnings', () => {
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
    console.warn('unrelated warning');
    console.warn(
      'An error occurred in the <%s> component.\n\nConsider adding an error boundary to your tree.',
      'LateBoom',
    );
    const errors = takeRenderErrors();
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('An error occurred in the <LateBoom> component');
    expect(takeRenderErrors()).toEqual([]);
  });
});
