import type { TestInfo } from '@playwright/test';

export function logTestContext(testInfo: TestInfo, message: string): void {
  const line = `[${testInfo.project.name}] [${testInfo.title}] ${message}`;
  testInfo.annotations.push({ type: 'context', description: line });
}
