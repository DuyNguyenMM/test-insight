import type { FullConfig } from '@playwright/test';
import { getRuntimeEnv } from '../config/env';

async function globalSetup(_config: FullConfig): Promise<void> {
  const { baseUrl } = getRuntimeEnv();
  try {
    new URL(baseUrl);
  } catch {
    throw new Error(`BASE_URL is invalid: "${baseUrl}".`);
  }
}

export default globalSetup;
