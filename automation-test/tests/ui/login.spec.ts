import { expect } from '@playwright/test';
import { test } from '../../fixtures/test.fixture';

test.describe('Login page regression', { tag: ['@login'] }, () => {
  test(
    'User can sign in with valid credentials',
    { tag: ['@smoke', '@login_1_001'] },
    async ({ loginPage, page }) => {
      // Test data: username=duy-nguyen, password=password
      await test.step('Login with valid credentials', async () => {
        await loginPage.login('duy-nguyen', 'password');
      });

      await test.step('Verify user is redirected away from login page', async () => {
        await expect(page).not.toHaveURL(/\/login$/);
      });
    },
  );

  test(
    'User cannot sign in with invalid password',
    { tag: ['@smoke', '@login_1_002'] },
    async ({ loginPage, page }) => {
      // Test data: username=duy-nguyen, password=WrongPassword123!
      await test.step('Attempt login with invalid password', async () => {
        await loginPage.login('duy-nguyen', 'WrongPassword123!');
      });

      await test.step('Verify user remains on login page', async () => {
        await expect(page).toHaveURL(/\/login$/);
      });
    },
  );

  test(
    'Required validation appears when username is empty',
    { tag: ['@smoke', '@login_1_003'] },
    async ({ loginPage, page }) => {
      // Test data: username="", password="password"
      await test.step('Submit form with empty username and valid password', async () => {
        await loginPage.fillUsernameOrEmail('');
        await loginPage.fillPassword('password');
        await loginPage.clickLogin();
      });

      const usernameValidity = await test.step('Read native validation state of username field', async () => {
        return await page.locator('#login-username').evaluate((input) => {
          const element = input as HTMLInputElement;
          return {
            valid: element.checkValidity(),
            message: element.validationMessage,
          };
        });
      });

      await test.step('Verify username field is invalid with message', async () => {
        expect(usernameValidity.valid).toBe(false);
        expect(usernameValidity.message.length).toBeGreaterThan(0);
      });
    },
  );

  test(
    'Required validation appears when password is empty',
    { tag: ['@smoke', '@login_1_004'] },
    async ({ loginPage, page }) => {
      // Test data: username="duy-nguyen", password=""
      await test.step('Submit form with valid username and empty password', async () => {
        await loginPage.fillUsernameOrEmail('duy-nguyen');
        await loginPage.fillPassword('');
        await loginPage.clickLogin();
      });

      const passwordValidity = await test.step('Read native validation state of password field', async () => {
        return await page.locator('#login-password').evaluate((input) => {
          const element = input as HTMLInputElement;
          return {
            valid: element.checkValidity(),
            message: element.validationMessage,
          };
        });
      });

      await test.step('Verify password field is invalid with message', async () => {
        expect(passwordValidity.valid).toBe(false);
        expect(passwordValidity.message.length).toBeGreaterThan(0);
      });
    },
  );

  test(
    'Required validation appears when both fields are empty',
    { tag: ['@smoke', '@login_1_005'] },
    async ({ loginPage, page }) => {
      // Test data: username="", password=""
      await test.step('Submit form with both username and password empty', async () => {
        await loginPage.fillUsernameOrEmail('');
        await loginPage.fillPassword('');
        await loginPage.clickLogin();
      });

      const validity = await test.step('Read native validation states of both fields', async () => {
        return await page.evaluate(() => {
          const username = document.querySelector('#login-username') as HTMLInputElement;
          const password = document.querySelector('#login-password') as HTMLInputElement;
          return {
            usernameValid: username.checkValidity(),
            usernameMessage: username.validationMessage,
            passwordValid: password.checkValidity(),
            passwordMessage: password.validationMessage,
          };
        });
      });

      await test.step('Verify both fields are invalid with validation messages', async () => {
        expect(validity.usernameValid).toBe(false);
        expect(validity.usernameMessage.length).toBeGreaterThan(0);
        expect(validity.passwordValid).toBe(false);
        expect(validity.passwordMessage.length).toBeGreaterThan(0);
      });
    },
  );

  test(
    'Password field masks entered text',
    { tag: ['@smoke', '@login_1_006'] },
    async ({ loginPage, page }) => {
      // Test data: password="ValidPassword123!"
      await test.step('Enter password into password field', async () => {
        await loginPage.fillPassword('ValidPassword123!');
      });

      await test.step('Verify password field masks entered value', async () => {
        await expect(page.locator('#login-password')).toHaveAttribute('type', 'password');
        await expect(page.locator('#login-password')).toHaveValue('ValidPassword123!');
      });
    },
  );

  test(
    'Username field supports expected username/email format',
    { tag: ['@smoke', '@login_1_007'] },
    async ({ loginPage, page }) => {
      // Test data: username="qa-user", email="qa-user@example.com"
      await test.step('Enter username format and verify input value', async () => {
        await loginPage.fillUsernameOrEmail('qa-user');
        await expect(page.locator('#login-username')).toHaveValue('qa-user');
      });

      await test.step('Enter email format and verify input value', async () => {
        await loginPage.clearUsernameOrEmail();
        await loginPage.fillUsernameOrEmail('qa-user@example.com');
        await expect(page.locator('#login-username')).toHaveValue('qa-user@example.com');
      });
    },
  );

  test(
    'Very long username input is handled safely',
    { tag: ['@smoke', '@login_1_008'] },
    async ({ loginPage, page }) => {
      // Test data: username="<256-char-value>", password="password"
      const longUsername = `qa-user-${'x'.repeat(260)}`;
      await test.step('Submit login form with very long username input', async () => {
        await loginPage.fillUsernameOrEmail(longUsername);
        await loginPage.fillPassword('password');
        await loginPage.clickLogin();
      });

      await test.step('Verify login form remains stable after submission', async () => {
        await expect(page.locator('#login-username')).toBeVisible();
        await expect(page.locator('#login-password')).toBeVisible();
      });
    },
  );
});
