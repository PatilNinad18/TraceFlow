import mongoose, { Schema } from "mongoose";

const user = new Schema(
  {
    name: { type: String, required: true, trim: true },
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      unique: true,
    },
    passwordHash: { type: String, required: true, select: false },
  },
  { timestamps: true },
);
user.set("toJSON", {
  transform: (_doc, value) => ({
    _id: value._id,
    name: value.name,
    email: value.email,
  }),
});
export const User = mongoose.model("User", user);

const session = new Schema(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    refreshHash: { type: String, required: true, select: false },
    expiresAt: { type: Date, required: true, expires: 0 },
  },
  { timestamps: true },
);
export const RefreshSession = mongoose.model("RefreshSession", session);
