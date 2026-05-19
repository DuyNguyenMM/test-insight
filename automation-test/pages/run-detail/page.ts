import { expect, type Page } from '@playwright/test';
import { RunDetailLocators } from './locator';

export class RunDetailPage {
  constructor(private readonly page: Page) {
    this.page = page;
  }

  async openRename(): Promise<void> {
    await this.page.locator(RunDetailLocators.renameRunButton).click();
  }

  async fillRunName(name: string): Promise<void> {
    await this.page.locator(RunDetailLocators.runNameInput).fill(name);
  }

  async saveRunName(): Promise<void> {
    await this.page.getByRole('button', { name: 'Save' }).click();
  }

  async expectHeadingContains(text: string): Promise<void> {
    await expect(this.page.getByRole('heading', { level: 1 })).toContainText(text);
  }
}
