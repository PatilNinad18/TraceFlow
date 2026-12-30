import express from "express";
import helmet from "helmet";
import cors from "cors";
import { api } from "./routes/api.js";
import { env } from "./config/env.js";
import { errorHandler } from "./middleware/http.js";
import { HttpError } from "./utils/errors.js";
export const app = express();
if (env.NODE_ENV === "production") app.set("trust proxy", 1);
app.use(
  helmet(),
  cors({
    origin: env.CLIENT_ORIGIN,
    credentials: true,
    allowedHeaders: ["Content-Type", "X-Tracelyt-Request"],
  }),
);
app.use("/api", api);
app.use((_req, _res, next) => next(new HttpError(404, "Route not found")));
app.use(errorHandler);
