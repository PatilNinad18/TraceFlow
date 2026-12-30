import mongoose from "mongoose";
import { app } from "./app.js";
import { env } from "./config/env.js";
import {
  connectDatabase,
  databaseDiagnostic,
  legacyIndexMessage,
} from "./database.js";

const dev = process.argv.includes("--dev");
const diagnose = process.argv.includes("--diagnose");
let stopLocal: (() => Promise<unknown>) | undefined;

async function closeDatabase() {
  await mongoose.disconnect();
  await stopLocal?.();
}

async function start() {
  let uri = env.MONGODB_URI;
  if (dev) {
    const { developmentDatabase } = await import("./development.js");
    const database = await developmentDatabase();
    uri = database.uri;
    stopLocal = database.stop;
    console.log(
      "Using isolated MongoDB database tracelyt_dev on loopback port " +
        new URL(uri).port,
    );
  }
  await connectDatabase(uri, diagnose);
  if (diagnose) {
    console.log("Read-only MongoDB connection and legacy index check passed.");
    await closeDatabase();
    return;
  }
  const server = app.listen(env.PORT, () =>
    console.log("Tracelyt API listening on " + env.PORT),
  );
  const shutdown = () => server.close(() => void closeDatabase());
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
}

start().catch(async (error) => {
  const diagnostic = databaseDiagnostic(error);
  console.error(
    env.NODE_ENV !== "production" || diagnostic === legacyIndexMessage
      ? "MongoDB startup failed. " + diagnostic
      : "MongoDB startup failed. Check the database connection and indexes.",
  );
  await closeDatabase();
  process.exitCode = 1;
});
