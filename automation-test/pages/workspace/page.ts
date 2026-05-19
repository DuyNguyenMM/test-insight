import { expect, Page } from '@playwright/test';
import { WorkspaceLocators } from './locator';

export class WorkspacePage {
  constructor(private readonly page: Page) {
    this.page = page;
  }

  async verifyWorkspaceSelectionScreenVisible(): Promise<void> {
    await expect(this.page.locator(WorkspaceLocators.chooseWorkspaceHeading)).toBeVisible();
    await expect(this.page.locator(WorkspaceLocators.yourProjectsText)).toBeVisible();
  }

  async verifySignedInAccountVisible(): Promise<void> {
    await expect(this.page.locator(WorkspaceLocators.signedInAccountText)).toBeVisible();
  }

  async selectWorkspaceByName(workspaceName: string): Promise<void> {
    await this.page.getByRole('button', { name: new RegExp(workspaceName, 'i') }).click();
  }

  async selectFirstWorkspace(): Promise<void> {
    await this.page.locator(WorkspaceLocators.workspaceOptionButton).first().click();
  }

  async clickCreateAnotherWorkspace(): Promise<void> {
    await this.page.locator(WorkspaceLocators.createAnotherWorkspaceButton).click();
  }

  async clickSignOutAndUseDifferentLogin(): Promise<void> {
    await this.page.locator(WorkspaceLocators.signOutDifferentLoginButton).click();
  }
}
