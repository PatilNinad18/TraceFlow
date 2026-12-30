import {
  useState,
  useEffect,
  useCallback,
  useMemo,
  lazy,
  Suspense,
} from "react";
import {
  useQueryClient,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";
import {
  GitBranch,
  History,
  FolderGit2,
  FileCode2,
  Network,
  Repeat,
  ClipboardList,
  Plus,
  ArrowRight,
} from "lucide-react";
import { Sidebar } from "./layouts/Sidebar";
import { useWorkspace } from "./hooks/useWorkspace";
import { api, ApiError, resetRequests, sessionVersion } from "./api/http";
import { Auth } from "./pages/Auth";
import type { Repository, Analysis, Edge, SourceFile, User } from "./types";
import { Status } from "./components/Status";
import { Graph } from "./features/graph/Graph";
import { ArchitectureGraph } from "./features/graph/ArchitectureGraph";
import { ForceDirectedGraph } from "./features/graph/ForceDirectedGraph";
import { Tree } from "./features/explorer/Tree";
import { Issues } from "./features/issues/Issues";
import { Landing } from "./pages/Landing";
import { Onboarding } from "./pages/Onboarding";
const SourceViewer = lazy(() => import("./features/explorer/SourceViewer"));
type View = "landing" | "analyze" | "workspace" | "login" | "signup";
const emptyFiles: SourceFile[] = [];
const emptyEdges: Edge[] = [];
const viewFromHash = (): View =>
  window.location.hash === "#login"
    ? "login"
    : window.location.hash === "#signup"
      ? "signup"
      : window.location.hash === "#workspace"
        ? "workspace"
        : window.location.hash === "#analyze"
          ? "analyze"
          : "landing";

export default function App() {
  const [view, setView] = useState<View>(viewFromHash);
  const [user, setUser] = useState<User | null>();
  const [error, setError] = useState("");
  const [loggingOut, setLoggingOut] = useState(false);
  const [destination, setDestination] = useState<"workspace" | "analyze">(
    "workspace",
  );
  const [cache, setCache] = useState(() => new QueryClient());
  const [channel, setChannel] = useState<BroadcastChannel | null>(null);
  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    const sessionChannel = new BroadcastChannel("tracelyt-session");
    setChannel(sessionChannel);
    return () => sessionChannel.close();
  }, []);
  const [opened, setOpened] = useState<{
    repository: string;
    snapshot: string;
  } | null>(null);
  const [reanalyzeRepo, setReanalyzeRepo] = useState<Repository | null>(null);
  useEffect(() => {
    const change = () => setView(viewFromHash());
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, []);
  const navigate = useCallback((next: View) => {
    window.location.hash = next === "landing" ? "home" : next;
    setView(next);
    window.scrollTo(0, 0);
  }, []);
  const clearWorkspace = useCallback(() => {
    resetRequests();
    cache.clear();
    setCache(new QueryClient());
    setOpened(null);
    setReanalyzeRepo(null);
    setError("");
    setUser(undefined);
  }, [cache]);
  useEffect(() => {
    const expired = () => {
      clearWorkspace();
      setUser(null);
    };
    const changed = () => clearWorkspace();
    const restorePage = (event: PageTransitionEvent) => {
      if (event.persisted) clearWorkspace();
    };
    window.addEventListener("pageshow", restorePage);
    window.addEventListener("tracelyt:expired", expired);
    channel?.addEventListener("message", changed);
    return () => {
      window.removeEventListener("tracelyt:expired", expired);
      window.removeEventListener("pageshow", restorePage);
      channel?.removeEventListener("message", changed);
    };
  }, [clearWorkspace, channel]);
  useEffect(() => {
    if (view === "landing" || user !== undefined || loggingOut || error) return;
    let active = true;
    const version = sessionVersion();
    api<User>("/auth/me")
      .then((profile) => {
        if (active && version === sessionVersion()) setUser(profile);
      })
      .catch((reason) => {
        if (!active || version !== sessionVersion()) return;
        if (reason instanceof ApiError && reason.status === 401) setUser(null);
        else setError("Unable to verify your session. Please try again.");
      });
    return () => {
      active = false;
    };
  }, [user, view, loggingOut, error]);
  useEffect(() => {
    if (user === null && (view === "analyze" || view === "workspace")) {
      setDestination(view);
      navigate("login");
    }
    if (user && (view === "login" || view === "signup")) navigate(destination);
  }, [user, view, destination, navigate]);
  async function logout() {
    clearWorkspace();
    setLoggingOut(true);
    try {
      await api("/auth/logout", "POST");
      setUser(null);
      channel?.postMessage("logout");
      setDestination("workspace");
      navigate("login");
    } catch {
      setError("Sign out could not be confirmed. Please retry.");
      return;
    }
    setLoggingOut(false);
  }
  const onComplete = useCallback(
    (repo: Repository, analysis: Analysis) => {
      setOpened({ repository: repo._id, snapshot: analysis._id });
      setReanalyzeRepo(null);
      navigate("workspace");
    },
    [navigate],
  );
  const connect = () => {
    setReanalyzeRepo(null);
    navigate("analyze");
  };
  if (view === "landing")
    return (
      <Landing onAnalyze={connect} onWorkspace={() => navigate("workspace")} />
    );
  if (user === undefined || loggingOut)
    return (
      <main className="auth-page">
        <section className="auth-card" role="status">
          {error ? (
            <>
              <p role="alert">{error}</p>
              <button
                className="primary"
                onClick={() => (loggingOut ? void logout() : setError(""))}
              >
                Retry
              </button>
            </>
          ) : loggingOut ? (
            "Signing out…"
          ) : (
            "Checking your session…"
          )}
        </section>
      </main>
    );
  if (!user)
    return (
      <Auth
        key={view}
        signup={view === "signup"}
        onHome={() => navigate("landing")}
        onSwitch={() => navigate(view === "signup" ? "login" : "signup")}
        onSuccess={(profile) => {
          clearWorkspace();
          setUser(profile);
          channel?.postMessage("login");
          navigate(destination);
        }}
      />
    );
  if (view === "analyze")
    return (
      <QueryClientProvider client={cache} key={user._id}>
        <Onboarding
          initialRepository={reanalyzeRepo}
          onHome={() => navigate("landing")}
          onWorkspace={() => navigate("workspace")}
          onComplete={onComplete}
        />
      </QueryClientProvider>
    );
  if (view === "workspace")
    return (
      <QueryClientProvider client={cache} key={user._id}>
        <Workspace
          user={user}
          onLogout={logout}
          initialRepository={opened?.repository}
          initialSnapshot={opened?.snapshot}
          onHome={() => navigate("landing")}
          onAnalyze={connect}
          onReanalyze={(repo) => {
            setReanalyzeRepo(repo);
            navigate("analyze");
          }}
        />
      </QueryClientProvider>
    );
  return null;
}

