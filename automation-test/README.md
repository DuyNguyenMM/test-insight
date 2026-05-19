# Test Insight Web Automation

Playwright + TypeScript automation framework for the Test Insight web app, plus optional **Robot Framework** suites (UI + API) under `robot/`.

## Robot Framework (UI + API)

Python-based suites live under `robot/`. They produce **separate** HTML/XML reports per area, and you can **merge** them with Rebot for one combined report (for example for uploading `output.xml` to Test Insight).

### One-time setup

```bash
python3 -m pip install -r robot/requirements.txt
rfbrowser init
```

### Run suites & reports

| Command | Output (open `report.html` in each folder) |
|--------|--------------------------------------------|
| `npm run robot:ui` | `robot-results/ui/` — Browser (Playwright) UI tests |
| `npm run robot:api` | `robot-results/api/` — HTTP API tests |
| `npm run robot:all` | Runs UI + API, then merges into `robot-results/combined/` |

Environment variables (same idea as Playwright — see `.env.example`):

- `BASE_URL` — web app (default `http://localhost:3000`)
- `API_BASE_URL` — backend root (default `http://localhost:8000`)
- `HEADED` — `true` shows the browser for Robot UI tests (`false` = headless)

### Prerequisites

- UI tests expect the app reachable at `BASE_URL` (start `../frontend` or Docker).
- API tests expect `GET ${API_BASE_URL}/health` (start backend or `docker compose up api`).

## Target application


- Default base URL: `http://localhost:3000/`
- Local frontend startup via Playwright `webServer` (`../frontend`)

## Framework structure

```text
automation-test/
├── config/
│   └── env.ts
├── components/
│   └── top-nav.component.ts
├── constants/
│   └── README.md
├── fixtures/
│   └── test.fixture.ts
├── global-setup/
│   └── index.ts
├── global-teardown/
│   └── index.ts
├── helpers/
│   └── README.md
├── pages/
│   ├── home.page.ts
│   └── runs.page.ts
├── reporters/
│   └── README.md
├── scripts/
│   └── README.md
├── services/
│   └── README.md
├── test-data/
│   └── users/
│       └── user.factory.ts
├── tests/
│   ├── api/
│   │   └── .gitkeep
│   ├── e2e/
│   │   └── .gitkeep
│   ├── smoke/
│   │   ├── app-shell.spec.ts
│   │   └── runs.spec.ts
│   └── regression/
│       └── home-navigation.spec.ts
├── robot/
│   ├── requirements.txt
│   ├── suites/
│   │   ├── api/
│   │   └── ui/
│   └── variables/
├── utils/
│   └── test-logger.ts
├── playwright.config.ts
├── tsconfig.json
└── .env.example
```

## Prerequisites

- Node.js 18+
- Installed dependencies in:
  - `automation-test`
  - `../frontend` (app under test)

## Install

```bash
npm install
npx playwright install
```

## Environment configuration

Copy `.env.example` to `.env` when you need to override defaults:

```bash
cp .env.example .env
```

Variables:

- `BASE_URL` (default: `http://localhost:3000`)
- `ENV` (default: `local`)
- `HEADED` (`true/false`, default: `false`)
- `WORKERS` (optional positive integer override)

## Run test suites

```bash
# all suites
npm run test:all

# smoke suite
npm run test:smoke

# regression suite
npm run test:regression

# specific browser
npm run test:chromium

# headed / ui / debug
npm run test:headed
npm run test:ui
npm run test:debug
```

## Quality checks

```bash
# TypeScript validation
npm run typecheck
```

## Notes

- Framework uses Page Object + Component Object patterns.
- Playwright global setup validates runtime environment early.
- Retry policy is CI-only (`2` retries in CI, `0` locally).
