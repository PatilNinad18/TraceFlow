import {
  Router,
  type Request,
  type Response,
  type RequestHandler,
} from "express";
import { parse } from "cookie";
import rateLimit from "express-rate-limit";
import { env } from "../config/env.js";
import { asyncRoute, ok } from "../middleware/http.js";
import { User } from "../models/auth.js";
import {
  authenticate,
  createSession,
  login,
  revokeSession,
  rotateSession,
  signup,
} from "../services/auth.js";
import { HttpError } from "../utils/errors.js";

declare module "express-serve-static-core" {
  interface Locals {
    userId: string;
  }
}

const secure =
  env.NODE_ENV === "production" || env.CLIENT_ORIGIN.startsWith("https://");
const prefix = secure ? "__Host-" : "";
const accessName = prefix + "tracelyt_access";
const refreshName = prefix + "tracelyt_refresh";
const options = {
  httpOnly: true,
  secure,
  sameSite: "strict" as const,
  path: "/",
};
function cookies(req: Request) {
  const values = parse(req.headers.cookie ?? "");
  return { access: values[accessName], refresh: values[refreshName] };
}
function setCookies(
  res: Response,
  tokens: Awaited<ReturnType<typeof createSession>>,
) {
  res.cookie(accessName, tokens.access, {
    ...options,
    maxAge: tokens.accessMaxAge,
  });
  res.cookie(refreshName, tokens.refresh, {
    ...options,
    maxAge: tokens.refreshMaxAge,
  });
}
function clearCookies(res: Response) {
  res.clearCookie(accessName, options);
  res.clearCookie(refreshName, options);
}

export const secureRequests: RequestHandler = (req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  res.vary("Cookie");
  // Cross-origin forms cannot send this header. Preflight is restricted to the exact frontend origin.
  if (
    !["GET", "HEAD", "OPTIONS"].includes(req.method) &&
    (req.get("Origin") !== env.CLIENT_ORIGIN ||
      req.get("X-Tracelyt-Request") !== "1")
  )
    return next(new HttpError(403, "Request origin or CSRF header rejected"));
  next();
};

export const protect: RequestHandler = (req, res, next) => {
  void authenticate(cookies(req).access)
    .then((userId) => {
      if (!userId) throw new HttpError(401, "Authentication required");
      res.locals.userId = userId;
      next();
    })
    .catch(next);
};

export const auth = Router();
auth.use(
  rateLimit({
    windowMs: 60000,
    limit: 150,
    message: { error: { message: "API request limit reached" } },
  }),
);
const credentialsLimit = () =>
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: { message: "Too many attempts. Try again later." } },
  });
const refreshLimit = rateLimit({
  windowMs: 60_000,
  limit: 30,
  message: {
    error: { message: "Too many session requests. Try again later." },
  },
});
function signIn(action: typeof signup, status: number) {
  return asyncRoute(async (req, res) => {
    const user = await action(req.body);
    const previous = cookies(req);
    await revokeSession(previous.access, previous.refresh);
    setCookies(res, await createSession(user.id));
    ok(res, { _id: user.id, name: user.name, email: user.email }, status);
  });
}
auth.post("/signup", credentialsLimit(), signIn(signup, 201));
auth.post("/login", credentialsLimit(), signIn(login, 200));
auth.get(
  "/me",
  protect,
  asyncRoute(async (_req, res) => {
    const user = await User.findOne({ _id: res.locals.userId })
      .select("name email")
      .lean();
    if (!user) throw new HttpError(401, "Authentication required");
    ok(res, user);
  }),
);
auth.post(
  "/refresh",
  refreshLimit,
  asyncRoute(async (req, res) => {
    const tokens = await rotateSession(cookies(req).refresh);
    if (!tokens) {
      clearCookies(res);
      throw new HttpError(401, "Session expired. Sign in again.");
    }
    setCookies(res, tokens);
    ok(res, { refreshed: true });
  }),
);
auth.post(
  "/logout",
  asyncRoute(async (req, res) => {
    const previous = cookies(req);
    await revokeSession(previous.access, previous.refresh);
    clearCookies(res);
    ok(res, { loggedOut: true });
  }),
);
