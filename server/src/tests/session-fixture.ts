import request from "supertest";
import { randomUUID } from "node:crypto";
import { app } from "../app.js";
import { env } from "../config/env.js";

export const headers = { Origin: env.CLIENT_ORIGIN, "X-Tracelyt-Request": "1" };
export const password = "Tracelyt-test-password-123";
export function agent() {
  return request.agent(app).set(headers);
}
export function authenticated(response: { headers: Record<string, unknown> }) {
  const cookies = (response.headers["set-cookie"] as string[]).map(
    (value) => value.split(";")[0],
  );
  // Supertest uses loopback HTTP. Explicitly replay Secure cookies received from the API.
  return agent().set("Cookie", cookies.join("; "));
}
export async function account(email = randomUUID() + "@example.test") {
  const api = agent();
  const response = await api.post("/api/auth/signup").send({
    name: "Test account",
    email,
    password,
    confirmPassword: password,
  });
  if (response.status !== 201)
    throw new Error(
      "Unable to create isolated test account: " + response.status,
    );
  return {
    api: authenticated(response),
    userId: response.body.data._id as string,
  };
}
