# Automation Framework Architecture

# FRAMEWORK OVERVIEW

Framework type:
- modular automation framework

Language:
- TypeScript

Automation tools:
- Playwright
- REST API client

Design patterns:
- Page Object Model
- Component Object Model
- Factory Pattern
- Builder Pattern

---

# FOLDER STRUCTURE

```text
project/
├── tests/
├── pages/
├── components/
├── fixtures/
├── services/
├── utils/
├── config/
├── constants/
├── test-data/
├── reporters/
├── scripts/
├── global-setup/
├── global-teardown/
└── helpers/
```

---

# PAGE OBJECT RULES

Page objects:
- contain selectors
- contain UI actions

Page objects must NOT:
- contain assertions
- contain business logic
- contain waits unrelated to business state

---

# TEST DATA STRATEGY

Preferred:
1. API setup
2. Factory-generated data
3. Builder-generated payload

Avoid:
- UI-heavy setup
- shared accounts

---

# EXECUTION STRATEGY

Framework supports:
- parallel execution
- isolated workers
- CI sharding

---

# REPORTING

Reporting stack:
- Allure
- screenshots
- trace
- video

---

# RETRY STRATEGY

Retries:
- CI only
- max 2 retries

Retries are temporary mitigation only.