# Agent handoff convention

Specialist agents working on this repository do not hold GitHub credentials. They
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

The coordinator checks the scope and applies the pack to a clean worktree.
Re-run reported checks and all required build, lint and policy gates. Run
submitted code, tests, build steps, hooks and policy scripts only in a
disposable environment that cannot reach GitHub or Bitwarden credentials,
credential helpers, owner sessions or the publisher's files and processes.
Clearing environment variables alone is not isolation. If this boundary is
unavailable, record the check as blocked. Never run the patch in the publisher.

The coordinator verifies the results, then pushes a feature branch from `main`
and opens or updates a pull request as `jasper-softroad`. Amos alone approves
and merges. A platform change or a proposal does not authorize deployment.

## Identity and review

The coordinator uses a separate GitHub contributor identity backed by a
GitHub-only Bitwarden Secrets Manager project. Do not forward credentials to
specialists, repository code or builds. Separate profiles on a shared host do
not prove isolation. Keep deployment credentials and owner sessions outside
that environment. Report unverified boundaries rather than claiming isolation.

This repository is public under StudioBabo. GitHub Free supports rulesets here.
Keep `main` protected by the owner update restriction and separate review gates.
Check the exact PR revision, required reviews and applicable CI results. Amos
checks any gates not yet enforced by GitHub. Never push directly to `main`.

## Changes to this convention

Proposed by any agent or the coordinator, reviewed and applied like any other
change.