export function Workspace({
  initialRepository = "",
  initialSnapshot = "",
  onHome = () => undefined,
  onAnalyze = () => undefined,
  onReanalyze,
  user,
  onLogout,
}: {
  user?: User;
  onLogout?: () => void;
  initialRepository?: string;
  initialSnapshot?: string;
  onHome?: () => void;
  onAnalyze?: () => void;
  onReanalyze?: (repo: Repository) => void;
}) {
  const [tab, setTab] = useState(
      initialSnapshot ? "Codebase Explorer" : "Overview",
    ),
    [collapsed, setCollapsed] = useState(false),
    [repository, setRepository] = useState(initialRepository),
    [snapshot, setSnapshot] = useState(initialSnapshot),
    [file, setFile] = useState(""),
    [search, setSearch] = useState(""),
    [folder, setFolder] = useState(""),
    [neighbors, setNeighbors] = useState(false),
    [cycle, setCycle] = useState(0),
    [url, setUrl] = useState(""),
    [toast, setToast] = useState(""),
    [busy, setBusy] = useState(false);
  const [graphStyle, setGraphStyle] = useState<
    "flow" | "architecture" | "force"
  >("flow");
  const [expandedModules, setExpandedModules] = useState<Set<string>>(
    () => new Set(),
  );
  const [selectedModule, setSelectedModule] = useState<string | null>(null);
  const qc = useQueryClient();
  const {
    repos,
    repo,
    repoId,
    analysisId,
    dashboard,
    history,
    analysis,
    files,
    selected,
    complete,
    edges,
    cycles,
    detail,
    impact,
  } = useWorkspace(tab, repository, snapshot, file);
  const allFiles = files.data || emptyFiles,
    allEdges = edges.data || emptyEdges;
  const neighborSelection = neighbors ? selected : "";
  const filtered = useMemo(() => {
    const neighborPaths = new Set([neighborSelection]);
    if (neighbors)
      for (const edge of allEdges) {
        if (edge.source === neighborSelection) neighborPaths.add(edge.target);
        if (edge.target === neighborSelection) neighborPaths.add(edge.source);
      }
    return allFiles.filter(
      (f) =>
        f.path.toLowerCase().includes(search.toLowerCase()) &&
        (!folder || f.path.startsWith(folder)) &&
        (!neighbors || neighborPaths.has(f.path)),
    );
  }, [allFiles, allEdges, neighborSelection, neighbors, search, folder]);
  const selectFile = (path: string) => {
    setFile(path);
    setSelectedModule(null);
  };
  const notify = (message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(""), 5000);
  };
  const chooseRepo = (id: string) => {
    setRepository(id);
    setSnapshot("");
    setFile("");
    setSearch("");
    setFolder("");
    setNeighbors(false);
    setCycle(0);
    setExpandedModules(new Set());
    setSelectedModule(null);
  };
  async function action(work: () => Promise<unknown>, message: string) {
    setBusy(true);
    try {
      await work();
      await qc.invalidateQueries();
      notify(message);
    } catch (e) {
      notify(String(e));
    } finally {
      setBusy(false);
    }
  }
  const list = (items: string[] | undefined) => (
    <div className="pathlist">
      {items?.length ? (
        items.map((p) => (
          <button key={p} onClick={() => selectFile(p)}>
            {p}
          </button>
        ))
      ) : (
        <small>None</small>
      )}
    </div>
  );
  const selector = (
    <select
      aria-label="Selected file"
      value={selected}
      onChange={(e) => selectFile(e.target.value)}
    >
      {allFiles.map((f) => (
        <option key={f.path}>{f.path}</option>
      ))}
    </select>
  );
  const highlighted =
    tab === "Impact Analysis"
      ? [
          selected,
          ...(impact.data?.direct || []),
          ...(impact.data?.transitive || []),
        ]
      : tab === "Circular Dependencies"
        ? cycles.data?.[cycle]?.path || []
        : [];
  const cyclePath =
    tab === "Circular Dependencies" ? cycles.data?.[cycle]?.path : undefined;
  const graph =
    graphStyle === "force" ? (
      <ForceDirectedGraph
        key={analysisId}
        allFiles={allFiles}
        files={filtered}
        edges={allEdges}
        selected={selected}
        mode={
          tab === "Impact Analysis"
            ? "impact"
            : tab === "Circular Dependencies"
              ? "cycle"
              : "dependency"
        }
        impact={tab === "Impact Analysis" ? impact.data : undefined}
        cyclePath={cyclePath}
        onSelect={selectFile}
      />
    ) : graphStyle === "architecture" ? (
      <ArchitectureGraph
        key={analysisId}
        files={filtered}
        edges={allEdges}
        selected={selected}
        highlight={highlighted}
        cyclePath={cyclePath}
        expanded={expandedModules}
        selectedModule={selectedModule}
        onModuleSelect={setSelectedModule}
        onToggle={(path) =>
          setExpandedModules((current) => {
            const next = new Set(current);
            if (next.has(path)) next.delete(path);
            else next.add(path);
            return next;
          })
        }
        onSelect={selectFile}
        onOpenFile={() => {
          setTab("Codebase Explorer");
          setSearch("");
          setFolder("");
          setNeighbors(false);
        }}
        onReset={() => {
          setExpandedModules(new Set());
          setSelectedModule(null);
        }}
      />
    ) : (
      <Graph
        key={analysisId}
        files={filtered}
        edges={allEdges}
        selected={selected}
        highlight={highlighted}
        cyclePath={cyclePath}
        onSelect={selectFile}
      />
    );
  return (
    <div className={"app " + (collapsed ? "collapsed" : "")}>
      <Sidebar
        user={user}
        onLogout={onLogout}
        tab={tab}
        collapsed={collapsed}
        onToggle={() => setCollapsed(!collapsed)}
        repositories={repos.data || []}
        repoId={repoId}
        onChooseRepository={chooseRepo}
        onHome={onHome}
        onAnalyze={onAnalyze}
        onNavigate={(name) => {
          setTab(name);
          setSearch("");
          setNeighbors(false);
          setFolder("");
        }}
      />
      <main
        className={
          [
            "Dependency Graph",
            "Impact Analysis",
            "Circular Dependencies",
          ].includes(tab)
            ? "graph-page"
            : tab === "Codebase Explorer"
              ? "explorer-page"
              : undefined
        }
      >
        <header className="workspace-header">
          <div>
            <small>WORKSPACE / {tab.toUpperCase()}</small>
            <h1>{tab}</h1>
          </div>
          <div className="workspace-heading-actions">
            <select
              aria-label="Active repository"
              value={repoId}
              onChange={(e) => chooseRepo(e.target.value)}
            >
              <option value="">Select repository</option>
              {repos.data?.map((r) => (
                <option key={r._id} value={r._id}>
                  {r.owner}/{r.name}
                  {r.demo ? " (Demo)" : ""}
                </option>
              ))}
            </select>
            <button className="primary" onClick={onAnalyze}>
              <Plus size={15} /> New repository
            </button>
          </div>
        </header>
        {repos.error && (
          <div className="notice error">{repos.error.message}</div>
        )}
        {repo?.demo && (
          <div className="notice">
            Demo repository · Predetermined fixture data
          </div>
        )}
        {tab === "Overview" && (
          <Status loading={dashboard.isLoading} error={dashboard.error}>
            <div className="metrics">
              {[
                {
                  label: "Repositories",
                  value: dashboard.data?.repositories,
                  icon: FolderGit2,
                },
                {
                  label: "Analyzed files",
                  value: dashboard.data?.files,
                  icon: FileCode2,
                },
                {
                  label: "Dependencies",
                  value: dashboard.data?.dependencies,
                  icon: Network,
                },
                {
                  label: "Circular cycles",
                  value: dashboard.data?.cycles,
                  icon: Repeat,
                },
                {
                  label: "Open issues",
                  value: dashboard.data?.openIssues,
                  icon: ClipboardList,
                },
              ].map(({ label, value, icon: Icon }) => (
                <div className="panel metric" key={label}>
                  <small>
                    <Icon size={15} /> {label}
                  </small>
                  <strong>{value ?? "—"}</strong>
                </div>
              ))}
            </div>
            <div className="dashboard-grid">
              <section className="data-section">
                <div className="sectionhead">
                  <h2>Repositories</h2>
                  <button
                    className="primary"
                    onClick={() => setTab("Repositories")}
                  >
                    Manage repositories
                  </button>
                </div>
                <div className="data-list">
                  {dashboard.data?.repos.map((r) => (
                    <article className="panel row" key={r._id}>
                      <GitBranch size={20} />
                      <div>
                        <strong>
                          {r.owner}/{r.name}
                        </strong>
                        <p>{r.description}</p>
                      </div>
                      <small>
                        {r.latest
                          ? new Date(r.latest.createdAt).toLocaleString()
                          : "Awaiting analysis"}
                      </small>
                      <span className="badge" data-status={r.latest?.status}>
                        {r.latest?.status || "Imported"}
                      </span>
                      <button
                        onClick={() => {
                          chooseRepo(r._id);
                          setTab("Codebase Explorer");
                        }}
                      >
                        Explore <ArrowRight size={12} />
                      </button>
                    </article>
                  ))}
                </div>
                {!dashboard.data?.repos.length && (
                  <div className="empty">
                    <h2>Start exploring a codebase</h2>
                    <p>
                      Import a public GitHub repository or load the sample
                      project.
                    </p>
                    <button
                      className="primary"
                      onClick={() =>
                        action(async () => {
                          const r = await api<Repository>(
                            "/repositories/demo",
                            "POST",
                          );
                          chooseRepo(r._id);
                        }, "Demo loaded")
                      }
                      disabled={busy}
                    >
                      Load sample repository
                    </button>
                  </div>
                )}
              </section>
              <section className="data-section">
                <div className="sectionhead">
                  <h2>Recent analysis activity</h2>
                </div>
                <div className="data-list">
                  {dashboard.data?.recent.map((a) => (
                    <div className="panel row activity-entry" key={a._id}>
                      <History size={18} />
                      <span className="history-commit" title={a._id}>
                        {a.sha?.slice(0, 12) || a._id.slice(0, 12)}
                      </span>
                      <span className="badge" data-status={a.status}>
                        {a.status}
                      </span>
                      <small className="activity-time">
                        {dashboard.data?.repos.find(
                          (r) => r._id === a.repositoryId,
                        )?.name || "Repository"}{" "}
                        · {new Date(a.createdAt).toLocaleString()}
                      </small>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          </Status>
        )}
        {tab === "Repositories" && (
          <>
            <div className="repository-tools">
              <p>
                Connect new repositories, revisit existing snapshots, or rerun
                analysis.
              </p>
              <button className="primary" onClick={onAnalyze}>
                <Plus size={15} /> Connect repository / ZIP
              </button>
            </div>
            <form
              className="panel toolbar"
              onSubmit={(e) => {
                e.preventDefault();
                void action(async () => {
                  const r = await api<Repository>("/repositories", "POST", {
                    url,
                  });
                  chooseRepo(r._id);
                  setUrl("");
                }, "Repository imported");
              }}
            >
              <input
                aria-label="GitHub repository URL"
                placeholder="https://github.com/owner/repository"
                type="url"
                required
                value={url}
                onChange={(e) => setUrl(e.target.value)}
              />
              <button className="primary" disabled={busy}>
                Import repository
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  action(async () => {
                    const r = await api<Repository>(
                      "/repositories/demo",
                      "POST",
                    );
                    chooseRepo(r._id);
                  }, "Demo loaded")
                }
              >
                Load sample
              </button>
            </form>
            <Status loading={repos.isLoading} error={repos.error}>
              {repos.data?.map((r) => (
                <article className="panel repo" key={r._id}>
                  <div className="row">
                    <GitBranch />
                    <div>
                      <h2>
                        {r.owner}/{r.name}
                      </h2>
                      <p>{r.description}</p>
                    </div>
                    <span className="badge" data-status={r.latest?.status}>
                      {r.demo ? "Demo" : r.latest?.status || "Imported"}
                    </span>
                  </div>
                  <p className="repo-meta">
                    {r.source === "archive"
                      ? "Source: ZIP archive · Archive SHA-256: "
                      : `Branch: ${r.branch} · Commit: `}
                    {r.latest?.sha || "—"} · Files: {r.latest?.fileCount ?? "—"}{" "}
                    · Dependencies: {r.latest?.edgeCount ?? "—"} ·{" "}
                    {r.latest
                      ? new Date(r.latest.createdAt).toLocaleString()
                      : "No analysis yet"}
                  </p>
                  {r.latest?.message && (
                    <p className="notice">{r.latest.message}</p>
                  )}
                  <div className="toolbar">
                    {r.latest?.status === "complete" && (
                      <button
                        onClick={() => {
                          chooseRepo(r._id);
                          setTab("Codebase Explorer");
                        }}
                      >
                        Explore <ArrowRight size={13} />
                      </button>
                    )}
                    <button
                      className="primary"
                      disabled={busy}
                      onClick={() =>
                        onReanalyze
                          ? onReanalyze(r)
                          : action(
                              () =>
                                api(
                                  "/repositories/" + r._id + "/analyze",
                                  "POST",
                                ).then(() => {
                                  if (repoId === r._id) {
                                    setSnapshot("");
                                    setCycle(0);
                                  }
                                }),
                              "Analysis attempt saved",
                            )
                      }
                    >
                      Analyze
                    </button>
                    <button
                      onClick={() => {
                        chooseRepo(r._id);
                        setTab("Analysis History");
                      }}
                    >
                      History
                    </button>
                    <button
                      disabled={busy}
                      onClick={() => {
                        if (confirm("Delete repository and associated data?"))
                          void action(async () => {
                            await api("/repositories/" + r._id, "DELETE");
                            chooseRepo("");
                          }, "Repository deleted");
                      }}
                    >
                      Delete
                    </button>
                  </div>
                </article>
              ))}
            </Status>
          </>
        )}
        {!["Overview", "Repositories"].includes(tab) && !repo && (
          <div className="empty">
            Import or load a sample repository to continue.
          </div>
        )}
        {repo &&
          [
            "Codebase Explorer",
            "Dependency Graph",
            "Impact Analysis",
            "Circular Dependencies",
          ].includes(tab) && (
            <Status
              loading={files.isLoading || analysis.isLoading}
              error={files.error || analysis.error}
            >
              {!analysisId ? (
                <div className="empty">
                  Run an analysis from Repositories to explore source files.
                </div>
              ) : (
                <>
                  {!complete && (
                    <div className="notice">
                      {analysis.data?.status}:{" "}
                      {analysis.data?.message ||
                        "Dependency analysis results are unavailable."}
                    </div>
                  )}
                  {tab === "Codebase Explorer" && (
                    <div className="explorer">
                      <section className="panel tree">
                        <h3>Files</h3>
                        <input
                          aria-label="Search files"
                          placeholder="Find a file"
                          value={search}
                          onChange={(e) => setSearch(e.target.value)}
                        />
                        <Tree
                          files={filtered}
                          selected={selected}
                          onSelect={selectFile}
                        />
                      </section>
                      <section className="panel source">
                        <h3>{selected || "Source"}</h3>
                        <Status loading={detail.isLoading} error={detail.error}>
                          {selected && (
                            <Suspense
                              fallback={
                                <div
                                  className="skeleton"
                                  aria-label="Loading source editor"
                                />
                              }
                            >
                              <SourceViewer
                                path={selected}
                                content={detail.data?.content || ""}
                              />
                            </Suspense>
                          )}
                        </Status>
                      </section>
                      <section className="panel info">
                        <h3>File details</h3>
                        <p>{detail.data?.size ?? 0} bytes</p>
                        {complete ? (
                          <>
                            <h4>Imported modules</h4>
                            {detail.data?.imports?.map((i, n) => (
                              <p key={n}>{i.specifier}</p>
                            ))}
                            <h4>Dependencies</h4>
                            {list(detail.data?.dependencies)}
                            <h4>Dependents</h4>
                            {list(detail.data?.dependents)}
                          </>
                        ) : (
                          <p>
                            Dependency information awaits a completed analysis.
                          </p>
                        )}
                      </section>
                    </div>
                  )}
                  {complete && tab !== "Codebase Explorer" && (
                    <Status loading={edges.isLoading} error={edges.error}>
                      <div className="toolbar graph-toolbar">
                        <input
                          placeholder="Search graph"
                          aria-label="Search graph"
                          value={search}
                          onChange={(e) => setSearch(e.target.value)}
                        />
                        <select
                          aria-label="Folder filter"
                          value={folder}
                          onChange={(e) => setFolder(e.target.value)}
                        >
                          <option value="">All folders</option>
                          {[
                            ...new Set(
                              allFiles.map(
                                (f) =>
                                  f.path.split("/").slice(0, -1).join("/") +
                                  "/",
                              ),
                            ),
                          ]
                            .filter((f) => f !== "/")
                            .map((f) => (
                              <option key={f}>{f}</option>
                            ))}
                        </select>
                        <label className="graph-style-select">
                          Graph Style
                          <select
                            aria-label="Graph Style"
                            value={graphStyle}
                            onChange={(e) =>
                              setGraphStyle(
                                e.target.value as
                                  "flow" | "architecture" | "force",
                              )
                            }
                          >
                            <option value="flow">Dependency Flow</option>
                            <option value="architecture">
                              Architecture View
                            </option>
                            <option value="force">Force-Directed Graph</option>
                          </select>
                        </label>
                        {selector}
                        <label className="check">
                          <input
                            type="checkbox"
                            checked={neighbors}
                            onChange={(e) => setNeighbors(e.target.checked)}
                          />{" "}
                          Direct neighbors
                        </label>
                      </div>
                      <div className="graphlayout">
                        {graph}
                        <section className="panel info">
                          <h3>
                            {tab === "Impact Analysis"
                              ? "Potential impact"
                              : tab === "Circular Dependencies"
                                ? "Detected cycles"
                                : "Selected file"}
                          </h3>
                          {tab === "Impact Analysis" ? (
                            <Status
                              loading={impact.isLoading}
                              error={impact.error}
                            >
                              {graphStyle === "architecture" && (
                                <small className="mono">
                                  File-level impact
                                </small>
                              )}
                              <p>{selected}</p>
                              <div className="metric">
                                <strong>
                                  {(impact.data?.direct.length || 0) +
                                    (impact.data?.transitive.length || 0)}
                                </strong>
                                <small>Potentially affected files</small>
                              </div>
                              <p>Maximum depth: {impact.data?.maxDepth || 0}</p>
                              <h4>Direct dependents</h4>
                              {list(impact.data?.direct)}
                              <h4>Transitive dependents</h4>
                              {list(impact.data?.transitive)}
                              <p>
                                Review and regression-test affected modules at
                                their reported dependency depths.
                              </p>
                              {Object.entries(impact.data?.depths || {}).map(
                                ([p, d]) => (
                                  <small key={p}>
                                    {p} · depth {d}
                                    <br />
                                  </small>
                                ),
                              )}
                            </Status>
                          ) : tab === "Circular Dependencies" ? (
                            <Status
                              loading={cycles.isLoading}
                              error={cycles.error}
                            >
                              <p>
                                A circular dependency occurs when a chain of
                                imports leads back to the starting file. Cycles
                                can complicate initialization and increase
                                coupling.
                              </p>
                              {!!cycles.data?.length && (
                                <p>
                                  Select a cycle to highlight its import path in
                                  the graph.
                                </p>
                              )}
                              {cycles.data?.map((c, i) => (
                                <button
                                  className={
                                    "cycle " + (cycle === i ? "active" : "")
                                  }
                                  key={i}
                                  onClick={() => {
                                    setCycle(i);
                                    setSearch("");
                                    setFolder("");
                                    setNeighbors(false);
                                  }}
                                >
                                  Cycle {i + 1} · {c.length} files
                                  <br />
                                  {c.path.join(" → ")}
                                </button>
                              ))}
                              {!cycles.data?.length && (
                                <p>No cycles detected.</p>
                              )}
                            </Status>
                          ) : (
                            <Status
                              loading={detail.isLoading}
                              error={detail.error}
                            >
                              <p>{selected}</p>
                              <h4>Dependencies</h4>
                              {list(detail.data?.dependencies)}
                              <h4>Dependents</h4>
                              {list(detail.data?.dependents)}
                            </Status>
                          )}
                        </section>
                      </div>
                    </Status>
                  )}
                </>
              )}
            </Status>
          )}
        {repo && tab === "Issues" && (
          <Issues key={repoId} repo={repoId} files={allFiles} notify={notify} />
        )}
        {repo && tab === "Analysis History" && (
          <Status loading={history.isLoading} error={history.error}>
            {history.data?.map((a) => (
              <article className="panel row history-row" key={a._id}>
                <History />
                <div>
                  <strong className="history-commit">
                    {a.sha || "Unknown commit"}
                  </strong>
                  <p>
                    {repo.name} · Analysis {a._id} ·{" "}
                    {new Date(a.createdAt).toLocaleString()} · {a.fileCount}{" "}
                    files · {a.edgeCount} edges
                  </p>
                  {a.message && <p>{a.message}</p>}
                </div>
                <span className="badge" data-status={a.status}>
                  {a.status}
                </span>
                <button
                  onClick={() => {
                    setSnapshot(a._id);
                    setCycle(0);
                    setTab("Codebase Explorer");
                  }}
                >
                  Open snapshot
                </button>
              </article>
            ))}
            {!history.data?.length && (
              <div className="empty">No analysis snapshots.</div>
            )}
          </Status>
        )}
      </main>
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}
