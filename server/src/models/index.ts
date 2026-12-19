import mongoose, { Schema } from "mongoose";
const options = { timestamps: true };
export const Repository = mongoose.model(
  "Repository",
  new Schema(
    {
      url: { type: String, unique: true, required: true },
      name: String,
      owner: String,
      description: String,
      branch: String,
      demo: { type: Boolean, default: false },
    },
    options,
  ),
);
export const Analysis = mongoose.model(
  "Analysis",
  new Schema(
    {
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
      fileCount: { type: Number, default: 0 },
      edgeCount: { type: Number, default: 0 },
      cycleCount: { type: Number, default: 0 },
      edges: [{ source: String, target: String, _id: false }],
      cycles: [{ path: [String], length: Number, _id: false }],
    },
    options,
  ),
);
const fileSchema = new Schema({
  analysisId: { type: Schema.Types.ObjectId, required: true, index: true },
  path: String,
  size: Number,
  content: String,
  imports: [{ specifier: String, kind: String, _id: false }],
});
fileSchema.index({ analysisId: 1, path: 1 }, { unique: true });
export const File = mongoose.model("File", fileSchema);
export const Issue = mongoose.model(
  "Issue",
  new Schema(
    {
      repositoryId: {
        type: Schema.Types.ObjectId,
        required: true,
        index: true,
      },
      title: { type: String, required: true },
      description: String,
      priority: String,
      status: String,
      files: [String],
    },
    options,
  ),
);
