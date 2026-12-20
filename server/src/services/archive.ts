import { createHash } from "node:crypto";
import { posix } from "node:path";
import { fromBuffer, type Entry, type ZipFile } from "yauzl";
import { env } from "../config/env.js";
import { ArchiveFile, Repository } from "../models/index.js";
import type { SourceFile } from "../analysis/types.js";
import { HttpError } from "../utils/errors.js";
import { isResolutionConfig } from "../analysis/resolution-config.js";

export const MAX_ARCHIVE_BYTES = 20 * 1024 * 1024;
const MAX_ARCHIVE_ENTRIES = 10_000;

/** Read supported source and resolution configuration in memory without extracting paths to disk. */
export async function readRepositoryArchive(
  buffer: Buffer,
): Promise<SourceFile[]> {
  if (!buffer.length)
    throw new HttpError(400, "Choose a non-empty ZIP archive");
  if (buffer.length > MAX_ARCHIVE_BYTES)
    throw new HttpError(413, "ZIP archive exceeds 20 MB");
  const zip = await new Promise<ZipFile>((resolve, reject) => {
    fromBuffer(
      buffer,
      {
        lazyEntries: true,
        autoClose: false,
        strictFileNames: true,
        validateEntrySizes: true,
      },
      (error, file) =>
        error || !file
          ? reject(new HttpError(400, "Invalid or unsupported ZIP archive"))
          : resolve(file),
    );
  });
  const files: SourceFile[] = [];
  const seen = new Set<string>();
  let totalBytes = 0;
  let sourceCount = 0;
  try {
    if (zip.entryCount > MAX_ARCHIVE_ENTRIES)
      throw new HttpError(422, "ZIP contains too many entries");
    async function readEntry(entry: Entry) {
      const path = posix.normalize(entry.fileName).replace(/^\.\//, "");
      if (
        path.includes("\0") ||
        posix.isAbsolute(path) ||
        path === ".." ||
        path.startsWith("../")
      )
        throw new HttpError(400, "ZIP contains an unsafe source path");
      if (
        path.endsWith("/") ||
        path.startsWith("__MACOSX/") ||
        !(/\.(?:[cm]?[jt]s|[jt]sx)$/i.test(path) || isResolutionConfig(path)) ||
        /(^|\/)(node_modules|dist|build|coverage|generated|vendor|\.next|\.git)(\/|$)|\.min\./i.test(
          path,
        )
      )
        return;
      const unixMode = (entry.externalFileAttributes >>> 16) & 0o170000;
      if (unixMode === 0o120000) return;
      if (path.length > 1024 || seen.has(path))
        throw new HttpError(
          422,
          "ZIP contains invalid or duplicate source paths",
        );
      seen.add(path);
      if (!isResolutionConfig(path)) sourceCount++;
      totalBytes += entry.uncompressedSize;
      if (
        sourceCount > env.MAX_FILES ||
        entry.uncompressedSize > env.MAX_FILE_BYTES ||
        totalBytes > env.MAX_TOTAL_BYTES
      )
        throw new HttpError(422, "ZIP exceeds configured source limits");
      const stream = await new Promise<NodeJS.ReadableStream>(
        (resolve, reject) =>
          zip.openReadStream(entry, (error, stream) =>
            error || !stream
              ? reject(new HttpError(400, "ZIP entry could not be read"))
              : resolve(stream),
          ),
      );
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const chunk of stream) {
        const data = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        size += data.length;
        if (size > entry.uncompressedSize || size > env.MAX_FILE_BYTES)
          throw new HttpError(
            422,
            "ZIP entry exceeds configured source limits",
          );
        chunks.push(data);
      }
      const data = Buffer.concat(chunks);
      if (data.includes(0)) return;
      try {
        files.push({
          path,
          size,
          content: new TextDecoder("utf-8", { fatal: true }).decode(data),
        });
      } catch {
        /* Binary entries are excluded. */
      }
    }
    await new Promise<void>((resolve, reject) => {
      zip.on("error", reject);
      zip.on("end", resolve);
      zip.on("entry", (entry: Entry) => {
        void readEntry(entry).then(() => zip.readEntry(), reject);
      });
      zip.readEntry();
    });
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(400, "Invalid or unsupported ZIP archive");
  } finally {
    zip.close();
  }
  if (!files.some((file) => !isResolutionConfig(file.path)))
    throw new HttpError(
      422,
      "ZIP contains no supported JavaScript or TypeScript source files",
    );
  return files;
}

export async function importArchive(name: string, buffer: Buffer) {
  const files = await readRepositoryArchive(buffer);
  const sha = createHash("sha256").update(buffer).digest("hex");
  const url = `archive:${sha}`;
  const existing = await Repository.findOne({ url });
  if (existing) {
    // An archive imported by an older version may lack its configuration files.
    const configs = files.filter((file) => isResolutionConfig(file.path));
    if (configs.length)
      await ArchiveFile.bulkWrite(
        configs.map((file) => ({
          updateOne: {
            filter: { repositoryId: existing.id, path: file.path },
            update: { $setOnInsert: { ...file, repositoryId: existing.id } },
            upsert: true,
          },
        })),
      );
    return existing;
  }
  const repo = new Repository({
    url,
    source: "archive",
    name: name.replace(/\.zip$/i, ""),
    owner: "Local",
    branch: "archive",
    description: "Uploaded repository archive",
  });
  try {
    await ArchiveFile.insertMany(
      files.map((file) => ({ ...file, repositoryId: repo.id })),
    );
    return await repo.save();
  } catch (error) {
    await ArchiveFile.deleteMany({ repositoryId: repo.id });
    if (error instanceof Error && "code" in error && error.code === 11000) {
      const duplicate = await Repository.findOne({ url });
      if (duplicate) return duplicate;
    }
    throw error;
  }
}
