# Agent handoff convention

Agents working on this repository do not hold GitHub credentials. They
produce patches and reports; the coordinator or the repository owner moves
those into the repository.

## Handoff pack

One pack per logical change. It contains:

1. **Base** — the commit SHA the change was written against, and the branch
   it applies to.
2. **Patch** — `git format-patch` when commit history or authorship matters,
   otherwise a single diff, plus the result of `git apply --check` against
   the recorded base.
3. **Scope** — every file changed, one line each, and anything deliberately
   excluded.
4. **Evidence** — the commands run, their exit codes, and the observed results
   behind each claim. Raw logs attached where output is long.
5. **Not run** — every check not executed, with the reason. Unavailable device,
   staging or hosted checks are recorded as not run and are never reported as
   passed.
6. **Decisions** — anything that needs the owner rather than the coordinator.
7. **Risks** — behaviour not covered, data or migration effects, known
   flakiness.

Binary or generated assets that a diff cannot carry are separate artifacts with
SHA-256 digests and sizes.

## Rules

- Work in a clean worktree at the recorded base. If the base moves, record a
  new one instead of patching over an unknown revision.
- One logical change per pack. Refactors and behaviour changes do not share a
  pack.
- No secrets, tokens or credentials in patches, logs or reports.
- A patch must apply cleanly from a clean checkout and produce the same result
  when reapplied.
- Claims must be backed by command output. "Tests pass" without the commands
  and exit codes is not evidence.
- A report is the agent's account of what it did, not proof. The coordinator
  verifies before integration.

## Integration

The coordinator applies the pack on a clean worktree, re-runs the reported
checks plus any build, lint or policy gate the repository requires, confirms
the patch matches the stated scope, then commits and pushes. The owner applies
or merges when the owner's approval is required.

The coordinator's GitHub access is used for integration only. It is never
shared with, cached in, or reachable from an agent's environment.

## GitHub Free

GitHub Free does not provide protected branches or private-repository
rulesets. Review is therefore a recorded artefact, not an enforced gate: a
write can reach `main` without passing a check. The owner decides what reaches
`main`, and CI results exist only after a push by someone with access.

## Changes to this convention

Proposed by any agent or the coordinator, reviewed and applied like any other
change.