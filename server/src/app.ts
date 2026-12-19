import express from "express";
import helmet from "helmet";
import cors from "cors";
import rateLimit from "express-rate-limit";
import { api } from "./routes/api.js";
import { env } from "./config/env.js";
import { errorHandler } from "./middleware/http.js";
import { HttpError } from "./utils/errors.js";
export const app = express();
app.use(
  helmet(),
  cors({ origin: env.CLIENT_ORIGIN }),
  rateLimit({
    windowMs: 60000,
    limit: 150,
    message: { error: { message: "API request limit reached" } },
  }),
  express.json({ limit: "64kb" }),
);
app.use("/api", api);
app.use((_req, _res, next) => next(new HttpError(404, "Route not found")));
app.use(errorHandler);
