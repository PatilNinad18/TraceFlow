import { z } from "zod";
export const githubUrl = z
  .string()
  .trim()
  .regex(
    /^https:\/\/github\.com\/[A-Za-z0-9-]+\/[A-Za-z0-9_.-]+\/?$/,
    "Enter an HTTPS github.com repository URL",
  )
  .transform((value) => value.replace(/\/$/, "").replace(/\.git$/, ""))
  .refine(
    (value) => !["", ".", ".."].includes(value.split("/").at(-1)!),
    "Invalid repository name",
  );
export const repositoryInput = z.object({ url: githubUrl });
export const idSchema = z
  .string()
  .regex(/^[a-f0-9]{24}$/i, "Invalid resource ID");
export const pageSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(1000).default(100),
});
