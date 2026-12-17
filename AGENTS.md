# Instructions for AI Agents

These instructions apply to all AI agents that write or review code in this repository.

## General Development Guidelines

### Code Validation

- **Always validate changes**: Run `task lint` and `task test` and resolve any reported build issues.
- **Avoid `__dirname`**: Do not use `__dirname` in new code. It doesn't work well with transpiled code as relative paths differ when files are transpiled. Use `PROJECT_ROOT` from `test/setup.ts` instead.
- Always use `npm exec --` instead of `npx` because it can cause accidental installation of unversioned packages from `npmjs.com` when this is not desired, also they can prevent unattended usage occasionally.

### Features and bug fixes

- Keep the diff focused on the requested behavior. Before submitting, review
  every changed file and remove unrelated edits you introduced.
- Include new or updated automated tests in the same PR as every feature
  or bug fix. Choose unit, integration or end-to-end tests based on where
  the behavior is observable.
- For features, cover each acceptance criterion. Test the main user flow
  and relevant edge cases and error paths. For example, a new setting
  should have tests for its default, a custom value and invalid input.
- For bug fixes, add a regression test that fails for the reported reason
  on the original code and passes with the fix. Cover the normal success
  case as well.
- Run the focused tests and verify they appear in the final diff. If the
  environment blocks execution, still include the tests and report what
  remains unverified. If you cannot write meaningful tests, stop and
  report the blocker before submitting the change.
- Preserve hooks, CI workflows, lint rules, test expectations and coverage
  thresholds unless the issue explicitly requires changing them. Never
  weaken checks to make a run pass.
- If a tool, dependency, container or network resource is unavailable,
  run the relevant checks that still work. Report the blocked command and
  the reason separately from passing tests. Leave unrelated failures for
  a follow-up issue.
- Use only public repository context in commits and pull requests. Reference
  the GitHub issue and omit private tracker links and internal details.

### Code reviews

- Compare the diff with the issue. Flag unrelated edits and explain which
  checks or behavior they affect. For example, replacing a hook can also
  remove unrelated checks from the same configuration.
- For features, match each acceptance criterion to a test assertion.
  Check the main flow and relevant edge cases and error paths. For bug
  fixes, verify that a regression test reproduces the reported failure.
- If coverage is missing, describe a concrete test case and its expected
  result. Withhold approval until the gap is addressed. Check for weakened
  assertions and skipped tests.
- Separate observed failures from unverified concerns. Give each finding
  a file location and a specific suggested fix. Keep the summary brief
  and avoid repeating individual findings.

## Pull Request Checklist

### Commit Messages

- [ ] **50/72 rule**: Commit title must be less than 50 characters; additional lines wrapped at 72 characters.
- [ ] **Conventional commits**: PR title and description (from first commit) must follow [conventional commits](https://www.conventionalcommits.org) standard.
- [ ] **Issue references**: Commit or PR body must include one plain text line referencing a GitHub issue and/or Jira issue using:

  ```text
  (fixes|closes|related): #<issue_number|AAP-number>
  ```

  Do not use URLs; just the issue key (it will be auto-linked when rendered).
- [ ] **Quality**: Commit messages should be **informative**, **brief**, and use **correct grammar**. Less is more—avoid boilerplate language. AI can help write better messages.

### Pull Request Structure

- [ ] **Single commit**: PR should contain a single commit. Squash changes and rebase before pushing new changes.
- [ ] **Atomic changes**: If changes can be split into smaller atomic PRs, do so.
- [ ] **Draft status**: Keep PR as *draft* until CI reports green on all jobs.

### Testing & Build

- [ ] **Features and bug fixes** include automated tests in the diff.
  List the test files, cases, commands and results or blockers in the PR.
  For fixes, include the before-and-after results when available.
- [ ] **All tests passing**: All tests must pass. If a failure doesn't look related to your change, double-check. You may need a preparatory PR to fix the issue first.
- [ ] **Build artifacts**: Ensure build jobs produce at least 3 artifacts matching these patterns:
  - `logs*`
  - `ansible-language-server*.tgz`
  - `ansible-extension-build-*.zip`

### Documentation

- [ ] **Heading titles**: Keep heading titles **short** so they render without wrapping in the sidebar.
- [ ] **Code blocks & diagrams**: Ensure code blocks and diagrams render correctly in both dark and light mode.
- [ ] **Media files**: Images and videos must:
  - Not be blurry
  - Be small in size
  - Use appropriate formats: `png`, `svg`, `webp`, `mp4` (avoid `gif`)
