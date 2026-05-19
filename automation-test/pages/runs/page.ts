import { type Locator, type Page } from '@playwright/test';

export class RunsPage {
  readonly runsHeading: Locator;

  constructor(private readonly page: Page) {
    this.runsHeading = page.getByRole('heading', { name: /test runs/i }).first();
  }

  async goto(): Promise<void> {
    await this.page.goto('/runs');
  }

  /** Opens the first run row (list cards use border-gray-200 + cursor-pointer). */
  async openFirstRunFromList(): Promise<void> {
    await this.page.locator('div.border-gray-200.rounded-xl.cursor-pointer').first().click();
  }
}
