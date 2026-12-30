import { createHash } from "node:crypto";
import { HttpError } from "../utils/errors.js";

// Screen obvious choices locally before asking the breach service for a hash range.
const common = new Set([
  "password",
  "password1",
  "password123",
  "password1234",
  "p@ssw0rd",
  "passw0rd",
  "qwertyuiop",
  "qwerty123",
  "qwerty12345",
  "qwerty12",
  "12345678",
  "123456789",
  "1234567890",
  "12345678910",
  "87654321",
  "12341234",
  "12344321",
  "11223344",
  "1234abcd",
  "abcd1234",
  "abcdefgh",
  "abcdefghi",
  "abc12345",
  "iloveyou",
  "iloveyou1",
  "letmein123",
  "welcome1",
  "welcome123",
  "admin123",
  "admin1234",
  "administrator",
  "changeme",
  "monkey123",
  "football",
  "baseball",
  "sunshine",
  "princess",
  "trustno1",
  "superman",
  "tracelyt",
  "tracelyt123",
]);

async function compromised(password: string) {
  // SHA-1 is the range API lookup format. Only the first five hex digits leave the server.
  const digest = createHash("sha1")
    .update(password)
    .digest("hex")
    .toUpperCase();
  const response = await fetch(
    "https://api.pwnedpasswords.com/range/" + digest.slice(0, 5),
    {
      headers: { "Add-Padding": "true", "User-Agent": "Tracelyt" },
      redirect: "error",
      signal: AbortSignal.timeout(5000),
    },
  );
  if (!response.ok) throw new Error("Password service unavailable");
  let found = false;
  for (const line of (await response.text()).trim().split(/\r?\n/)) {
    const entry = /^([A-F0-9]{35}):(\d+)$/i.exec(line);
    if (!entry) throw new Error("Invalid password service response");
    // Padded entries have a zero count.
    if (entry[1].toUpperCase() === digest.slice(5) && Number(entry[2]) > 0)
      found = true;
  }
  return found;
}

export async function checkPassword(password: string) {
  const normalized = password
    .trim()
    .toLowerCase()
    .replace(/[!?.]+$/, "");
  if (common.has(normalized) || /^(.)\1*$/su.test(password))
    throw new HttpError(
      400,
      "This password is too common. Choose a different password.",
    );

  const found = await compromised(password).catch(() => {
    throw new HttpError(
      503,
      "Unable to check password safety. Please try again.",
    );
  });
  if (found)
    throw new HttpError(
      400,
      "This password appeared in a data breach. Choose a different password.",
    );
}
