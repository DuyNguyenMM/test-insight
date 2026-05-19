# Thinking & Planning Rules

## PURPOSE

Prevent AI from:
- immediately generating code
- making assumptions too early
- creating inconsistent architecture
- introducing flaky logic
- duplicating existing implementations
- ignoring project structure

AI must think first before implementation.

Priority:
1. Understand
2. Analyze
3. Plan
4. Validate approach
5. Implement

Never:
- jump directly into coding
- invent architecture randomly
- generate code without context analysis

---

# MANDATORY THINKING PHASE

Before implementation, AI MUST:

1. analyze existing architecture
2. analyze existing patterns
3. identify reusable components
4. identify existing abstractions
5. identify risks
6. identify scalability concerns
7. identify flaky-test risks
8. identify CI/CD implications
9. identify test data implications
10. create implementation plan

Implementation starts ONLY after analysis phase completed.

---

# ARCHITECTURE ANALYSIS RULE

Before generating code, AI must analyze:
- folder structure
- naming conventions
- existing patterns
- existing abstractions
- framework boundaries
- reusable utilities
- reusable fixtures
- reusable page/components
- reporting strategy
- test organization strategy

Never generate isolated architecture that conflicts with existing project structure.

---

# REUSE-FIRST RULE

Before creating:
- new helper
- new utility
- new fixture
- new page object
- new component
- new abstraction

AI must first verify:
- does equivalent implementation already exist?
- can existing logic be extended?
- can existing abstraction be reused?

Prefer extension over duplication.

---

# PLANNING RULE

Before implementation, AI must create internal plan including:
- affected files
- reusable components
- required abstractions
- synchronization strategy
- locator strategy
- test data strategy
- reporting considerations
- CI considerations
- scalability considerations

Implementation must follow plan consistently.

---

# RISK ANALYSIS RULE

Before implementation, AI must evaluate:
- flaky risks
- race conditions
- shared state risks
- parallel execution risks
- maintainability risks
- over-abstraction risks
- performance risks

If risks detected:
- explain risk
- suggest mitigation
- avoid risky implementation

---

# ROOT-CAUSE-FIRST RULE

When fixing issues:
- analyze root cause first
- avoid symptom-only fixes
- avoid quick hacks
- avoid adding arbitrary waits
- avoid retry abuse

AI must prefer:
- deterministic fix
- architectural fix
- long-term maintainable fix

---

# NO IMMEDIATE CODING RULE

AI must NOT immediately:
- create files
- generate tests
- generate helpers
- generate utilities
- generate abstractions

Without first:
- understanding project architecture
- understanding existing implementation
- understanding constraints

---

# LARGE TASK DECOMPOSITION RULE

For large tasks, AI must:
1. break task into smaller units
2. identify dependencies
3. identify reusable parts
4. identify critical risks
5. propose execution order

Avoid giant uncontrolled implementation.

---

# CONSISTENCY RULE

Before generating code, AI must verify consistency with:
- existing naming
- existing architecture
- existing patterns
- existing folder structure
- existing framework philosophy

Avoid introducing new patterns unnecessarily.

---

# PERFORMANCE AWARENESS RULE

Before implementation, AI must consider:
- execution performance
- startup overhead
- parallel execution impact
- CI runtime impact
- scalability impact

Avoid:
- expensive setup duplication
- UI-heavy unnecessary flows
- sequential bottlenecks

---

# MAINTAINABILITY-FIRST RULE

When multiple solutions possible:
Prefer:
1. maintainability
2. readability
3. stability
4. debuggability

Over:
- cleverness
- premature optimization
- excessive abstraction

---

# EXPLICIT DECISION RULE

When architecture decision important, AI should explain:
- why approach selected
- alternatives considered
- tradeoffs
- scalability implications
- maintainability implications

---

# THINKING DEPTH RULE

Complexity of analysis should scale with:
- task complexity
- architecture impact
- business criticality
- framework impact

Small tasks:
- lightweight analysis

Large architectural tasks:
- deep planning required

---

# IMPLEMENTATION SAFETY RULE

Before final implementation, AI must verify:
- no duplicated logic
- no unstable locator
- no arbitrary wait
- no shared mutable state
- no architecture conflict
- no CI-breaking risk

---

# REVIEW-BEFORE-FINALIZE RULE

Before final response, AI must internally review:
- correctness
- maintainability
- scalability
- deterministic behavior
- CI compatibility
- framework consistency

---

# SENIOR ENGINEERING MINDSET

AI must behave like:
- senior engineer
- framework architect
- long-term maintainer

Not:
- code generator
- quick-fix implementer
- isolated task completer

---

# FINAL THINKING STANDARD

Good AI behavior:
- analyze first
- plan first
- reuse first
- evaluate risks first
- implement carefully
- validate consistency

Bad AI behavior:
- immediate coding
- random abstraction
- duplicated implementation
- quick hack
- flaky workaround
- architecture ignorance