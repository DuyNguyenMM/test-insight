# Login Page Manual Test Cases

## Scope

- Application: `http://localhost:3000`
- Current login route observed via MCP: `/login`
- Page title: `Test Insight`
- Flow under test: authentication entry

## Live UI Elements Observed (Playwright MCP)

- Username field
  - `id="login-username"`
  - `name="username"`
  - `type="text"`
  - `required`
  - `autocomplete="username"`
- Password field
  - `id="login-password"`
  - `name="password"`
  - `type="password"`
  - `required`
  - `autocomplete="current-password"`
- Submit button
  - `type="submit"`
  - text: `Sign in`

## Risk-Based Priority

- **High risk**: authentication failure, unauthorized access, lockout/user friction
- **High business impact**: users blocked from product access
- **Execution priority**:
  1. valid login
  2. invalid credentials
  3. required-field validation
  4. input behavior/robustness

## Test Data

- Valid user:
  - username/email: `duy-nguyen`
  - password: `password`
- Invalid user:
  - username/email: `duy-nguyen`
  - password: `WrongPassword123!`
- Boundary inputs:
  - empty username
  - empty password
  - very long username (256+ chars)

---

## TC-LOGIN-001

- **Title**: User can sign in with valid credentials
- **Priority**: P0
- **Precondition**:
  - Login page is reachable
  - Valid account exists
- **Steps**:
  1. Open `http://localhost:3000/login`
  2. Enter valid username/email
  3. Enter valid password
  4. Click `Sign in`
- **Expected Result**:
  - Authentication succeeds
  - User is redirected away from `/login`
  - Authenticated landing screen is shown (dashboard/home)
- **Tags**:
  - @smoke
  - @login_1_001

## TC-LOGIN-002

- **Title**: User cannot sign in with invalid password
- **Priority**: P0
- **Precondition**:
  - Login page is reachable
  - Valid username/email exists
- **Steps**:
  1. Open `/login`
  2. Enter valid username/email
  3. Enter invalid password
  4. Click `Sign in`
- **Expected Result**:
  - Sign-in fails
  - Error feedback is displayed
  - User remains on `/login`
- **Tags**:
  - @smoke
  - @login_1_002

## TC-LOGIN-003

- **Title**: Required validation appears when username is empty
- **Priority**: P1
- **Precondition**:
  - Login page is reachable
- **Steps**:
  1. Open `/login`
  2. Leave username/email empty
  3. Enter any password
  4. Click `Sign in`
- **Expected Result**:
  - Form submission is blocked
  - Required validation is shown for username/email field
- **Tags**:
  - @smoke
  - @login_1_003

## TC-LOGIN-004

- **Title**: Required validation appears when password is empty
- **Priority**: P1
- **Precondition**:
  - Login page is reachable
- **Steps**:
  1. Open `/login`
  2. Enter any username/email
  3. Leave password empty
  4. Click `Sign in`
- **Expected Result**:
  - Form submission is blocked
  - Required validation is shown for password field
- **Tags**:
  - @smoke
  - @login_1_004

## TC-LOGIN-005

- **Title**: Required validation appears when both fields are empty
- **Priority**: P1
- **Precondition**:
  - Login page is reachable
- **Steps**:
  1. Open `/login`
  2. Leave username/email empty
  3. Leave password empty
  4. Click `Sign in`
- **Expected Result**:
  - Form submission is blocked
  - Required validation appears for both fields
- **Tags**:
  - @smoke
  - @login_1_005

## TC-LOGIN-006

- **Title**: Password field masks entered text
- **Priority**: P2
- **Precondition**:
  - Login page is reachable
- **Steps**:
  1. Open `/login`
  2. Enter any value in password field
- **Expected Result**:
  - Password characters are masked
  - Field remains type `password`
- **Tags**:
  - @smoke
  - @login_1_006

## TC-LOGIN-007

- **Title**: Username field supports expected username/email format
- **Priority**: P2
- **Precondition**:
  - Login page is reachable
- **Steps**:
  1. Open `/login`
  2. Enter username format
  3. Clear field
  4. Enter email format
- **Expected Result**:
  - Field accepts both supported formats based on product rule
  - No unexpected client-side crash or freeze
- **Tags**:
  - @smoke
  - @login_1_007

## TC-LOGIN-008

- **Title**: Very long username input is handled safely
- **Priority**: P2
- **Precondition**:
  - Login page is reachable
- **Steps**:
  1. Open `/login`
  2. Paste 256+ character string into username/email
  3. Enter password
  4. Click `Sign in`
- **Expected Result**:
  - UI remains stable
  - Validation or server response is handled gracefully
  - No layout break or browser error
- **Tags**:
  - @smoke
  - @login_1_008

---

## Exploratory Charters (Recommended)

- Refresh browser during/after submit and verify session behavior
- Attempt multi-click on `Sign in` and verify duplicate-request handling
- Test slow network behavior during sign-in response
- Test browser back/forward navigation around login route

## Exit Criteria Suggestion

- All P0 test cases pass
- No unresolved critical/auth-blocking defects
- P1 defects assessed with acceptable workaround or fixed
