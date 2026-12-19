import { useState, lazy, Suspense } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { GitBranch, History } from "lucide-react";
import { Sidebar } from "./layouts/Sidebar";
import { useWorkspace } from "./hooks/useWorkspace";
import { api } from "./api/http";
import type { Repository } from "./types";
import { Status } from "./components/Status";
import { Graph } from "./features/graph/Graph";
import { Tree } from "./features/explorer/Tree";
import { Issues } from "./features/issues/Issues";
const SourceViewer = lazy(() => import("./features/explorer/SourceViewer"));
export default function App() {
  const [tab, setTab] = useState("Overview"),
    [collapsed, setCollapsed] = useState(false),
    [repository, setRepository] = useState(""),
    [snapshot, setSnapshot] = useState(""),
    [file, setFile] = useState(""),
    [search, setSearch] = useState(""),
    [folder, setFolder] = useState(""),
    [neighbors, setNeighbors] = useState(false),
    [cycle, setCycle] = useState(0),
    [url, setUrl] = useState(""),
    [toast, setToast] = useState(""),
    [busy, setBusy] = useState(false);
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
  const allFiles = files.data || [],
    allEdges = edges.data || [];
  const neighborPaths = new Set([selected]);
  if (neighbors) {
    for (const edge of allEdges) {
      if (edge.source === selected) neighborPaths.add(edge.target);
      if (edge.target === selected) neighborPaths.add(edge.source);
    }
  }
  const filtered = allFiles.filter(
    (f) =>
      f.path.toLowerCase().includes(search.toLowerCase()) &&
      (!folder || f.path.startsWith(folder)) &&
      (!neighbors || neighborPaths.has(f.path)),
  );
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
          <button key={p} onClick={() => setFile(p)}>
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
      onChange={(e) => setFile(e.target.value)}
    >
      {allFiles.map((f) => (
        <option key={f.path}>{f.path}</option>
      ))}
    </select>
  );
  const graph = (
    <Graph
      files={filtered}
      edges={allEdges}
      selected={selected}
      highlight={
        tab === "Impact Analysis"
          ? [
              selected,
              ...(impact.data?.direct || []),
              ...(impact.data?.transitive || []),
            ]
          : tab === "Circular Dependencies"
            ? cycles.data?.[cycle]?.path || []
            : []
      }
      cyclePath={
        tab === "Circular Dependencies" ? cycles.data?.[cycle]?.path : undefined
      }
      onSelect={setFile}
    />
  );
  return (
    <div className={"app " + (collapsed ? "collapsed" : "")}>
      <Sidebar
        tab={tab}
        collapsed={collapsed}
        onToggle={() => setCollapsed(!collapsed)}
        onNavigate={(name) => {
          setTab(name);
          setSearch("");
          setNeighbors(false);
          setFolder("");
        }}
      />
      <main>
        <header>
          <div>
            <small>WORKSPACE / {tab.toUpperCase()}</small>
            <h1>{tab}</h1>
          </div>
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
                ["Repositories", dashboard.data?.repositories],
                ["Analyzed files", dashboard.data?.files],
                ["Dependencies", dashboard.data?.dependencies],
                ["Circular cycles", dashboard.data?.cycles],
                ["Open issues", dashboard.data?.openIssues],
              ].map(([label, value]) => (
                <div className="panel metric" key={label}>
                  <small>{label}</small>
                  <strong>{value ?? "—"}</strong>
                </div>
              ))}
            </div>
            <div className="sectionhead">
              <h2>Repositories</h2>
              <button
                className="primary"
                onClick={() => setTab("Repositories")}
              >
                Manage repositories
              </button>
            </div>
            {dashboard.data?.repos.map((r) => (
              <article className="panel row" key={r._id}>
                <GitBranch size={20} />
                <div>
                  <strong>
                    {r.owner}/{r.name}
                  </strong>
                  <p>{r.description}</p>
                </div>
                <span className="badge">{r.latest?.status || "Imported"}</span>
                <button
                  onClick={() => {
                    chooseRepo(r._id);
                    setTab("Codebase Explorer");
                  }}
                >
                  Explore
                </button>
              </article>
            ))}
            {!dashboard.data?.repos.length && (
              <div className="empty">
                <h2>Start exploring a codebase</h2>
                <p>
                  Import a public GitHub repository or load the sample project.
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
            <h2>Recent analysis activity</h2>
            {dashboard.data?.recent.map((a) => (
              <div className="panel row" key={a._id}>
                <History size={18} />
                <span>{a.sha || "Pending commit"}</span>
                <span className="badge">{a.status}</span>
                <small>{new Date(a.createdAt).toLocaleString()}</small>
              </div>
            ))}
          </Status>
        )}
        {tab === "Repositories" && (
          <>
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
                    <span className="badge">
                      {r.demo ? "Demo" : r.latest?.status || "Imported"}
                    </span>
                  </div>
                  <p>
                    Branch: {r.branch} · Commit: {r.latest?.sha || "—"} · Files:{" "}
                    {r.latest?.fileCount ?? "—"} · Dependencies:{" "}
                    {r.latest?.edgeCount ?? "—"} ·{" "}
                    {r.latest
                      ? new Date(r.latest.createdAt).toLocaleString()
                      : "No analysis yet"}
                  </p>
                  {r.latest?.message && (
                    <p className="notice">{r.latest.message}</p>
                  )}
                  <div className="toolbar">
                    <button
                      className="primary"
                      disabled={busy}
                      onClick={() =>
                        action(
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
                          onSelect={setFile}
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
                      <div className="toolbar">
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
                                Cycles can complicate initialization and
                                increase coupling.
                              </p>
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
              <article className="panel row" key={a._id}>
                <History />
                <div>
                  <strong>{a.sha || "Unknown commit"}</strong>
                  <p>
                    {new Date(a.createdAt).toLocaleString()} · {a.fileCount}{" "}
                    files · {a.edgeCount} edges
                  </p>
                  {a.message && <p>{a.message}</p>}
                </div>
                <span className="badge">{a.status}</span>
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
