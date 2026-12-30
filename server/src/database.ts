import mongoose from "mongoose";
import { User, RefreshSession } from "./models/auth.js";
import {
  Repository,
  Analysis,
  File,
  ArchiveFile,
  Issue,
} from "./models/index.js";

export const legacyIndexMessage =
  "Legacy URL index requires the offline ownership migration";

export async function legacyUrlIndex() {
  try {
    const indexes = await Repository.collection.indexes();
    return indexes.find(
      (index) =>
        index.unique &&
        index.key.url === 1 &&
        Object.keys(index.key).length === 1,
    );
  } catch (error) {
    // An empty development database has no repositories collection yet.
    if (error instanceof mongoose.mongo.MongoServerError && error.code === 26)
      return undefined;
    throw error;
  }
}

export async function connectDatabase(uri: string, inspectOnly = false) {
  // Prevent implicit index creation before inspecting the target, including in diagnostic mode.
  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 10000,
    autoIndex: false,
    autoCreate: false,
  });
  if (await legacyUrlIndex()) throw new Error(legacyIndexMessage);
  if (inspectOnly) return;
  for (const model of [
    User,
    RefreshSession,
    Repository,
    Analysis,
    File,
    ArchiveFile,
    Issue,
  ]) {
    try {
      await model.createIndexes();
    } catch (error) {
      throw new IndexInitializationError(model.modelName, error);
    }
  }
}

class IndexInitializationError extends Error {
  constructor(
    readonly modelName: string,
    cause: unknown,
  ) {
    super("Index initialization failed", { cause });
  }
}

const errorNames = new Set([
  "MongoServerSelectionError",
  "MongooseServerSelectionError",
  "MongoNetworkError",
  "MongoServerError",
  "MongoParseError",
  "MongoNetworkTimeoutError",
  "MongoAuthenticationError",
]);
const networkCodes = new Set([
  "ERR_SSL_TLSV1_ALERT_INTERNAL_ERROR",
  "ERR_SSL_WRONG_VERSION_NUMBER",
  "ERR_TLS_CERT_ALTNAME_INVALID",
  "CERT_HAS_EXPIRED",
  "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
  "ECONNREFUSED",
  "ECONNRESET",
  "ENOTFOUND",
  "EAI_AGAIN",
  "ETIMEDOUT",
  "ENETUNREACH",
]);

// Driver messages, topology addresses, index values and connection details can contain secrets.
export function databaseDiagnostic(error: unknown): string {
  if (!(error instanceof Error)) return "Unknown database error";
  if (error.message === legacyIndexMessage) return legacyIndexMessage;
  if (error instanceof IndexInitializationError)
    return (
      "Index initialization for " +
      error.modelName +
      " failed. " +
      databaseDiagnostic(error.cause)
    );
  const details = new Set<string>();
  const inspect = (cause: unknown) => {
    if (!(cause instanceof Error)) return;
    if (errorNames.has(cause.name)) details.add(cause.name);
    if ("code" in cause) {
      if (typeof cause.code === "number" && Number.isSafeInteger(cause.code))
        details.add("MongoDB code " + cause.code);
      if (typeof cause.code === "string" && networkCodes.has(cause.code))
        details.add(cause.code);
    }
  };
  inspect(error);
  inspect(error.cause);
  if (
    "reason" in error &&
    (error instanceof mongoose.Error.MongooseServerSelectionError ||
      error instanceof mongoose.mongo.MongoServerSelectionError)
  ) {
    const topology = error.reason as {
      servers?: Map<string, { error?: Error }>;
    };
    for (const server of topology?.servers?.values() ?? []) {
      inspect(server.error);
      inspect(server.error?.cause);
    }
  }
  return [...details].join(" / ") || "Unknown database error";
}
