import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { parseArgs } from "node:util";
import { pathToFileURL } from "node:url";
import mongoose, { Types } from "mongoose";
import { env } from "./config/env.js";
import { legacyUrlIndex } from "./database.js";
import {
  Repository,
  Analysis,
  File,
  ArchiveFile,
  Issue,
} from "./models/index.js";
import { User } from "./models/auth.js";
import { idSchema } from "./validators/repository.js";

async function verifyBackup(file: string, expected: string) {
  const digest = createHash("sha256");
  for await (const chunk of createReadStream(file)) digest.update(chunk);
  if (digest.digest("hex") !== expected)
    throw new Error("Backup checksum mismatch");
}

async function prepareIndexes(apply: boolean) {
  const legacy = await legacyUrlIndex();
  console.log({
    legacyUrlIndex: legacy?.name ?? null,
    action: apply ? "prepare" : "preview",
  });
  if (!apply) return;
  await Repository.createIndexes();
  if (legacy) await Repository.collection.dropIndex(legacy.name!);
}

// Offline only. Never infer ownership from the GitHub owner, archive name or email.
export async function assignLegacy(
  repositoryId: string,
  userId: string,
  apply: boolean,
) {
  const repoId = new Types.ObjectId(idSchema.parse(repositoryId));
  const ownerId = new Types.ObjectId(idSchema.parse(userId));
  const session = await mongoose.startSession();
  try {
    const check = async () => {
      const user = await User.findOne({ _id: ownerId })
        .select("name email")
        .session(session)
        .lean();
      const repo = await Repository.collection.findOne(
        { _id: repoId, userId: { $exists: false } },
        { session },
      );
      if (!user || !repo)
        throw new Error("Account or unassigned repository missing");
      if (
        await Repository.exists({ userId: ownerId, url: repo.url }).session(
          session,
        )
      )
        throw new Error(
          "Account already has this URL. Resolve the conflict manually.",
        );
      const snapshots = await Analysis.collection
        .find({ repositoryId: repoId }, { session, projection: { _id: 1 } })
        .toArray();
      const children = [
        { collection: Analysis.collection, filter: { repositoryId: repoId } },
        {
          collection: File.collection,
          filter: { analysisId: { $in: snapshots.map((a) => a._id) } },
        },
        {
          collection: ArchiveFile.collection,
          filter: { repositoryId: repoId },
        },
        { collection: Issue.collection, filter: { repositoryId: repoId } },
      ];
      const counts: Record<string, number> = {};
      for (const { collection, filter } of children) {
        if (
          await collection.findOne(
            { ...filter, userId: { $exists: true } },
            { session },
          )
        )
          throw new Error(
            "A child already has ownership. Manual review required.",
          );
        counts[collection.name] = await collection.countDocuments(filter, {
          session,
        });
      }
      if (apply) {
        for (const { collection, filter } of children) {
          const result = await collection.updateMany(
            { ...filter, userId: { $exists: false } },
            { $set: { userId: ownerId } },
            { session },
          );
          if (result.modifiedCount !== counts[collection.name])
            throw new Error("Child records changed during migration");
        }
        const updated = await Repository.collection.updateOne(
          { _id: repoId, userId: { $exists: false } },
          { $set: { userId: ownerId } },
          { session },
        );
        if (updated.modifiedCount !== 1)
          throw new Error("Repository changed during migration");
      }
      return {
        repositoryId,
        repository: repo.name,
        url: repo.url,
        userId,
        email: user.email,
        counts,
      };
    };
    return apply ? await session.withTransaction(check) : await check();
  } finally {
    await session.endSession();
  }
}

async function main() {
  const { values: args } = parseArgs({
    options: {
      "prepare-indexes": { type: "boolean" },
      repository: { type: "string" },
      user: { type: "string" },
      backup: { type: "string" },
      sha256: { type: "string" },
      apply: { type: "boolean" },
      confirm: { type: "string" },
    },
  });
  const indexes = !!args["prepare-indexes"];
  if (indexes ? args.repository || args.user : !args.repository || !args.user)
    throw new Error("Choose --prepare-indexes or --repository ID --user ID");
  const apply = !!args.apply;
  if (apply) {
    if (!args.backup || !args.sha256)
      throw new Error("Provide --backup and --sha256");
    await verifyBackup(args.backup, args.sha256);
  }
  await mongoose.connect(env.MONGODB_URI, {
    autoCreate: false,
    autoIndex: false,
  });
  try {
    const database = mongoose.connection.name;
    const confirmation = indexes
      ? database
      : [database, args.repository, args.user].join(":");
    if (apply && args.confirm !== confirmation)
      throw new Error("Confirmation does not match the preview");
    console.log({ database, confirmation, apply });
    if (indexes) await prepareIndexes(apply);
    else console.log(await assignLegacy(args.repository!, args.user!, apply));
  } finally {
    await mongoose.disconnect();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main().catch((error) => {
    console.error(
      error instanceof mongoose.mongo.MongoError
        ? "Database operation failed. Check the target and transaction support."
        : error.message,
    );
    process.exitCode = 1;
  });
