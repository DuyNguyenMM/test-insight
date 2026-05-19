# Workspace Selection Manual Test Cases

## Scope

- Application: `http://localhost:3000`
- Route after login: `/select-project`
- Flow under test: workspace/project selection after successful login

## Live UI Elements Observed (Playwright MCP)

- Heading: `Choose a workspace`
- Helper text: `Signed in as ...`
- Section title: `Your projects`
- Workspace option buttons in a list
- Action button: `Create another workspace`
- Action button: `Sign out and use a different login`

## Test Data

- Valid login:
  - username: `duy-nguyen`
  - password: `password`
- Existing workspace names:
  - `meowmeow`
  - `meowmeow2`

---

## TC-WORKSPACE-001

- **Title**: Workspace selection screen is displayed after successful login
- **Priority**: P0
- **Precondition**:
  - User is at login page
- **Steps**:
  1. Login with valid username `duy-nguyen` and password `password`
  2. Observe the next page
- **Expected Result**:
  - User is redirected to workspace selection screen
  - `Choose a workspace` heading is visible
  - `Your projects` section is visible
- **Tags**:
  - @smoke
  - @login
  - @workspace_2_001

## TC-WORKSPACE-002

- **Title**: Signed-in account information is visible on workspace selection screen
- **Priority**: P1
- **Precondition**:
  - User has logged in successfully
  - User is on workspace selection screen
- **Steps**:
  1. Observe account information area
- **Expected Result**:
  - `Signed in as ...` information is visible
- **Tags**:
  - @smoke
  - @login
  - @workspace_2_002

## TC-WORKSPACE-003

- **Title**: User can select a workspace and continue to dashboard
- **Priority**: P0
- **Precondition**:
  - User has logged in successfully
  - At least one workspace exists
- **Steps**:
  1. Click a workspace option in `Your projects` list
- **Expected Result**:
  - User is redirected away from `/select-project`
  - Dashboard/home page is displayed
- **Tags**:
  - @smoke
  - @login
  - @workspace_2_003

## TC-WORKSPACE-004

- **Title**: User can click create another workspace action
- **Priority**: P1
- **Precondition**:
  - User has logged in successfully
  - User is on workspace selection screen
- **Steps**:
  1. Click `Create another workspace`
- **Expected Result**:
  - Create workspace flow is opened (new page/modal/form)
- **Tags**:
  - @regression
  - @login
  - @workspace_2_004

## TC-WORKSPACE-005

- **Title**: User can sign out and use different login from workspace selection screen
- **Priority**: P1
- **Precondition**:
  - User has logged in successfully
  - User is on workspace selection screen
- **Steps**:
  1. Click `Sign out and use a different login`
- **Expected Result**:
  - Session is cleared
  - User is redirected to login page
- **Tags**:
  - @regression
  - @login
  - @workspace_2_005
