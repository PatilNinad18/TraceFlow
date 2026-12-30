import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { MongoMemoryServer } from "mongodb-memory-server-core";
import { env } from "./config/env.js";

export async function developmentDatabase() {
  if (env.NODE_ENV === "production")
    throw new Error("Development mode requires a non-production environment");
  if (env.DEV_MONGODB_URI) {
    if (
      !/^mongodb:\/\/(?:127\.0\.0\.1|localhost):\d{1,5}\/tracelyt_dev$/.test(
        env.DEV_MONGODB_URI,
      )
    )
      throw new Error(
        "DEV_MONGODB_URI must use loopback and the tracelyt_dev database",
      );
    return { uri: env.DEV_MONGODB_URI };
  }

  const dbPath = resolve(import.meta.dirname, "../../.tracelyt-dev");
  await mkdir(dbPath, { recursive: true });
  const instance = await MongoMemoryServer.create({
    instance: {
      ip: "127.0.0.1",
      dbPath,
      storageEngine: "wiredTiger",
      dbName: "tracelyt_dev",
    },
  });
  return {
    uri: instance.getUri("tracelyt_dev"),
    stop: () => instance.stop({ doCleanup: false }),
  };
}
