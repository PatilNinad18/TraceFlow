import { createHash, randomUUID } from "node:crypto";
import { Types } from "mongoose";
import { compare, genSalt, getSalt, hash } from "bcryptjs";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { env } from "../config/env.js";
import { RefreshSession, User } from "../models/auth.js";
import { HttpError } from "../utils/errors.js";
import { checkPassword } from "./password-check.js";

const email = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .email("Enter a valid email address");
const password = z
  .string()
  .min(1)
  .refine(
    (value) => [...value].length <= 1024,
    "Use at most 1,024 characters.",
  );
const loginInput = z.object({ email, password }).strict();
const signupInput = loginInput
  .extend({
    name: z.string().trim().min(1, "Enter your name").max(100),
    password: password.refine(
      (value) => [...value].length >= 8,
      "Use at least 8 characters.",
    ),
    confirmPassword: z.string(),
  })
  .strict()
  .refine(
    (value) => value.password === value.confirmPassword,
    "Passwords must match",
  );

const workFactor = 12;
const longPasswordPrefix = "bcrypt-sha384-v1:";

// Bind the full password to its unique bcrypt salt before encoding it as 64 ASCII bytes.
function longPasswordInput(password: string, salt: string) {
  return createHash("sha384").update(salt).update(password).digest("base64");
}

async function hashPassword(password: string) {
  if (Buffer.byteLength(password) <= 72) return hash(password, workFactor);
  const salt = await genSalt(workFactor);
  return (
    longPasswordPrefix + (await hash(longPasswordInput(password, salt), salt))
  );
}

async function verifyPassword(password: string, stored: string) {
  if (stored.startsWith(longPasswordPrefix)) {
    const bcryptHash = stored.slice(longPasswordPrefix.length);
    return compare(
      longPasswordInput(password, getSalt(bcryptHash)),
      bcryptHash,
    );
  }
  // Never allow a longer input to authenticate by matching only a legacy hash's prefix.
  const matches = await compare(password, stored);
  return Buffer.byteLength(password) <= 72 && matches;
}

const dummyHash = hash(randomUUID(), workFactor);
const invalidLogin = () => new HttpError(401, "Invalid email or password");
export async function signup(body: unknown) {
  const input = signupInput.parse(body);
  await checkPassword(input.password);
  const passwordHash = await hashPassword(input.password);
  try {
    return await User.create({
      name: input.name,
      email: input.email,
      passwordHash,
    });
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === 11000)
      throw new HttpError(
        409,
        "Unable to register this email. Try signing in.",
      );
    throw error;
  }
}

export async function login(body: unknown) {
  const input = loginInput.safeParse(body);
  if (!input.success) throw invalidLogin();
  const user = await User.findOne({ email: input.data.email }).select(
    "+passwordHash",
  );
  const matches = await verifyPassword(
    input.data.password,
    user?.passwordHash ?? (await dummyHash),
  );
  if (!user || !matches) throw invalidLogin();
  return user;
}

const accessSeconds = 15 * 60;
const sessionSeconds = 30 * 24 * 60 * 60;
const digest = (token: string) =>
  createHash("sha256").update(token).digest("hex");
const claims = z.object({
  sub: z.string().regex(/^[a-f0-9]{24}$/),
  sid: z.string().regex(/^[a-f0-9]{24}$/),
  exp: z.number().int(),
});
const issuer = "tracelyt";
type TokenKind = "access" | "refresh";
function sign(kind: TokenKind, userId: string, sid: string, exp: number) {
  return jwt.sign({ sid, exp }, env.JWT_SECRET, {
    algorithm: "HS256",
    subject: userId,
    issuer,
    audience: kind,
    jwtid: randomUUID(),
  });
}
function verify(token: string | undefined, kind: TokenKind) {
  if (!token) return null;
  try {
    return claims.parse(
      jwt.verify(token, env.JWT_SECRET, {
        algorithms: ["HS256"],
        issuer,
        audience: kind,
      }),
    );
  } catch {
    return null;
  }
}
function credentials(userId: string, sid: string, exp: number) {
  const now = Math.floor(Date.now() / 1000);
  const accessExp = Math.min(now + accessSeconds, exp);
  return {
    access: sign("access", userId, sid, accessExp),
    refresh: sign("refresh", userId, sid, exp),
    accessMaxAge: (accessExp - now) * 1000,
    refreshMaxAge: (exp - now) * 1000,
  };
}

export async function createSession(userId: string) {
  const sid = new Types.ObjectId();
  const exp = Math.floor(Date.now() / 1000) + sessionSeconds;
  const tokens = credentials(userId, sid.toString(), exp);
  await RefreshSession.create({
    _id: sid,
    userId,
    refreshHash: digest(tokens.refresh),
    expiresAt: new Date(exp * 1000),
  });
  return tokens;
}

export async function authenticate(token: string | undefined) {
  const data = verify(token, "access");
  if (!data) return null;
  const session = await RefreshSession.exists({
    _id: data.sid,
    userId: data.sub,
    expiresAt: { $gt: new Date() },
  });
  return session ? data.sub : null;
}

export async function rotateSession(token: string | undefined) {
  const data = verify(token, "refresh");
  if (!data || !token) return null;
  const identity = { _id: data.sid, userId: data.sub };
  const tokens = credentials(data.sub, data.sid, data.exp);
  const rotated = await RefreshSession.updateOne(
    { ...identity, refreshHash: digest(token), expiresAt: { $gt: new Date() } },
    { $set: { refreshHash: digest(tokens.refresh) } },
  );
  if (rotated.modifiedCount === 1) return tokens;
  // A signed, previously rotated token identifies a replay of this session.
  await RefreshSession.deleteOne(identity);
  return null;
}

export async function revokeSession(access?: string, refresh?: string) {
  const data = verify(refresh, "refresh") ?? verify(access, "access");
  if (data) await RefreshSession.deleteOne({ _id: data.sid, userId: data.sub });
}
