# Architecture Rules

## PURPOSE

Locator strategy must prioritize:
- stability
- readability
- maintainability
- deterministic execution
- CI reliability


Locators are one of the biggest causes of flaky automation.

Poor locator strategy creates:
- unstable tests
- high maintenance cost
- CI instability
- fragile framework architecture

---

# LOCATOR PRIORITY

Use locator strategies in this order:

1. test id
2. accessibility role
3. label
4. placeholder
5. visible text
6. stable css selector
7. xpath (last resort only)

---

# PREFERRED LOCATORS

## Test ID

Preferred strategy.

Good:

```ts
page.getByTestId('login-submit-button')
```

Reason:
- stable
- independent from UI layout
- independent from styling
- easy to maintain

---

## Accessibility Role

Good:

```ts
page.getByRole('button', {
  name: 'Submit Order'
})
```

Reason:
- semantic
- accessibility-friendly
- readable
- stable

---

## Label

Good:

```ts
page.getByLabel('Email')
```

Good for:
- forms
- inputs
- accessibility-driven UI

---

## Placeholder

Good:

```ts
page.getByPlaceholder('Enter email')
```

Use only if:
- placeholder stable
- no better semantic locator exists

---

## Visible Text

Acceptable:

```ts
page.getByText('Checkout')
```

Use carefully.

Avoid if:
- text changes frequently
- localization exists
- marketing content unstable

---

# CSS SELECTOR RULES

Use CSS only if semantic locator unavailable.

Good:

```ts
page.locator('[data-state="active"]')
```

Acceptable:

```ts
page.locator('.checkout-container')
```

Avoid:
- style-driven selectors
- generated class names
- deeply nested selectors

---

# XPATH RULES

XPath is LAST RESORT ONLY.

Allowed only when:
- legacy system
- inaccessible DOM
- iframe complexity
- impossible semantic targeting

---

# FORBIDDEN LOCATORS

## nth-child

Forbidden:

```ts
div:nth-child(3)
```

Problem:
- breaks easily
- layout dependent
- unstable

---

## Deep DOM Hierarchy

Forbidden:

```ts
div > div > section > ul > li > span
```

Problem:
- tightly coupled to DOM structure
- high maintenance cost

---

## Dynamic Generated Classes

Forbidden:

```ts
.MuiButton-root-123
```

Problem:
- generated dynamically
- unstable between builds

---

## Style-Based Selectors

Forbidden:

```ts
.red-button
.large-input
```

Problem:
- styling changes frequently
- unrelated to business meaning

---

# LOCATOR ENGINEERING PRINCIPLES

Locators must:
- represent business meaning
- avoid implementation dependency
- remain readable
- survive UI refactor

---

# GOOD LOCATOR CHARACTERISTICS

Good locator:
- semantic
- stable
- readable
- deterministic
- reusable

---

# BAD LOCATOR CHARACTERISTICS

Bad locator:
- fragile
- layout dependent
- style dependent
- generated dynamically
- difficult to read

---

# TEST ID RULES

## TEST ID FORMAT

Recommended format:

```text
feature-element-action
```

Examples:

```text
login-submit-button
checkout-place-order-button
profile-save-button
cart-remove-item-button
```

---

# TEST ID NAMING RULES

Good:
- semantic
- readable
- feature-oriented

Bad:

```text
btn1
submit123
red-button
```

---

# UNIQUE LOCATOR RULE

Locator should uniquely identify one element.

Bad:

```ts
page.getByText('Submit')
```

If multiple Submit buttons exist.

Good:

```ts
page.getByTestId('checkout-submit-button')
```

---

# STABLE LOCATOR RULE

Locator must survive:
- layout change
- CSS refactor
- responsive UI
- minor UI redesign

---

# ACCESSIBILITY RULES

Prefer accessibility-first locator strategy.

Good:

```ts
page.getByRole('textbox', {
  name: 'Email'
})
```

Benefits:
- accessibility validation
- semantic correctness
- better maintainability

---

# LOCALIZATION RULES

Avoid visible text locator if:
- app supports multiple languages
- translation changes frequently

Prefer:
- test id
- role
- label

---

# REUSABILITY RULES

Do not duplicate locator definitions everywhere.

Centralize locator ownership:
- page object
- component object
- screen object

---

# PAGE OBJECT RULES

Selectors should remain inside:
- page object
- component object
- separate to other file
- don't combine locator and page to one file

Avoid:

```ts
test('checkout', async () => {
  await page.locator('button').click()
})
```

Prefer:

```ts
await checkoutPage.submitOrder()
```

---

# COMPONENT LOCATOR RULES

Reusable components must encapsulate their own locators.

Examples:
- modal
- table
- dropdown
- sidebar
- pagination

---

# DYNAMIC ELEMENT RULES

For dynamic elements:
- use stable parent
- use business attribute
- avoid index-based selection

Good:

```ts
page.locator('[data-user-id="123"]')
```

Bad:

```ts
page.locator('tr:nth-child(4)')
```

---

# WAIT + LOCATOR RULES

Never rely on locator existence alone.

Bad:

```ts
await page.locator('.success')
```

Good:

```ts
await expect(
  page.getByTestId('success-message')
).toBeVisible()
```

---

# REVIEW CHECKLIST

Review locator for:
- stability
- readability
- semantic meaning
- layout dependency
- style dependency
- generated classes
- nth-child usage
- xpath abuse

---

# FINAL LOCATOR STANDARD

Good locator strategy:
- semantic
- stable
- reusable
- accessibility-friendly
- CI-safe
- readable

Bad locator strategy:
- xpath-heavy
- nth-child driven
- style-coupled
- fragile
- layout-dependent
- difficult to maintain