import { env } from "../config/env.js";
import { HttpError } from "../utils/errors.js";
import type { SourceFile } from "../analysis/types.js";
async function request<T>(path: string): Promise<T> {
  let response: Response;
  try {
    response = await fetch("https://api.github.com" + path, {
      headers: {
        Accept: "application/vnd.github+json",
        ...(env.GITHUB_TOKEN
          ? { Authorization: "Bearer " + env.GITHUB_TOKEN }
          : {}),
      },
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw new HttpError(502, "GitHub network request failed");
  }
  if (response.status === 403 || response.status === 429)
    throw new HttpError(429, "GitHub access denied or rate limit reached");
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
export async function sources(repo: {
  owner: string;
  name: string;
  branch: string;
}) {
  const base = `/repos/${repo.owner}/${repo.name}`;
  const commit = await request<{
    sha: string;
    commit: { tree: { sha: string } };
  }>(base + "/commits/" + encodeURIComponent(repo.branch));
  const tree = await request<{
    truncated: boolean;
    tree: { path: string; type: string; size: number; sha: string }[];
  }>(base + "/git/trees/" + commit.commit.tree.sha + "?recursive=1");
  if (tree.truncated)
    throw new HttpError(422, "Repository tree exceeds GitHub limits");
  const entries = tree.tree.filter(
    (f) =>
      f.type === "blob" &&
      /\.[cm]?[jt]sx?$/.test(f.path) &&
      !/(^|\/)(node_modules|dist|build|coverage|generated|vendor)(\/|$)|\.min\./i.test(
        f.path,
      ),
  );
  if (
    entries.length > env.MAX_FILES ||
    entries.some((f) => f.size > env.MAX_FILE_BYTES) ||
    entries.reduce((n, f) => n + f.size, 0) > env.MAX_TOTAL_BYTES
  )
    throw new HttpError(422, "Repository exceeds configured source limits");
  const files: SourceFile[] = [];
  for (const entry of entries) {
    const blob = await request<{ content: string; encoding: string }>(
      base + "/git/blobs/" + entry.sha,
    );
    const buffer = Buffer.from(blob.content, "base64");
    if (buffer.includes(0)) continue;
    files.push({
      path: entry.path,
      size: buffer.length,
      content: buffer.toString("utf8"),
    });
  }
  return { sha: commit.sha, files };
}
