# Testing

Run `npm test` for both workspaces. Supertest covers the API with mocked GitHub calls. Algorithm tests exercise real parser, resolver, reverse BFS and cycle detection implementations. React Testing Library checks frontend states.

## Local MongoDB integration tests

The database suite is skipped unless `TEST_MONGODB_URI` is set. CI supplies its own MongoDB service. For local tests, run a dedicated disposable instance in Docker (port 27018 keeps it separate from the normal local development database):

```sh
docker run --rm -d --name traceflow-test-mongo -p 127.0.0.1:27018:27017 --tmpfs /data/db mongo:7
```

PowerShell:

```powershell
$env:TEST_MONGODB_URI = "mongodb://127.0.0.1:27018"
npm test
```

CMD:

```cmd
set TEST_MONGODB_URI=mongodb://127.0.0.1:27018
npm test
```

For Bash, use `export TEST_MONGODB_URI=mongodb://127.0.0.1:27018` before running tests.

The suite rejects Atlas URLs, remote hosts, credentials, database names and URI options. It opens a new Mongoose connection with a unique `traceflow_test_<random>` database name. Cleanup checks the exact database name before dropping it. Tests connect exclusively through `TEST_MONGODB_URI`. Use a dedicated MongoDB process with a separate data directory and port.

## Live GitHub workflow

This opt-in smoke test uses the real GitHub REST API with the backend `GITHUB_TOKEN` from the environment or root `.env`, when configured. It verifies repository import, a complete analysis snapshot, file metadata, edges, cycles, impact, issue CRUD, and history in the isolated database. It prints the observed results and closes the test database.

```sh
npm run test:live -w server -- https://github.com/owner/repository
```

The live test requires the same `TEST_MONGODB_URI` and a public repository within the configured source and graph limits. GitHub availability and limits can affect the result.

When finished with your disposable test container, stop it with `docker stop traceflow-test-mongo`.

## Independent review verification

- The initial local baseline reported 40 server tests and 2 client tests passing, with 3 database tests skipped because no test URI was configured.
- With a disposable MongoDB instance, the reviewed server suite passed all 55 tests, including persistence and database isolation cases. The client suite passed all 6 tests, including graph filters and exact cycle highlighting using a mocked React Flow renderer, snapshot navigation, and issue changes.
- A real GitHub smoke test completed for `PatilNinad18/TimeBoard` at commit `c2dc04af19181eada7985190a919bcd0d2fef986`. Observed results were 84 files, 111 edges, and zero detected cycles. `backend/db/database.js` had 14 direct and 2 transitive dependents at a maximum depth of 2. Issue CRUD and analysis history passed in the disposable database.
- The same live workflow completed for `PatilNinad18/TraceFlow` at commit `af3b7a8b31319d0d3ab263dd68f1099413fcd93f`, with 41 files, 70 edges and zero cycles. `client/src/layouts/Sidebar.tsx` had 1 direct and 1 transitive dependent at a maximum depth of 2. Issue CRUD and history passed again.
- The isolated application started, but the browser control connection failed to attach. Component tests covered application logic. Visual layout and native Monaco/React Flow gestures remain outstanding for this review.

## Product redesign verification

- The updated server suite passed 63 tests with an isolated MongoDB process, including ZIP validation, archive persistence, asynchronous analysis, reanalysis, cleanup and real analysis stage ordering.
- The frontend suite passed 12 tests covering GitHub and ZIP onboarding, graph style switching, module expansion, filtering, impact and cycle views, issue management, errors and saved snapshots.
- The new asynchronous GitHub workflow completed for TimeBoard at commit `c2dc04af19181eada7985190a919bcd0d2fef986` with 84 files, 111 dependency edges and zero cycles. Polling observed `fetching`, `scanning`, `preparing` and `complete`. Faster intermediate engine stages are independently covered by the stage-order test. Impact, issue and history checks passed.
- The isolated Vite preview served the frontend, source module, API health and dashboard successfully. Browser attachment timed out, leaving the manual visual and native gesture walkthrough outstanding.

## Final submission verification

- A fresh run of `npm test` against a disposable loopback MongoDB instance passed all 65 backend tests and all 18 frontend tests, with zero skipped tests. Coverage includes configured import aliases, literal dynamic and CommonJS imports, force-directed graph metrics and highlighting, repository workflows and database isolation.
- `npm run lint`, `npm run typecheck` and `npm run build` completed successfully for the submission checkout.
- The real GitHub repository analysis counts reported above remain tied to their recorded commit SHAs. The README screenshots are user-supplied captures of the running application.

## Multi-language verification

- The expanded backend suite passed all 72 tests against disposable loopback MongoDB, including mixed-language graph, impact, cycle, GitHub import and ZIP persistence coverage. No tests were skipped.
- The frontend suite passed all 27 tests using one test worker. An initial concurrent run encountered two worker startup timeouts. The subsequent run completed without errors.
- ESLint, TypeScript checks and production builds passed in both workspaces. Vite reported its large-chunk warning for the editor and application bundles.
- A local mixed Python and JavaScript/TypeScript portfolio checkout was analyzed directly by the engine, producing 59 source files (7 Python), 89 resolved edges (10 Python) and two cycles. The result included `backend/app.py` importing `backend/answer.py` and `backend/answer.py` importing `backend/planning.py`.

## Multi-user verification

- The complete suite passed 80 backend tests and 30 frontend tests with no skips. The separate production-cookie backend run also passed all 80 tests.
- Supertest verified signup, login, generic credential errors, normalized emails, CSRF checks, expired credentials, refresh replay, logout and throttling. Two accounts independently imported the same GitHub URL, ZIP and demo. Direct resource IDs, mutations, dashboard totals and history were tested for isolation.
- The frontend tests exercised session restoration, protected navigation, signup validation, empty workspaces, account switching and concurrent refresh requests.
- A disposable replica set with synthetic records verified the index replacement, read-only migration preview and transactional assignment of all five owned collections. Existing unassigned data remained hidden during the isolation tests.
- Lint, TypeScript and both production builds passed. A local Vite preview proxied requests to the compiled Express application with isolated MongoDB. It verified the landing page, anonymous rejection, signup, both production cookie headers, profile retrieval, the empty dashboard and logout revocation.

## Password policy

The signup tests cover the 7, 8, 1,024 and 1,025 character boundaries, common choices, breached passwords, padded hash ranges and unavailable or malformed responses. The breach API is mocked during automated tests. Database tests verify login with an existing bcrypt hash, long Unicode passwords and rejection of a different suffix beyond the first 72 bytes. Frontend tests cover the signup hint, validation and server error feedback.
