import mongoose from "mongoose";
import { expect, test } from "vitest";
import {
  connectDatabase,
  databaseDiagnostic,
  legacyIndexMessage,
} from "../database.js";
import { closeTestDatabase, connectTestDatabase } from "./test-database.js";

test("diagnostics report network codes without leaking driver messages or server addresses", () => {
  const secret = "mongodb+srv://private:password@host.example";
  const tls = Object.assign(new Error(secret), {
    code: "ERR_SSL_TLSV1_ALERT_INTERNAL_ERROR",
  });
  const error = new mongoose.Error.MongooseServerSelectionError(secret);
  Object.assign(error, {
    reason: {
      servers: new Map([
        [secret, { error: new Error(secret, { cause: tls }) }],
      ]),
    },
  });
  expect(databaseDiagnostic(error)).toBe(
    "MongooseServerSelectionError / ERR_SSL_TLSV1_ALERT_INTERNAL_ERROR",
  );
  expect(
    databaseDiagnostic(Object.assign(new Error(secret), { code: secret })),
  ).toBe("Unknown database error");
});

const uri = process.env.TEST_MONGODB_URI;
test.skipIf(!uri)(
  "read-only diagnostics and the legacy guard leave existing indexes untouched",
  async () => {
    const dbName = await connectTestDatabase(uri!, false);
    const target = uri!.replace(/\/$/, "") + "/" + dbName;
    try {
      await mongoose.connection
        .db!.collection("repositories")
        .createIndex({ url: 1 }, { unique: true });
      await mongoose.disconnect();
      for (const inspectOnly of [true, false]) {
        await expect(connectDatabase(target, inspectOnly)).rejects.toThrow(
          legacyIndexMessage,
        );
        const db = mongoose.connection.db!;
        expect(
          (await db.listCollections().toArray()).map((c) => c.name),
        ).toEqual(["repositories"]);
        expect(
          (await db.collection("repositories").indexes()).map(
            (index) => index.name,
          ),
        ).toEqual(["_id_", "url_1"]);
        if (inspectOnly) await mongoose.disconnect();
      }
    } finally {
      if (!mongoose.connection.readyState)
        await mongoose.connect(target, { autoCreate: false, autoIndex: false });
      await closeTestDatabase(dbName);
    }
  },
  20000,
);
