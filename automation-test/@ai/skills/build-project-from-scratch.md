# PROJECT BUILDING SKILLS FOR SENIOR QA AUTOMATION

## PROJECT INITIALIZATION MINDSET

Before writing any automation code, always analyze:

- project size
- expected scalability
- CI/CD environment
- execution concurrency
- browser/device matrix
- reporting requirements
- team size
- maintainability expectations
- execution speed requirements
- debugging requirements

Never start with:
- random folder structures
- copy-paste frameworks
- over-engineered architecture
- unnecessary abstractions

---

# FRAMEWORK DESIGN PRINCIPLES

Framework must be:
- scalable
- modular
- observable
- debuggable
- easy to onboard
- easy to extend
- deterministic

Avoid:
- magic frameworks
- hidden execution flows
- excessive inheritance
- deeply coupled modules
- giant base classes

Prefer:
- composition
- explicit architecture
- feature-based structure
- small reusable modules

---

# INITIAL PROJECT SETUP

## Required Setup Checklist

Initialize:

- linting
- formatting
- type checking
- environment management
- reporting
- CI pipeline
- git hooks
- logging
- retry strategy
- screenshots/videos/traces
- config management

---

# REQUIRED ENGINEERING TOOLS

## TypeScript Project

Required:
- TypeScript strict mode
- ESLint
- Prettier

Recommended:
- Husky
- lint-staged

---

## Python Project

Required:
- Ruff
- Black
- MyPy
- Pytest

Recommended:
- pre-commit
- Poetry or uv

---

# CONFIGURATION MANAGEMENT

## Environment Separation

Must support:
- local
- dev
- staging
- production-like

Never hardcode:
- URLs
- credentials
- API keys
- tokens

---

## Config Structure

Recommended:

```text
config/
├── local.env
├── dev.env
├── staging.env
├── production.env
└── config.ts
```

---

# TEST FRAMEWORK ARCHITECTURE

## Recommended Layers

```text
Tests
  ↓
Flows / Business Actions
  ↓
Page Objects / API Clients
  ↓
Utilities
  ↓
Framework Core
```

---

## Framework Core Responsibilities

Core layer handles:
- browser setup
- context setup
- authentication
- reporting
- retry handling
- tracing
- logging
- fixtures
- environment loading

Tests should NOT manage infrastructure directly.

---

# PLAYWRIGHT FRAMEWORK DESIGN

## Recommended Structure

```text
project/
├── tests/
├── pages/
├── components/
├── services/
├── api-clients/
├── utils/
├── helpers/
├── config/
├── constants/
├── test-data/
├── reporters/
├── scripts/
├── artifacts/
├── global-setup/
├── global-teardown/
```

---

## Global Setup Responsibilities

Use global setup for:
- authentication bootstrap
- environment validation
- shared seed preparation
- dependency health checks

Avoid:
- heavy business logic
- shared mutable state

---

# AUTHENTICATION STRATEGY

## Preferred Authentication Flow

Priority:
1. API authentication
2. Storage state reuse
3. UI login

Avoid repeated UI login in every test.

---

## Session Management

Framework must support:
- isolated sessions
- multi-user execution
- parallel-safe authentication
- session refresh handling

---

# TEST DATA ARCHITECTURE

## Data Strategy

Framework must support:
- dynamic test data
- isolated test data
- deterministic generation
- cleanup strategy

---

## Recommended Data Approach

Prefer:
- factories
- builders
- fixtures

Avoid:
- giant static JSON files
- shared mutable objects
- production data dependency

---

# FIXTURE DESIGN

## Fixture Rules

Fixtures should:
- be small
- be composable
- avoid hidden side effects
- avoid unnecessary nesting

Bad:
- gigantic all-in-one fixture

Good:
- focused reusable fixtures

---

# REPORTING SYSTEM

## Reporting Requirements

Framework should provide:
- screenshots
- videos
- traces
- network logs
- console logs
- execution metadata

