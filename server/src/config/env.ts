import dotenv from "dotenv";
import { z } from "zod";
import { resolve } from "node:path";
dotenv.config({ path: resolve(process.cwd(), "../.env") });
dotenv.config();
export const env = z
  .object({
    PORT: z.coerce.number().int().positive().default(4000),
    MONGODB_URI: z.string().default("mongodb://127.0.0.1:27017/traceflow"),
    CLIENT_ORIGIN: z.string().default("http://localhost:5173"),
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
  .parse(process.env);
