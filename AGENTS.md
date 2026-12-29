# Agent entry point

This is a bounded synchronous, in-memory engineering reference, not a production agent platform.
Read README.md first; load task-specific contracts and tests only as needed.
For owner-specific work, read the existing private Master Project Portfolio
section `Project memory — agentic-engineering-reference` through the owner-approved
Notion connection; the public repo remains usable without it. It records intent and
decisions, not executable authority. Confirm task scope, checkout, tool availability
and approvals before acting; repository contracts and deterministic harnesses govern
execution. Keep private links, credentials and raw operating evidence out of source.
Visitors read the worked examples and copy the two challenge prompts into the target project. Keep executable quality tasks, swarm tools and worksheet generators in the Playwright Wrapper. The validation commands below are for reference maintainers.
Domain contracts: src/domain; deterministic execution/governance: src/core; examples: src/scenarios.
Portable observation contract: docs/run-evidence-v1.md; implementation: src/reporting/run-report.ts.

Use the locked dependencies: npm ci. Validate npm test and npm run typecheck; git diff --check.
Do not claim a test passed merely because a wrapper returned ok or a process exited zero.
Unit/static work needs Node; browser work needs the project's installed compatible browsers;
unavailable capabilities are inconclusive. Keep stdout machine-readable where documented.
Preserve native failure causes and current-run evidence. New report metadata is additive;
do not rewrite historical reports or infer human acceptance from technical checks.

Preserve unrelated work and reviewable branch scope. No live provider integration, paid
model calls, deployment, ruleset/permission changes, or publication without separate authority.
Human-controlled approval is never delegated to an editable report field. Keep the v1
stopping boundary; add the smallest tested change earned by a real finding.
