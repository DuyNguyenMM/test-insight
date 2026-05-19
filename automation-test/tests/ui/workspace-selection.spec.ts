import { expect } from '@playwright/test';
import { test } from '../../fixtures/test.fixture';

test.describe('Workspace selection', { tag: ['@workspace'] }, () => {

  test(
    'Workspace selection screen is displayed after successful login',
    { tag: ['@smoke', '@login', '@workspace_2_001'] },
    async ({ workspacePage }) => {
      await test.step('Verify workspace selection screen UI', async () => {
        await workspacePage.verifyWorkspaceSelectionScreenVisible();
      });
    },
  );

  test(
    'Signed-in account information is visible on workspace selection screen',
    { tag: ['@smoke', '@login', '@workspace_2_002'] },
    async ({ workspacePage }) => {
      await test.step('Verify signed-in account section is visible', async () => {
        await workspacePage.verifySignedInAccountVisible();
      });
    },
  );

  test(
    'User can select a workspace and continue to dashboard',
    { tag: ['@smoke', '@login', '@workspace_2_003'] },
    async ({ workspacePage, page }) => {
      await test.step('Select first workspace in the list', async () => {
        await workspacePage.selectFirstWorkspace();
      });

      await test.step('Verify user is redirected from workspace selection page', async () => {
        await expect(page).not.toHaveURL(/\/select-project$/);
      });
    },
  );

  test(
    'User can click create another workspace action',
    { tag: ['@regression', '@login', '@workspace_2_004'] },
    async ({ workspacePage, page }) => {
      await test.step('Click create another workspace button', async () => {
        await workspacePage.clickCreateAnotherWorkspace();
      });

      await test.step('Verify create-workspace flow is opened', async () => {
        await expect(page).not.toHaveURL(/\/select-project$/);
      });
    },
  );

  test(
    'User can sign out and use different login from workspace selection screen',
    { tag: ['@regression', '@login', '@workspace_2_005'] },
    async ({ workspacePage, page }) => {
      await test.step('Click sign out and use different login button', async () => {
        await workspacePage.clickSignOutAndUseDifferentLogin();
      });

      await test.step('Verify user is redirected to login page', async () => {
        await expect(page).toHaveURL(/\/login$/);
      });
    },
  );
});
