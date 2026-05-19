import type { FullConfig } from '@playwright/test';

async function globalTeardown(_config: FullConfig): Promise<void> {
  // Reserved for shared cleanup hooks as framework evolves.
}

export default globalTeardown;
