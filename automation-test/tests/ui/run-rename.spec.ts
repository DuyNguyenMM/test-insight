import { expect } from '@playwright/test';
import { test } from '../../fixtures/test.fixture';

test.describe('Test run rename', () => {
  test(
    'User can update test run display name from run detail',
    { tag: ['@regression', '@runs_3_001'] },
    async ({ page, runsPage, runDetailPage }) => {
      const newName = `Renamed run ${Date.now()}`;

      await test.step('Open test runs list', async () => {
        await runsPage.goto();
        await expect(runsPage.runsHeading).toBeVisible();
      });

      await test.step('Open first run from the list', async () => {
        await runsPage.openFirstRunFromList();
        await expect(page).toHaveURL(/\/runs\/[^/]+$/);
      });

      await test.step('Rename run and save', async () => {
        await runDetailPage.openRename();
        await runDetailPage.fillRunName(newName);
        await runDetailPage.saveRunName();
      });

      await test.step('Verify heading shows new name', async () => {
        await runDetailPage.expectHeadingContains(newName);
      });
    },
  );
});
