import { Page } from "@playwright/test";
import { LoginLocators } from "./locator";

export class LoginPage {
  constructor(private readonly page: Page) {
    this.page = page;
  }

  async goto(): Promise<void> {
    await this.page.goto("/login");
  }

  async fillUsernameOrEmail(username: string): Promise<void> {
    await this.page.fill(LoginLocators.usernameOrEmailInput, username);
  }

  async fillPassword(password: string): Promise<void> {
    await this.page.fill(LoginLocators.passwordInput, password);
  }

  async clickLogin(): Promise<void> {
    await this.page.click(LoginLocators.loginButton);
  }

  async clearUsernameOrEmail(): Promise<void> {
    await this.page.fill(LoginLocators.usernameOrEmailInput, "");
  }

  async login(username: string, password: string) {
    await this.fillUsernameOrEmail(username);
    await this.fillPassword(password);
    await this.clickLogin();
    await this.page.context().storageState({
      path: './storage/admin.json'
    });
  }
}