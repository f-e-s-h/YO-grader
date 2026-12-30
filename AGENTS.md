# YO Grader

Read `CLAUDE.md` before you do anything, then the `CLAUDE.md` in the folder you're working in. The rules there apply to every AI that works here, not only Claude.

## Code Review Rules

Only report things that would break the app, give wrong points, lose grades, leak the API key or stop updates. Skip style and naming. Start each comment with one plain sentence about what a user would notice.

### Points are right

- Flag changes that skip or weaken the checks in `server/grading/toGradingResult.ts`, or that let a score go over the task's maximum or differ from the sum of its parts. Students use these points to decide what to study.
  Safe path: every grade from the AI goes through `toGradingResult`.

### Saved grades survive

- Flag code that can lose, duplicate or overwrite grades: writing the grades file without the store in `server/storage.ts`, or taking grades from an import or another computer without `revisionProblem`.
  Safe path: change grades only through the store, and check everything that comes from outside.

### The API key stays private

- Flag any way the API key can end up in logs, responses, error messages, backups or sync files.
  Safe path: the key stays in `.env` and only the app's own page may change it.

### Old copies can still update

- Flag changes to `server/update/`, `latest.json` or the zip layout that an already installed copy couldn't handle. A broken update leaves people stuck on an old version.
  Safe path: keep exit codes 75 and 98 and the `ready` message, and keep reading the old layout.