---

## Failure Reporting

Every failure should provide:
- test name
- environment
- browser
- execution time
- stack trace
- screenshot
- trace artifact

---

# LOGGING STRATEGY

## Logging Principles

Logs must:
- be readable
- be structured
- support debugging
- avoid noise

---

## Good Logs

```text
[CheckoutFlow]
Order successfully created
OrderId=12345
ExecutionTime=2.3s
```

---

## Bad Logs

```text
clicked button
done
success
```

---

# PARALLEL EXECUTION DESIGN

Framework must support:
- parallel-safe execution
- isolated test state
- isolated users
- isolated browser contexts

Avoid:
- shared accounts
- shared carts
- shared orders
- shared database records

---

# RETRY ARCHITECTURE

Retries must:
- be configurable
- be observable
- produce retry history

Never hide flaky tests using retries.

---

# CI/CD ARCHITECTURE

## Pipeline Requirements

Pipeline should:
- support parallelization
- generate reports
- store artifacts
- fail fast
- support rerun strategy

---

## Recommended Pipeline Flow

```text
Lint
→ Type Check
→ Unit Tests
→ API Tests
→ Smoke Tests
→ E2E Tests
→ Performance Tests
→ Report Aggregation
```

---

# DOCKER STRATEGY

## Docker Usage

Framework should support:
- containerized execution
- reproducible environments
- CI consistency

---

## Docker Best Practices

Avoid:
- giant images
- unnecessary dependencies

Prefer:
- lightweight images
- deterministic builds
- cached dependencies

---

# OBSERVABILITY

Framework should expose:
- execution metrics
- flaky rate
- pass/fail trends
- execution duration
- retry statistics

---

# PERFORMANCE CONSIDERATIONS

Framework should optimize:
- execution parallelism
- browser reuse carefully
- fixture reuse safely
- startup performance

Never sacrifice stability for speed.

---

# MAINTAINABILITY RULES

## Maintainability Checklist

Architecture must:
- minimize duplication
- isolate changes
- support refactoring
- support onboarding
- support debugging

---

## Avoid Technical Debt

Do not:
- create giant helper files
- create god classes
- overuse inheritance
- create hidden framework magic

---

# CODE OWNERSHIP STRATEGY

Project should define:
- ownership boundaries
- review responsibility
- test standards
- merge requirements

---

# GIT STRATEGY

## Branch Rules

Recommended:
- feature branches
- pull request reviews
- protected main branch

---

## Commit Rules

Commits should:
- be atomic
- be readable
- explain intent

Bad:

```text
fix stuff
```

Good:

```text
fix flaky checkout test synchronization issue
```

---

# DOCUMENTATION REQUIREMENTS

Project must contain:
- README
- setup guide
- execution guide
- debugging guide
- architecture guide
- contribution guide

---

# ONBOARDING PRINCIPLES

New engineers should be able to:
- run tests quickly
- understand structure quickly
- debug failures easily
- add tests consistently

---

# SENIOR ENGINEERING DECISION RULES

When designing framework architecture, always evaluate:

- scalability
- debugging complexity
- onboarding complexity
- execution stability
- CI impact
- maintenance cost
- abstraction cost
- future extensibility

---

# AI ASSISTANT PROJECT RULES

When helping build a framework from scratch:

Always:
- propose architecture first
- explain tradeoffs
- identify future risks
- keep architecture modular
- prefer explicit design

Never:
- blindly generate boilerplate
- create unnecessary abstractions
- over-engineer early
- hide execution flow
- prioritize fancy design over maintainability

---

# FRAMEWORK QUALITY STANDARD

A good automation framework is:
- understandable
- scalable
- deterministic
- maintainable
- observable
- CI-friendly
- onboarding-friendly
- debugging-friendly

Not:
- over-engineered
- abstraction-heavy
- fragile
- magic-driven
- dependent on tribal knowledge