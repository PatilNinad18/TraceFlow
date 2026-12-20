import { z } from "zod";
import { idSchema } from "./repository.js";
export const issueCategory = z.enum([
  "General",
  "Dependency",
  "Architecture",
  "Maintenance",
  "Other",
]);
export const issueInput = z.object({
  repositoryId: idSchema,
  title: z.string().trim().min(1).max(200),
  description: z.string().max(10000).default(""),
  priority: z.enum(["Low", "Medium", "High", "Critical"]).default("Medium"),
  category: issueCategory.default("General"),
  status: z.enum(["Open", "In Progress", "Resolved"]).default("Open"),
  files: z.array(z.string().min(1).max(1024)).max(100).default([]),
});
export const issueUpdate = z
  .object({
    title: z.string().trim().min(1).max(200).optional(),
    description: z.string().max(10000).optional(),
    priority: z.enum(["Low", "Medium", "High", "Critical"]).optional(),
    category: issueCategory.optional(),
    status: z.enum(["Open", "In Progress", "Resolved"]).optional(),
    files: z.array(z.string().min(1).max(1024)).max(100).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, "Provide an update");
