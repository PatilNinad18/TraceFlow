import { expect, test } from "vitest";
import { assertTestDatabaseUri } from "./test-database.js";

test.each(["mongodb://127.0.0.1:27018", "mongodb://localhost:27017/"])(
  "accepts a standalone loopback test URI",
  (uri) => {
    expect(() => assertTestDatabaseUri(uri)).not.toThrow();
  },
);

test.each([
  "mongodb+srv://example.invalid/traceflow",
  "mongodb://example.invalid:27017",
  "mongodb://127.0.0.1:27017/traceflow",
  "mongodb://127.0.0.1:27017/?replicaSet=production",
  "mongodb://user:password@127.0.0.1:27017",
  "mongodb://127.0.0.1:27017,example.invalid:27017",
])("rejects unsafe test database URI %s", (uri) => {
  expect(() => assertTestDatabaseUri(uri)).toThrow("dedicated loopback");
});
