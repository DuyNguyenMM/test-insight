import { type Locator, type Page } from '@playwright/test';

class TopNavComponent {
  readonly testRunsLink: Locator;

  constructor(private readonly page: Page) {
    this.testRunsLink = page.getByRole('link', { name: /test runs/i });
  }

  async openTestRuns(): Promise<void> {
    await this.testRunsLink.click();
  }
}

export class HomePage {
  readonly topNav: TopNavComponent;
  readonly brandText: Locator;
  readonly appRoot: Locator;

  constructor(private readonly page: Page) {
    this.topNav = new TopNavComponent(page);
    this.brandText = page.getByText('Test Insight').first();
    this.appRoot = page.getByRole('main').first();
  }

  async goto(): Promise<void> {
    await this.page.goto('/');
  }
}
