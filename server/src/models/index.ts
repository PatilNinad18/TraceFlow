import mongoose, { Schema } from "mongoose";
import { analysisStages } from "../analysis/types.js";
const options = { timestamps: true };
const userId = {
  type: Schema.Types.ObjectId,
  required: true,
  ref: "User",
  immutable: true,
};
const repositorySchema = new Schema(
  {
    userId,
    url: { type: String, required: true },
    name: String,
    owner: String,
    description: String,
    branch: String,
    demo: { type: Boolean, default: false },
    source: { type: String, enum: ["github", "archive"], default: "github" },
  },
  options,
);
repositorySchema.index(
  { userId: 1, url: 1 },
  {
    unique: true,
    partialFilterExpression: { userId: { $type: "objectId" } },
  },
);
repositorySchema.index({ userId: 1, updatedAt: -1 });
export const Repository = mongoose.model("Repository", repositorySchema);
export const Analysis = mongoose.model(
  "Analysis",
  new Schema(
    {
      userId,
      repositoryId: {
        type: Schema.Types.ObjectId,
        required: true,
        index: true,
      },
      sha: String,
      status: {
        type: String,
        enum: ["running", "complete", "incomplete", "failed"],
        required: true,
      },
      message: String,
      stage: { type: String, enum: analysisStages },
      scannedFiles: Number,
      totalFiles: Number,
      fileCount: { type: Number, default: 0 },
      edgeCount: { type: Number, default: 0 },
      cycleCount: { type: Number, default: 0 },
      edges: [{ source: String, target: String, _id: false }],
      cycles: [{ path: [String], length: Number, _id: false }],
    },
    options,
  ),
);
Analysis.schema.index({ userId: 1, repositoryId: 1, createdAt: -1 });
Analysis.schema.index({ userId: 1, createdAt: -1 });
const fileSchema = new Schema({
  userId,
  analysisId: { type: Schema.Types.ObjectId, required: true, index: true },
  path: String,
  size: Number,
  content: String,
  imports: [
    {
      specifier: String,
      kind: String,
      mode: String,
      context: String,
      _id: false,
    },
  ],
});
fileSchema.index({ userId: 1, analysisId: 1, path: 1 }, { unique: true });
export const File = mongoose.model("File", fileSchema);
const archiveFileSchema = new Schema({
  userId,
  repositoryId: { type: Schema.Types.ObjectId, required: true, index: true },
  path: { type: String, required: true },
  size: { type: Number, required: true },
  content: { type: String, default: "" },
});
archiveFileSchema.index(
  { userId: 1, repositoryId: 1, path: 1 },
  { unique: true },
);
export const ArchiveFile = mongoose.model("ArchiveFile", archiveFileSchema);
export const Issue = mongoose.model(
  "Issue",
  new Schema(
    {
      userId,
      repositoryId: {
        type: Schema.Types.ObjectId,
        required: true,
        index: true,
      },
      title: { type: String, required: true },
      description: String,
      priority: String,
      category: {
        type: String,
        enum: ["General", "Dependency", "Architecture", "Maintenance", "Other"],
        default: "General",
      },
      status: String,
      files: [String],
    },
    options,
  ),
);
Issue.schema.index({ userId: 1, repositoryId: 1, updatedAt: -1 });
Issue.schema.index({ userId: 1, status: 1 });
