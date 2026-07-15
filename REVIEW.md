# Code Review Guidelines

This document configures and tunes automated Code Review behavior for the repository as specified in the Claude Code documentation guidelines.

## Focus Areas
When reviewing changes, analyze and prioritize the following categories:

1. **🔴 Important (Blocker Bugs)**
   - Security issues (exposed credential patterns, SQL injection, loose access controls).
   - Threading races or state concurrency conflicts.
   - Resource leaks (unclosed subscriptions, uncleaned event listeners, memory leaks).
   - Regressions in critical dashboard rendering paths or API hooks.

2. **🟡 Nit (Style & Maintainability)**
   - Minor performance optimizations (unnecessary re-renders, loose variable caching).
   - Inconsistent variable naming or TypeScript typing constraints.
   - Code readability improvement suggestions.

3. **🟣 Pre-existing (Legacy Debt)**
   - Flags issues present in files modified by the PR that were introduced in past commits.

## Specific Exclusions
- Do not flag missing TypeScript types for experimental layout variables.
- Ignore minor layout margins or paddings unless they visibly break responsive layouts.

---
*연관 허브: [[ERP_로드맵]]*
