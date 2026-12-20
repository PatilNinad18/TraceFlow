import type { Request, Response, NextFunction } from "express";
import { ZodError } from "zod";
import { HttpError } from "../utils/errors.js";
export const asyncRoute =
  (fn: (req: Request, res: Response) => unknown) =>
  (req: Request, res: Response, next: NextFunction) =>
    Promise.resolve()
      .then(() => fn(req, res))
      .catch(next);
export function ok(res: Response, data: unknown, status = 200) {
  return res.status(status).json({ data });
}
export function errorHandler(
  error: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
) {
  if (error instanceof Error && "status" in error) {
    if (error.status === 415) {
      res
        .status(415)
        .json({
          error: { message: "Unsupported request content type or encoding" },
        });
      return;
    }
    if (error.status === 413) {
      res.status(413).json({ error: { message: "Request body is too large" } });
      return;
    }
    if (error instanceof SyntaxError && error.status === 400) {
      res
        .status(400)
        .json({ error: { message: "Malformed JSON request body" } });
      return;
    }
  }
  const status =
    error instanceof ZodError
      ? 400
      : error instanceof HttpError
        ? error.status
        : 500;
  const message =
    error instanceof ZodError
      ? error.issues.map((i) => i.message).join("; ")
      : error instanceof HttpError
        ? error.message
        : "Unexpected server error";
  res.status(status).json({ error: { message } });
}
