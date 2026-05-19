import { test as base } from '@playwright/test';
import { logTestContext } from '../utils/test-logger';
import { LoginPage } from '../pages/login/page';
import { HomePage } from '../pages/home/page';
import { RunsPage } from '../pages/runs/page';
import { WorkspacePage } from '../pages/workspace/page';
import { RunDetailPage } from '../pages/run-detail/page';

type AppFixtures = {
  homePage: HomePage;
  loginPage: LoginPage;
  runsPage: RunsPage;
  workspacePage: WorkspacePage;
  runDetailPage: RunDetailPage;
};

export const test = base.extend<AppFixtures>({
  page: async ({ page }, use) => {
    await page.goto('/');
    await use(page);
  },
  homePage: async ({ page }, use, testInfo) => {
    logTestContext(testInfo, 'Initializing HomePage fixture.');
    await use(new HomePage(page));
  },
  loginPage: async ({ page }, use, testInfo) => {
    logTestContext(testInfo, 'Initializing LoginPage fixture.');
    await use(new LoginPage(page));
  },
  runsPage: async ({ page }, use, testInfo) => {
    logTestContext(testInfo, 'Initializing RunsPage fixture.');
    await use(new RunsPage(page));
  },
  workspacePage: async ({ page }, use, testInfo) => {
    logTestContext(testInfo, 'Initializing WorkspacePage fixture.');
    await use(new WorkspacePage(page));
  },
  runDetailPage: async ({ page }, use, testInfo) => {
    logTestContext(testInfo, 'Initializing RunDetailPage fixture.');
    await use(new RunDetailPage(page));
  },
});

export { expect } from '@playwright/test';
