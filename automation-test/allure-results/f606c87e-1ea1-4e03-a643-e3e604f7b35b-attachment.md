# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: regression/login.spec.ts >> Login page regression >> Required validation appears when password is empty
- Location: tests/regression/login.spec.ts:63:7

# Error details

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: false
Received: true
```

# Page snapshot

```yaml
- generic [ref=e4]:
  - generic [ref=e5]:
    - img [ref=e6]
    - generic [ref=e8]: Test Insight
  - generic [ref=e9]:
    - generic [ref=e10]:
      - generic [ref=e11]: Username or Email
      - textbox "Username or Email" [disabled] [ref=e12]: duy-nguyen
    - generic [ref=e13]:
      - generic [ref=e14]: Password
      - textbox "Password" [disabled] [ref=e15]
    - button "Signing in…" [disabled] [ref=e16]
```

# Test source

```ts
  1   | import { expect } from '@playwright/test';
  2   | import { test } from '../../fixtures/test.fixture';
  3   | 
  4   | test.describe('Login page regression', { tag: ['@login'] }, () => {
  5   |   test(
  6   |     'User can sign in with valid credentials',
  7   |     { tag: ['@smoke', '@login_1_001'] },
  8   |     async ({ loginPage, page }) => {
  9   |       // Test data: username=duy-nguyen, password=password
  10  |       await test.step('Login with valid credentials', async () => {
  11  |         await loginPage.login('duy-nguyen', 'password');
  12  |       });
  13  | 
  14  |       await test.step('Verify user is redirected away from login page', async () => {
  15  |         await expect(page).not.toHaveURL(/\/login$/);
  16  |       });
  17  |     },
  18  |   );
  19  | 
  20  |   test(
  21  |     'User cannot sign in with invalid password',
  22  |     { tag: ['@smoke', '@login_1_002'] },
  23  |     async ({ loginPage, page }) => {
  24  |       // Test data: username=duy-nguyen, password=WrongPassword123!
  25  |       await test.step('Attempt login with invalid password', async () => {
  26  |         await loginPage.login('duy-nguyen', 'WrongPassword123!');
  27  |       });
  28  | 
  29  |       await test.step('Verify user remains on login page', async () => {
  30  |         await expect(page).toHaveURL(/\/login$/);
  31  |       });
  32  |     },
  33  |   );
  34  | 
  35  |   test(
  36  |     'Required validation appears when username is empty',
  37  |     { tag: ['@smoke', '@login_1_003'] },
  38  |     async ({ loginPage, page }) => {
  39  |       // Test data: username="", password="password"
  40  |       await test.step('Submit form with empty username and valid password', async () => {
  41  |         await loginPage.fillUsernameOrEmail('');
  42  |         await loginPage.fillPassword('password');
  43  |         await loginPage.clickLogin();
  44  |       });
  45  | 
  46  |       const usernameValidity = await test.step('Read native validation state of username field', async () => {
  47  |         return await page.locator('#login-username').evaluate((input) => {
  48  |           const element = input as HTMLInputElement;
  49  |           return {
  50  |             valid: element.checkValidity(),
  51  |             message: element.validationMessage,
  52  |           };
  53  |         });
  54  |       });
  55  | 
  56  |       await test.step('Verify username field is invalid with message', async () => {
  57  |         expect(usernameValidity.valid).toBe(false);
  58  |         expect(usernameValidity.message.length).toBeGreaterThan(0);
  59  |       });
  60  |     },
  61  |   );
  62  | 
  63  |   test(
  64  |     'Required validation appears when password is empty',
  65  |     { tag: ['@smoke', '@login_1_004'] },
  66  |     async ({ loginPage, page }) => {
  67  |       // Test data: username="duy-nguyen", password=""
  68  |       await test.step('Submit form with valid username and empty password', async () => {
  69  |         await loginPage.fillUsernameOrEmail('duy-nguyen');
  70  |         await loginPage.fillPassword('');
  71  |         await loginPage.clickLogin();
  72  |       });
  73  | 
  74  |       const passwordValidity = await test.step('Read native validation state of password field', async () => {
  75  |         return await page.locator('#login-password').evaluate((input) => {
  76  |           const element = input as HTMLInputElement;
  77  |           return {
  78  |             valid: element.checkValidity(),
  79  |             message: element.validationMessage,
  80  |           };
  81  |         });
  82  |       });
  83  | 
  84  |       await test.step('Verify password field is invalid with message', async () => {
> 85  |         expect(passwordValidity.valid).toBe(false);
      |                                        ^ Error: expect(received).toBe(expected) // Object.is equality
  86  |         expect(passwordValidity.message.length).toBeGreaterThan(0);
  87  |       });
  88  |     },
  89  |   );
  90  | 
  91  |   test(
  92  |     'Required validation appears when both fields are empty',
  93  |     { tag: ['@smoke', '@login_1_005'] },
  94  |     async ({ loginPage, page }) => {
  95  |       // Test data: username="", password=""
  96  |       await test.step('Submit form with both username and password empty', async () => {
  97  |         await loginPage.fillUsernameOrEmail('');
  98  |         await loginPage.fillPassword('');
  99  |         await loginPage.clickLogin();
  100 |       });
  101 | 
  102 |       const validity = await test.step('Read native validation states of both fields', async () => {
  103 |         return await page.evaluate(() => {
  104 |           const username = document.querySelector('#login-username') as HTMLInputElement;
  105 |           const password = document.querySelector('#login-password') as HTMLInputElement;
  106 |           return {
  107 |             usernameValid: username.checkValidity(),
  108 |             usernameMessage: username.validationMessage,
  109 |             passwordValid: password.checkValidity(),
  110 |             passwordMessage: password.validationMessage,
  111 |           };
  112 |         });
  113 |       });
  114 | 
  115 |       await test.step('Verify both fields are invalid with validation messages', async () => {
  116 |         expect(validity.usernameValid).toBe(false);
  117 |         expect(validity.usernameMessage.length).toBeGreaterThan(0);
  118 |         expect(validity.passwordValid).toBe(false);
  119 |         expect(validity.passwordMessage.length).toBeGreaterThan(0);
  120 |       });
  121 |     },
  122 |   );
  123 | 
  124 |   test(
  125 |     'Password field masks entered text',
  126 |     { tag: ['@smoke', '@login_1_006'] },
  127 |     async ({ loginPage, page }) => {
  128 |       // Test data: password="ValidPassword123!"
  129 |       await test.step('Enter password into password field', async () => {
  130 |         await loginPage.fillPassword('ValidPassword123!');
  131 |       });
  132 | 
  133 |       await test.step('Verify password field masks entered value', async () => {
  134 |         await expect(page.locator('#login-password')).toHaveAttribute('type', 'password');
  135 |         await expect(page.locator('#login-password')).toHaveValue('ValidPassword123!');
  136 |       });
  137 |     },
  138 |   );
  139 | 
  140 |   test(
  141 |     'Username field supports expected username/email format',
  142 |     { tag: ['@smoke', '@login_1_007'] },
  143 |     async ({ loginPage, page }) => {
  144 |       // Test data: username="qa-user", email="qa-user@example.com"
  145 |       await test.step('Enter username format and verify input value', async () => {
  146 |         await loginPage.fillUsernameOrEmail('qa-user');
  147 |         await expect(page.locator('#login-username')).toHaveValue('qa-user');
  148 |       });
  149 | 
  150 |       await test.step('Enter email format and verify input value', async () => {
  151 |         await loginPage.clearUsernameOrEmail();
  152 |         await loginPage.fillUsernameOrEmail('qa-user@example.com');
  153 |         await expect(page.locator('#login-username')).toHaveValue('qa-user@example.com');
  154 |       });
  155 |     },
  156 |   );
  157 | 
  158 |   test(
  159 |     'Very long username input is handled safely',
  160 |     { tag: ['@smoke', '@login_1_008'] },
  161 |     async ({ loginPage, page }) => {
  162 |       // Test data: username="<256-char-value>", password="password"
  163 |       const longUsername = `qa-user-${'x'.repeat(260)}`;
  164 |       await test.step('Submit login form with very long username input', async () => {
  165 |         await loginPage.fillUsernameOrEmail(longUsername);
  166 |         await loginPage.fillPassword('password');
  167 |         await loginPage.clickLogin();
  168 |       });
  169 | 
  170 |       await test.step('Verify login form remains stable after submission', async () => {
  171 |         await expect(page.locator('#login-username')).toBeVisible();
  172 |         await expect(page.locator('#login-password')).toBeVisible();
  173 |       });
  174 |     },
  175 |   );
  176 | });
  177 | 
```