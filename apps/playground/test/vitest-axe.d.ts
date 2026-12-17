import type { AxeMatchers } from 'vitest-axe';

declare module 'vitest' {
  // Type parameter `T` must match Vitest's `Assertion<T>` for interface merging.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface Assertion<T = unknown> {
    toHaveNoViolations: AxeMatchers['toHaveNoViolations'];
  }

  interface AsymmetricMatchersContaining {
    toHaveNoViolations: AxeMatchers['toHaveNoViolations'];
  }
}
