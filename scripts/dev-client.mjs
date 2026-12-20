import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";

async function readPort(file) {
  try {
    return parseEnv(await readFile(file, "utf8")).PORT;
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}

const root = new URL("../", import.meta.url);
// Match the backend's environment precedence: process, root .env, server .env.
const port = Number(
  process.env.PORT ??
    (await readPort(new URL(".env", root))) ??
    (await readPort(new URL("server/.env", root))) ??
    4000,
);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("Invalid TraceFlow API port. Check PORT in your .env file.");
}

const healthUrl = `http://127.0.0.1:${port}/api/health`;
const deadline = Date.now() + 60_000;
console.log(`Waiting for TraceFlow API and MongoDB on port ${port}...`);

let ready = false;
while (Date.now() < deadline) {
  try {
    const response = await fetch(healthUrl, {
      signal: AbortSignal.timeout(1_500),
      redirect: "error",
    });
    if (response.ok) {
      if ((await response.json())?.data?.status === "ok") {
        ready = true;
        break;
      }
    } else {
      await response.body?.cancel();
    }
  } catch {
    // The backend may still be initializing or connecting to MongoDB.
  }
  await delay(750);
}

if (ready) {
  console.log("TraceFlow API is healthy. Starting Vite...");
  const frontend = spawn("npm run dev -w client", {
    cwd: fileURLToPath(root),
    shell: true,
    stdio: "inherit",
    env: { ...process.env, PORT: String(port) },
  });
  frontend.on("error", (error) => {
    console.error("Unable to start the TraceFlow frontend:", error.message);
    process.exitCode = 1;
  });
  frontend.on("exit", (code) => {
    process.exitCode = code ?? 1;
  });
} else {
  console.error(
    "TraceFlow API did not become healthy within 60 seconds. Check the backend logs and MongoDB connection.",
  );
  process.exitCode = 1;
}
