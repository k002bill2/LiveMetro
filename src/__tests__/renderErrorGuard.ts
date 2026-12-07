/**
 * Fails a test when React reports an uncaught render error ("An error occurred in the
 * <Component> component") that the test did not consume. Without it the error is only a
 * console warning, so a broken render can pass silently.
 */
const RENDER_ERROR_PATTERN = /An error occurred in the <[^>]+> component/;

// React passes the component name as a %s argument; format it before matching.
const formatMessage = (args: readonly unknown[]): string => {
  const [template, ...rest] = args;
  if (typeof template !== 'string') return '';
  let index = 0;
  return template.replace(/%s/g, () => String(rest[index++] ?? ''));
};

const captured: string[] = [];

type ConsoleMethod = (...args: unknown[]) => void;

export const wrapConsoleMethod = (original: ConsoleMethod): ConsoleMethod => {
  return (...args: unknown[]): void => {
    const message = formatMessage(args);
    if (RENDER_ERROR_PATTERN.test(message)) {
      captured.push(message);
    }
    original(...args);
  };
};

/** Returns and clears the render errors seen since the last call. */
export const takeRenderErrors = (): string[] => captured.splice(0, captured.length);

export const assertNoRenderErrors = (): void => {
  const errors = takeRenderErrors();
  if (errors.length > 0) {
    throw new Error(
      `Uncaught React render error(s) during the test (${errors.length}): ${errors[0]}`,
    );
  }
};
