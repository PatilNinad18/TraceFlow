import { randomUUID } from "node:crypto";
import mongoose from "mongoose";

/** Accept only a standalone loopback URI, without credentials, options or a database name. */
export function assertTestDatabaseUri(uri: string) {
  if (
    !/^mongodb:\/\/(?:127\.0\.0\.1|localhost|\[::1\]):\d{1,5}\/?$/.test(uri)
  ) {
    throw new Error(
      "TEST_MONGODB_URI must target a dedicated loopback MongoDB instance without a database name or credentials",
    );
  }
}

export async function connectTestDatabase(uri: string, initializeModels = true) {
  assertTestDatabaseUri(uri);
  if (mongoose.connection.readyState !== 0)
    throw new Error(
      "Test database requires a new, disconnected Mongoose connection",
    );
  const dbName = `traceflow_test_${randomUUID().replaceAll("-", "")}`;
  await mongoose.connect(uri, {
    dbName,
    serverSelectionTimeoutMS: 5000,
    autoCreate: initializeModels,
    autoIndex: initializeModels,
  });
  if (mongoose.connection.name !== dbName) {
    await mongoose.disconnect();
    throw new Error("Unexpected test database name");
  }
  return dbName;
}

export async function closeTestDatabase(dbName: string) {
  try {
    if (
      !/^traceflow_test_[a-f0-9]{32}$/.test(dbName) ||
      mongoose.connection.name !== dbName
    )
      throw new Error(
        "Refusing to drop a database other than the isolated test database",
      );
    await mongoose.connection.dropDatabase();
  } finally {
    await mongoose.disconnect();
  }
}
