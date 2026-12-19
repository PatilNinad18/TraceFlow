# Testing

Run npm test for both workspaces. Supertest validates the HTTP layer, GitHub calls are mocked, persistence orchestration tests stub Mongoose queries, and React Testing Library covers loading and errors. The reserved algorithm cases use test.todo until Code0 implementation. Set TEST_MONGODB_URI to a running MongoDB instance to enable isolated database integration tests (CI supplies a MongoDB service). Browser workflow verification also requires a running MongoDB instance. Do not count pending tests as passed.

## Foundation verification

The implemented server suite passed 12 tests with an isolated temporary MongoDB instance, including both persistence workflows. The client suite passed 2 tests. Eight algorithm cases remain pending. The sample workflow was also exercised in a browser, including dashboard data, source rendering, impact and cycle views, issue creation and updates, and snapshot history. No Code0 algorithm test result is claimed.
