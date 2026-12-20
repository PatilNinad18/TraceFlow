import { env } from "../config/env.js";
import { HttpError } from "../utils/errors.js";
import type { SourceFile } from "../analysis/types.js";
import { isResolutionConfig } from "../analysis/resolution-config.js";
async function request<T>(
  path: string,
  deadline = Date.now() + 15_000,
): Promise<T> {
  const remaining = deadline - Date.now();
  if (remaining <= 0)
    throw new HttpError(504, "GitHub source retrieval timed out");
  let response: Response;
  try {
    response = await fetch("https://api.github.com" + path, {
      headers: {
        Accept: "application/vnd.github+json",
        ...(env.GITHUB_TOKEN
          ? { Authorization: "Bearer " + env.GITHUB_TOKEN }
          : {}),
      },
      signal: AbortSignal.timeout(Math.min(15_000, remaining)),
    });
  } catch {
    throw new HttpError(502, "GitHub network request failed");
  }
  if (
    response.status === 429 ||
    (response.status === 403 &&
      (response.headers.get("x-ratelimit-remaining") === "0" ||
        response.headers.has("retry-after")))
  )
    throw new HttpError(429, "GitHub access denied or rate limit reached");
  if (response.status === 403)
    throw new HttpError(403, "GitHub denied access to this resource");
  if (response.status === 401)
    throw new HttpError(401, "GitHub rejected the configured token");
  if (response.status === 404)
    throw new HttpError(404, "GitHub repository or resource unavailable");
  if (!response.ok)
    throw new HttpError(502, "GitHub returned an unexpected response");
  return response.json() as Promise<T>;
}
export async function metadata(url: string) {
  const [owner, name] = url.split("/").slice(-2);
  const data = await request<{
    name: string;
    description: string | null;
    default_branch: string;
    private: boolean;
    owner: { login: string };
  }>(`/repos/${owner}/${name}`);
  if (data.private)
    throw new HttpError(400, "Only public repositories are supported");
  return {
    url,
    name: data.name,
    owner: data.owner.login,
    description: data.description || "",
    branch: data.default_branch,
  };
}
export async function sources(
  repo: {
    owner: string;
    name: string;
    branch: string;
  },
  onScan?: (completed: number, total: number) => Promise<void>,
) {
  const deadline = Date.now() + 120_000;
  const base = `/repos/${repo.owner}/${repo.name}`;
  const commit = await request<{
    sha: string;
    commit: { tree: { sha: string } };
  }>(base + "/commits/" + encodeURIComponent(repo.branch), deadline);
  const tree = await request<{
    truncated: boolean;
    tree: {
      path: string;
      type: string;
      mode?: string;
      size: number;
      sha: string;
    }[];
  }>(base + "/git/trees/" + commit.commit.tree.sha + "?recursive=1", deadline);
  if (tree.truncated)
    throw new HttpError(422, "Repository tree exceeds GitHub limits");
  const entries = tree.tree.filter(
    (f) =>
      f.type === "blob" &&
      f.mode !== "120000" &&
      (/\.(?:[cm]?[jt]s|[jt]sx)$/i.test(f.path) ||
        isResolutionConfig(f.path)) &&
      !/(^|\/)(node_modules|dist|build|coverage|generated|vendor|\.next|\.git)(\/|$)|\.min\./i.test(
        f.path,
      ),
  );
  const sourceCount = entries.filter((f) => !isResolutionConfig(f.path)).length;
  if (
    sourceCount > env.MAX_FILES ||
    entries.some((f) => f.size > env.MAX_FILE_BYTES) ||
    entries.reduce((n, f) => n + f.size, 0) > env.MAX_TOTAL_BYTES
  )
    throw new HttpError(422, "Repository exceeds configured source limits");
  await onScan?.(0, sourceCount);
  const files: SourceFile[] = [];
  let downloadedBytes = 0;
  let scanned = 0;
  for (const entry of entries) {
    const blob = await request<{ content: string; encoding: string }>(
      base + "/git/blobs/" + entry.sha,
      deadline,
    );
    if (blob.encoding !== "base64")
      throw new HttpError(502, "GitHub returned unsupported source encoding");
    const buffer = Buffer.from(blob.content, "base64");
    downloadedBytes += buffer.length;
    if (
      buffer.length > env.MAX_FILE_BYTES ||
      downloadedBytes > env.MAX_TOTAL_BYTES
    )
      throw new HttpError(422, "Repository exceeds configured source limits");
    if (!isResolutionConfig(entry.path)) {
      scanned++;
      if (scanned % 10 === 0 || scanned === sourceCount)
        await onScan?.(scanned, sourceCount);
    }
    if (buffer.includes(0)) continue;
    let content: string;
    try {
      content = new TextDecoder("utf-8", { fatal: true }).decode(buffer);
    } catch {
      continue;
    }
    files.push({
      path: entry.path,
      size: buffer.length,
      content,
    });
  }
  return { sha: commit.sha, files };
}
