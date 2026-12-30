import dotenv from "dotenv";
import { z } from "zod";
import { resolve } from "node:path";
import { randomBytes } from "node:crypto";
dotenv.config({ path: resolve(process.cwd(), "../.env") });
dotenv.config();
export const env = z
  .object({
    PORT: z.coerce.number().int().positive().default(4000),
    MONGODB_URI: z.string().default("mongodb://127.0.0.1:27017/traceflow"),
    DEV_MONGODB_URI: z.string().optional(),
    CLIENT_ORIGIN: z
      .url()
      .default("http://localhost:5173")
      .transform((value) => new URL(value).origin),
    JWT_SECRET: z
      .string()
      .min(32)
      .refine(
        (value) => new Set(value).size >= 12,
        "Use a randomly generated JWT_SECRET",
      ),
    NODE_ENV: z.string().default("development"),
    GITHUB_TOKEN: z.string().optional(),
    MAX_FILES: z.coerce.number().int().positive().max(1000).default(150),
    MAX_FILE_BYTES: z.coerce
      .number()
      .int()
      .positive()
      .max(1000000)
      .default(150000),
    MAX_TOTAL_BYTES: z.coerce
      .number()
      .int()
      .positive()
      .max(12000000)
      .default(5000000),
  })
  .parse({
    ...process.env,
    JWT_SECRET: process.env.VITEST
      ? randomBytes(48).toString("hex")
      : process.env.JWT_SECRET,
  });
if (env.NODE_ENV === "production" && !env.CLIENT_ORIGIN.startsWith("https://"))
  throw new Error("Production requires an HTTPS CLIENT_ORIGIN");
