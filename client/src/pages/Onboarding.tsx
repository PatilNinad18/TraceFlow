import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  Archive,
  Check,
  Circle,
  FileCode2,
  GitBranch,
  Github,
  LoaderCircle,
  RotateCcw,
  UploadCloud,
  XCircle,
} from "lucide-react";
import { Brand } from "../components/Brand";
import { api } from "../api/http";
import { MAX_ARCHIVE_BYTES, uploadArchive } from "../api/archive";
import type { Analysis, Repository } from "../types";

const stages = [
  ["fetching", "Fetching repository"],
  ["scanning", "Scanning source files"],
  ["extracting", "Extracting dependencies"],
  ["building", "Building dependency relationships"],
  ["cycles", "Detecting circular dependencies"],
  ["preparing", "Preparing analysis results"],
] as const;

export function Onboarding({
  initialRepository = null,
  onHome,
  onWorkspace,
  onComplete,
}: {
  initialRepository?: Repository | null;
  onHome: () => void;
  onWorkspace: () => void;
  onComplete: (repo: Repository, analysis: Analysis) => void;
}) {
  const queryClient = useQueryClient();
  const [method, setMethod] = useState<"github" | "archive">("github");
  const [url, setUrl] = useState("");
  const [archive, setArchive] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [phase, setPhase] = useState<"submission" | "importing" | "processing">(
    initialRepository ? "processing" : "submission",
  );
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [repository, setRepository] = useState<Repository | null>(
    initialRepository,
  );
  const [started, setStarted] = useState<Analysis | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const completed = useRef<string | null>(null);
  const initialStarted = useRef(false);
  const live = useQuery({
    queryKey: ["analysis-status", started?._id],
    queryFn: () => api<Analysis>(`/analyses/${started!._id}/status`),
    enabled: !!started,
    initialData: started ?? undefined,
    refetchInterval: (query) =>
      query.state.data?.status === "running" ? 700 : false,
    retry: 1,
  });
  const state = live.data ?? started;
  useEffect(() => {
    if (
      !repository ||
      state?.status !== "complete" ||
      completed.current === state._id
    )
      return;
    completed.current = state._id;
    queryClient.setQueryData<Repository[]>(["repos"], (existing) => [
      { ...repository, latest: state },
      ...(existing || []).filter((repo) => repo._id !== repository._id),
    ]);
    void queryClient.invalidateQueries({ queryKey: ["repos"] });
    void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    onComplete(repository, state);
  }, [repository, state, queryClient, onComplete]);

  function chooseArchive(file: File | undefined) {
    setError("");
    if (!file) return;
    if (!/\.zip$/i.test(file.name)) {
      setArchive(null);
      setError("Choose a ZIP archive (.zip)");
      return;
    }
    if (file.size === 0) {
      setArchive(null);
      setError("This ZIP archive is empty");
      return;
    }
    if (file.size > MAX_ARCHIVE_BYTES) {
      setArchive(null);
      setError("ZIP archives must be 20 MB or smaller");
      return;
    }
    setArchive(file);
  }

  async function start(repo: Repository) {
    setPhase("processing");
    setStarted(null);
    setError("");
    setBusy(true);
    try {
      setStarted(
        await api<Analysis>(`/repositories/${repo._id}/analyses/start`, "POST"),
      );
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Analysis could not be started",
      );
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    if (initialRepository && !initialStarted.current) {
      initialStarted.current = true;
      void start(initialRepository);
    }
  }, [initialRepository]);

  async function submit() {
    setError("");
    if (
      method === "github" &&
      !/^https:\/\/github\.com\/[A-Za-z0-9-]+\/[A-Za-z0-9_.-]+\/?$/.test(
        url.trim(),
      )
    ) {
      setError("Enter a valid HTTPS GitHub repository URL");
      return;
    }
    if (method === "archive" && !archive) {
      setError("Choose a ZIP archive to analyze");
      return;
    }
    setBusy(true);
    setPhase("importing");
    setUploadProgress(method === "archive" ? 0 : null);
    try {
      const repo =
        method === "github"
          ? await api<Repository>("/repositories", "POST", { url: url.trim() })
          : await uploadArchive(archive!, setUploadProgress);
      setRepository(repo);
      await start(repo);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Repository connection failed");
      setPhase("submission");
      setBusy(false);
    }
  }

  const visibleStages = repository?.demo
    ? stages.filter(
        ([key]) =>
          key === "fetching" || key === "scanning" || key === "preparing",
      )
    : stages;
  const currentIndex =
    state?.stage === "complete"
      ? visibleStages.length
      : visibleStages.findIndex(([key]) => key === state?.stage);
  const failed = state?.status === "failed" || state?.status === "incomplete";
  return (
    <div className="onboarding">
      <header className="onboarding-nav">
        <button className="quiet" onClick={onHome}>
          <Brand />
        </button>
        <button className="quiet" onClick={onWorkspace}>
          <ArrowLeft size={16} /> Access Workspace
        </button>
      </header>
      <main className="onboarding-main">
        <span className="eyebrow">
          {phase === "submission"
            ? "Repository connection"
            : "Repository analysis"}
        </span>
        <h1>
          {phase === "submission"
            ? "Connect your codebase."
            : phase === "importing"
              ? "Connecting your repository."
              : "Analyzing your codebase."}
        </h1>
        <p className="onboarding-intro">
          {phase === "submission"
            ? "Choose a source to start a new analysis. Your repository and analysis history will be available in your workspace."
            : "Follow the analysis as Tracelyt builds your dependency graph."}
        </p>
        {phase === "submission" ? (
          <form
            className="submission-card"
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
          >
            <div
              className="method-tabs"
              role="group"
              aria-label="Repository source"
            >
              <button
                type="button"
                className={method === "github" ? "selected" : ""}
                aria-pressed={method === "github"}
                onClick={() => {
                  setMethod("github");
                  setError("");
                }}
              >
                <Github size={27} />
                <span>
                  <strong>GitHub repository</strong>
                  <small>Public repository URL</small>
                </span>
              </button>
              <button
                type="button"
                className={method === "archive" ? "selected" : ""}
                aria-pressed={method === "archive"}
                onClick={() => {
                  setMethod("archive");
                  setError("");
                }}
              >
                <Archive size={27} />
                <span>
                  <strong>Upload ZIP</strong>
                  <small>Local source archive</small>
                </span>
              </button>
            </div>
            {method === "github" ? (
              <label className="submission-field">
                GitHub repository URL
                <input
                  type="url"
                  aria-label="GitHub repository URL"
                  placeholder="https://github.com/owner/repository"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  required
                />
                <small>
                  Tracelyt uses the repository's default branch and supports
                  public repositories. JavaScript, TypeScript, Python, Java, Go,
                  Rust and C/C++ source files are inspected.
                </small>
              </label>
            ) : (
              <>
                <div
                  className={`dropzone ${dragging ? "dragging" : ""}`}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragging(true);
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragging(false);
                    if (e.dataTransfer.files.length !== 1) {
                      setError("Drop exactly one ZIP archive");
                      return;
                    }
                    chooseArchive(e.dataTransfer.files[0]);
                  }}
                >
                  <UploadCloud size={33} />
                  <strong>
                    {archive
                      ? archive.name
                      : "Drag and drop your repository ZIP"}
                  </strong>
                  <small>
                    {archive
                      ? `${(archive.size / 1024).toFixed(1)} KB · Ready to upload`
                      : "ZIP archive, up to 20 MB"}
                  </small>
                  <input
                    type="file"
                    accept=".zip,application/zip"
                    aria-label="Repository ZIP archive"
                    ref={inputRef}
                    onChange={(e) => chooseArchive(e.target.files?.[0])}
                  />
                  <button
                    type="button"
                    onClick={() => inputRef.current?.click()}
                  >
                    {archive ? "Choose another file" : "Browse files"}
                  </button>
                </div>
                <p>
                  JavaScript, TypeScript, Python, Java, Go, Rust and C/C++
                  source files are inspected. Generated output, dependencies and
                  binaries are excluded.
                </p>
              </>
            )}
            {error && (
              <div className="notice error" role="alert">
                {error}
              </div>
            )}
            <div className="submission-bottom">
              <small>
                Source code is inspected statically. Analysis is saved with your
                repository.
              </small>
              <button className="primary" disabled={busy}>
                Analyze Repository <ArrowRight size={16} />
              </button>
            </div>
          </form>
        ) : (
          <section
            className="submission-card processing-card"
            aria-live="polite"
          >
            <div className="processing-context">
              <GitBranch size={29} />
              <div>
                <strong>
                  {repository
                    ? `${repository.owner}/${repository.name}`
                    : method === "github"
                      ? url.trim()
                      : archive?.name}
                </strong>
                <small>
                  {repository
                    ? repository.source === "archive"
                      ? "Source: ZIP archive"
                      : `Branch: ${repository.branch}`
                    : method === "archive"
                      ? "Local ZIP archive"
                      : "Public GitHub repository"}
                </small>
              </div>
              <span
                className="badge"
                data-status={failed || error ? "failed" : "running"}
              >
                {failed || error
                  ? "Failed"
                  : phase === "importing"
                    ? "Connecting"
                    : (state?.status ?? "Starting")}
              </span>
            </div>
            {phase === "importing" && (
              <div className="measured-progress">
                {method === "archive" && uploadProgress !== null ? (
                  <>
                    <span>
                      {uploadProgress === 100
                        ? "Validating archive"
                        : `Uploading ZIP · ${uploadProgress}%`}
                    </span>
                    <progress value={uploadProgress} max={100} />
                  </>
                ) : (
                  <span>
                    <LoaderCircle size={15} className="spinner" /> Validating
                    repository and fetching metadata
                  </span>
                )}
              </div>
            )}
            {phase === "processing" && (
              <>
                <ol className="stage-list">
                  {visibleStages.map(([key, label], i) => {
                    const done = currentIndex > i;
                    const current = currentIndex === i || (!state && i === 0);
                    const failedStage = failed && current;
                    return (
                      <li
                        key={key}
                        className={
                          done
                            ? "done"
                            : failedStage
                              ? "failed"
                              : current
                                ? "current"
                                : ""
                        }
                      >
                        <span className="stage-icon">
                          {done ? (
                            <Check size={15} />
                          ) : failedStage ? (
                            <XCircle size={15} />
                          ) : current && !error ? (
                            <LoaderCircle size={15} className="spinner" />
                          ) : (
                            <Circle size={10} />
                          )}
                        </span>
                        <span>
                          {key === "fetching" &&
                          repository?.source === "archive"
                            ? "Loading archive source"
                            : label}
                        </span>
                        <span className="stage-state">
                          {done
                            ? "Complete"
                            : failedStage
                              ? "Failed"
                              : current
                                ? "In progress"
                                : "Pending"}
                        </span>
                      </li>
                    );
                  })}
                </ol>
                {state?.stage === "scanning" && !!state.totalFiles && (
                  <div className="measured-progress">
                    <span>
                      {state.scannedFiles ?? 0} / {state.totalFiles} source
                      entries inspected
                    </span>
                    <progress
                      value={state.scannedFiles ?? 0}
                      max={state.totalFiles}
                    />
                  </div>
                )}
              </>
            )}
            {(error || failed || live.error) && (
              <div className="notice error" role="alert">
                {error ||
                  (failed
                    ? state?.message || "Analysis could not be completed"
                    : live.error?.message)}
              </div>
            )}
            <div className="processing-footer">
              <small>
                <FileCode2 size={14} /> Analysis runs against the saved source
                snapshot.
              </small>
              {repository && (error || failed) && (
                <button
                  className="primary"
                  disabled={busy}
                  onClick={() => void start(repository)}
                >
                  <RotateCcw size={15} /> Retry analysis
                </button>
              )}
              {live.error && !failed && (
                <button onClick={() => void live.refetch()}>
                  <RotateCcw size={15} /> Retry status
                </button>
              )}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
