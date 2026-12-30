// @vitest-environment jsdom
import { afterEach, expect, test, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Edge as FlowEdge, Node } from "@xyflow/react";
import type { ReactNode } from "react";
import type { Analysis, Issue } from "./types";
import type { ForceLink, ForceNode } from "./features/graph/forceGraphData";
import App, { Workspace } from "./App";
import { Auth } from "./pages/Auth";
import { api, resetRequests } from "./api/http";

// Keep the real Graph component and inspect the directed nodes and edges it
// supplies to React Flow without requiring a browser layout engine.
vi.mock("@xyflow/react", () => ({
  ReactFlow: ({
    nodes,
    edges,
    onNodeClick,
    children,
  }: {
    nodes: Node[];
    edges: FlowEdge[];
    onNodeClick: (event: unknown, node: Node) => void;
    children?: ReactNode;
  }) => (
    <div data-testid="graph">
      {nodes.map((node) =>
        typeof node.data.label === "string" ? (
          <button
            key={node.id}
            data-testid={`node-${node.id}`}
            onClick={() => onNodeClick(null, node)}
          >
            {String(node.data.label)}
          </button>
        ) : (
          <div
            key={node.id}
            role="button"
            tabIndex={0}
            data-testid={`node-${node.id}`}
            onClick={() => onNodeClick(null, node)}
          >
            {node.data.label as ReactNode}
          </div>
        ),
      )}
      {edges.map((edge) => (
        <span
          key={edge.id}
          data-testid={`edge-${edge.source}-${edge.target}`}
          data-color={edge.style?.stroke}
        />
      ))}
      {children}
    </div>
  ),
  Background: () => null,
  Controls: () => null,
  MiniMap: () => <div data-testid="minimap" />,
  MarkerType: { ArrowClosed: "arrowclosed" },
}));
vi.mock("./features/explorer/SourceViewer", () => ({
  default: ({ content }: { content: string }) => (
    <pre data-testid="source">{content}</pre>
  ),
}));
vi.mock("react-force-graph-2d", async () => {
  const { forwardRef, useImperativeHandle } = await import("react");
  return {
    default: forwardRef(function MockForceGraph(
      {
        graphData,
        nodeVal,
        linkColor,
        onNodeClick,
        onNodeHover,
      }: {
        graphData: { nodes: ForceNode[]; links: ForceLink[] };
        nodeVal: (node: ForceNode) => number;
        linkColor: (link: ForceLink) => string;
        onNodeClick: (node: ForceNode) => void;
        onNodeHover: (node: ForceNode | null) => void;
      },
      ref,
    ) {
      useImperativeHandle(ref, () => ({
        d3Force: () => undefined,
        d3ReheatSimulation: () => undefined,
      }));
      return (
        <div data-testid="force-renderer">
          {graphData.nodes.map((node) => (
            <button
              key={node.id}
              data-testid={`force-node-${node.id}`}
              data-size={nodeVal(node)}
              onMouseEnter={() => onNodeHover(node)}
              onMouseLeave={() => onNodeHover(null)}
              onClick={() => onNodeClick(node)}
            >
              {node.id}
            </button>
          ))}
          {graphData.links.map((link) => (
            <span
              key={link.key}
              data-testid={`force-edge-${link.from}-${link.to}`}
              data-color={linkColor(link)}
            />
          ))}
        </div>
      );
    }),
  };
});

const paths = [
  "src/a.js",
  "src/b.js",
  "src/c.js",
  "other/d.js",
  "other/isolated.js",
];
const [a, b, c, d] = paths;
const edges = [
  { source: a, target: b },
  { source: b, target: c },
  { source: c, target: a },
  { source: a, target: c },
  { source: d, target: a },
];
const cycles = [
  { path: [a, b, c, a], length: 3 },
  { path: [a, c, a], length: 2 },
];
const latest: Analysis = {
  _id: "latest",
  repositoryId: "repo",
  sha: "latest-commit",
  status: "complete",
  fileCount: paths.length,
  edgeCount: edges.length,
  cycleCount: cycles.length,
  createdAt: "2026-01-02T00:00:00Z",
};
const previous = {
  ...latest,
  _id: "previous",
  sha: "previous-commit",
  fileCount: 1,
  edgeCount: 0,
  cycleCount: 0,
};
const repositories = [
  {
    _id: "repo",
    name: "example",
    owner: "owner",
    url: "https://github.com/owner/example",
    description: "Example repository",
    branch: "main",
    demo: false,
    latest,
  },
];

function setup({ graphError = false, landing = false } = {}) {
  let issues: Issue[] = [];
  let statusChecks = 0;
  const fetchMock = vi.fn(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), "http://localhost");
      const path = url.pathname;
      const respond = (data: unknown) =>
        new Response(JSON.stringify({ data }), {
          headers: { "Content-Type": "application/json" },
        });
      if (path === "/api/auth/me")
        return respond({
          _id: "profile",
          name: "Test",
          email: "test@example.test",
        });
      if (path === "/api/repositories")
        return respond(
          init?.method === "POST" ? repositories[0] : repositories,
        );
      if (path === "/api/dashboard")
        return respond({
          repositories: 1,
          files: paths.length,
          dependencies: edges.length,
          cycles: cycles.length,
          openIssues: 0,
          recent: [latest],
          repos: repositories,
        });
      if (path === "/api/repositories/repo/analyses")
        return respond([latest, previous]);
      if (path === "/api/repositories/repo/analyze") return respond(latest);
      if (path === "/api/repositories/repo/analyses/start")
        return respond({ ...latest, status: "running", stage: "fetching" });
      if (path === "/api/analyses/latest/status")
        return respond(
          statusChecks++ === 0
            ? {
                ...latest,
                status: "running",
                stage: "scanning",
                scannedFiles: 1,
                totalFiles: 5,
              }
            : { ...latest, stage: "complete" },
        );
      if (path === "/api/analyses/latest") return respond(latest);
      if (path === "/api/analyses/previous") return respond(previous);
      if (path.endsWith("/files"))
        return respond(
          (path.includes("previous") ? ["old.js"] : paths).map((path) => ({
            path,
            size: 12,
          })),
        );
      if (path.endsWith("/dependencies")) {
        if (graphError)
          return new Response(
            JSON.stringify({ error: { message: "Dependency request failed" } }),
            { status: 503 },
          );
        return respond(path.includes("previous") ? [] : edges);
      }
      if (path.endsWith("/cycles"))
        return respond(path.includes("previous") ? [] : cycles);
      if (path.endsWith("/file")) {
        const selected = url.searchParams.get("path");
        return respond({
          path: selected,
          size: 12,
          content: `source for ${selected}`,
          imports: [],
          dependencies: edges
            .filter((edge) => edge.source === selected)
            .map((edge) => edge.target),
          dependents: edges
            .filter((edge) => edge.target === selected)
            .map((edge) => edge.source),
        });
      }
      if (path.endsWith("/impact"))
        return respond({
          file: a,
          direct: [c, d],
          transitive: [b],
          depths: { [c]: 1, [d]: 1, [b]: 2 },
          maxDepth: 2,
        });
      if (path === "/api/issues") {
        if (init?.method === "POST") {
          issues = [
            {
              ...JSON.parse(String(init.body)),
              _id: "issue",
              createdAt: "2026-01-02",
              updatedAt: "2026-01-02",
            },
          ];
          return respond(issues[0]);
        }
        return respond(issues);
      }
      if (path === "/api/issues/issue") {
        if (init?.method === "PATCH") {
          issues = [{ ...issues[0], ...JSON.parse(String(init.body)) }];
          return respond(issues[0]);
        }
        if (init?.method === "DELETE") {
          issues = [];
          return respond({ deleted: true });
        }
      }
      throw new Error(`Unexpected request: ${path}`);
    },
  );
  vi.stubGlobal("fetch", fetchMock);
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  render(
    <QueryClientProvider client={queryClient}>
      {landing ? <App /> : <Workspace />}
    </QueryClientProvider>,
  );
  return fetchMock;
}

afterEach(() => {
  cleanup();
  resetRequests();
  window.location.hash = "";
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function authResponse(data: unknown, status = 200) {
  return new Response(
    JSON.stringify(
      status === 401
        ? { error: { message: "Invalid email or password" } }
        : { data },
    ),
    { status },
  );
}

test("protects direct workspace navigation, validates signup and opens an empty dashboard", async () => {
  window.location.hash = "#workspace";
  vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
  const fetchMock = vi.fn(async (path: string) => {
    if (path === "/api/auth/signup")
      return authResponse(
        { _id: "new", name: "New User", email: "new@example.test" },
        201,
      );
    if (path === "/api/repositories") return authResponse([]);
    if (path === "/api/dashboard")
      return authResponse({
        repositories: 0,
        files: 0,
        dependencies: 0,
        cycles: 0,
        openIssues: 0,
        recent: [],
        repos: [],
      });
    return authResponse(null, 401);
  });
  vi.stubGlobal("fetch", fetchMock);
  render(<App />);
  await screen.findByRole("heading", { name: "Sign in to Tracelyt" });
  expect(window.location.hash).toBe("#login");
  expect(
    fetchMock.mock.calls.some(([path]) => path === "/api/repositories"),
  ).toBe(false);
  fireEvent.click(screen.getByRole("button", { name: "Sign up" }));
  fireEvent.change(screen.getByLabelText("Name"), {
    target: { value: "New User" },
  });
  fireEvent.change(screen.getByLabelText("Email"), {
    target: { value: "NEW@example.test" },
  });
  const password = screen.getByLabelText("Password");
  expect(password.getAttribute("minlength")).toBe("8");
  expect(screen.getByText(/Use 8 to 1,024 characters/)).toBeTruthy();
  fireEvent.change(password, { target: { value: "seven!!" } });
  const confirm = screen.getByLabelText("Confirm password");
  fireEvent.change(confirm, { target: { value: "seven!!" } });
  fireEvent.click(screen.getByRole("button", { name: "Sign up" }));
  expect(screen.getByRole("alert").textContent).toContain(
    "Use at least 8 characters.",
  );
  fireEvent.change(password, { target: { value: "R3d!Fox9" } });
  fireEvent.click(screen.getByRole("button", { name: "Show password" }));
  expect(password.getAttribute("type")).toBe("text");
  fireEvent.change(confirm, { target: { value: "different" } });
  fireEvent.click(screen.getByRole("button", { name: "Sign up" }));
  expect(screen.getByRole("alert").textContent).toContain(
    "Passwords must match",
  );
  fireEvent.change(confirm, { target: { value: "R3d!Fox9" } });
  fireEvent.click(screen.getByRole("button", { name: "Sign up" }));
  await screen.findByText("Start exploring a codebase");
  expect(fetchMock).toHaveBeenCalledWith(
    "/api/auth/signup",
    expect.objectContaining({
      method: "POST",
      credentials: "same-origin",
      headers: expect.objectContaining({ "X-Tracelyt-Request": "1" }),
    }),
  );
});

test("signup accepts long passwords and displays the server's password safety feedback", async () => {
  const message =
    "This password appeared in a data breach. Choose a different password.";
  const fetchMock = vi
    .fn()
    .mockResolvedValue(
      new Response(JSON.stringify({ error: { message } }), { status: 400 }),
    );
  vi.stubGlobal("fetch", fetchMock);
  render(
    <Auth signup onSuccess={vi.fn()} onSwitch={vi.fn()} onHome={vi.fn()} />,
  );
  fireEvent.change(screen.getByLabelText("Name"), {
    target: { value: "Tester" },
  });
  fireEvent.change(screen.getByLabelText("Email"), {
    target: { value: "user@example.test" },
  });
  const submit = (value: string) => {
    fireEvent.change(screen.getByLabelText("Password"), { target: { value } });
    fireEvent.change(screen.getByLabelText("Confirm password"), {
      target: { value },
    });
    fireEvent.click(screen.getByRole("button", { name: "Sign up" }));
  };
  submit("é".repeat(1025));
  expect(screen.getByRole("alert").textContent).toContain(
    "Use at most 1,024 characters.",
  );
  expect(fetchMock).not.toHaveBeenCalled();
  submit("é".repeat(1023) + "a");
  await screen.findByText(message);
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

test("restores a profile, clears the workspace on logout and loads the next account independently", async () => {
  window.location.hash = "#workspace";
  vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
  let first = true;
  const profile = { _id: "one", name: "First", email: "first@example.test" };
  const next = { _id: "two", name: "Second", email: "second@example.test" };
  const fetchMock = vi.fn(async (path: string) => {
    if (path === "/api/auth/me") return authResponse(profile);
    if (path === "/api/auth/logout") return authResponse({ loggedOut: true });
    if (path === "/api/auth/login") {
      first = false;
      return authResponse(next);
    }
    const repos = first
      ? [{ _id: "private", name: "secret", owner: "first", url: "demo:test" }]
      : [];
    if (path === "/api/repositories") return authResponse(repos);
    if (path === "/api/dashboard")
      return authResponse({
        repositories: repos.length,
        files: 0,
        dependencies: 0,
        cycles: 0,
        openIssues: 0,
        recent: [],
        repos,
      });
    return authResponse([]);
  });
  vi.stubGlobal("fetch", fetchMock);
  render(<App />);
  await screen.findByText("first/secret", { selector: "strong" });
  fireEvent.click(screen.getByLabelText("Account menu"));
  expect(screen.getByText(profile.email)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Log out" }));
  await screen.findByRole("heading", { name: "Sign in to Tracelyt" });
  expect(screen.queryByText("first/secret")).toBeNull();
  fireEvent.change(screen.getByLabelText("Email"), {
    target: { value: next.email },
  });
  fireEvent.change(screen.getByLabelText("Password"), {
    target: { value: "test password" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Log in" }));
  await screen.findByText("Start exploring a codebase");
  expect(screen.queryByText("first/secret")).toBeNull();
  expect(screen.getByLabelText("Account menu").textContent).toBe("Second");
});

test("concurrent requests share a single refresh and retry once", async () => {
  let renewed = false;
  const fetchMock = vi.fn(async (path: string) => {
    if (path === "/api/auth/refresh") {
      renewed = true;
      return authResponse({ refreshed: true });
    }
    return renewed ? authResponse(path) : authResponse(null, 401);
  });
  vi.stubGlobal("fetch", fetchMock);
  expect(await Promise.all([api("/dashboard"), api("/repositories")])).toEqual([
    "/api/dashboard",
    "/api/repositories",
  ]);
  expect(
    fetchMock.mock.calls.filter(([path]) => path === "/api/auth/refresh"),
  ).toHaveLength(1);
});

test("landing opens real repository submission and follows analysis status into the selected workspace", async () => {
  window.location.hash = "";
  vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
  const fetchMock = setup({ landing: true });
  expect(
    screen.getByRole("heading", { name: /Understand Your Codebase/ }),
  ).toBeTruthy();
  fireEvent.click(
    screen.getAllByRole("button", { name: "Analyze Repository" })[0],
  );
  expect(
    await screen.findByRole("heading", { name: "Connect your codebase." }),
  ).toBeTruthy();
  fireEvent.change(screen.getByLabelText("GitHub repository URL"), {
    target: { value: "https://github.com/owner/example" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Analyze Repository" }));
  await screen.findByText("Scanning source files");
  await screen.findByRole(
    "heading",
    { name: "Codebase Explorer" },
    { timeout: 8000 },
  );
  expect(fetchMock).toHaveBeenCalledWith(
    "/api/repositories/repo/analyses/start",
    expect.objectContaining({ method: "POST" }),
  );
  expect(
    (screen.getByLabelText("Active repository") as HTMLSelectElement).value,
  ).toBe("repo");
}, 15000);

test("ZIP submission validates selection and sends the archive before starting analysis", async () => {
  window.location.hash = "";
  vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
  const open = vi.fn();
  const send = vi.fn();
  class ArchiveRequest {
    upload: {
      onprogress?: (event: {
        lengthComputable: boolean;
        loaded: number;
        total: number;
      }) => void;
    } = {};
    onload?: () => void;
    status = 201;
    responseText = JSON.stringify({
      data: { ...repositories[0], source: "archive" },
    });
    open = open;
    setRequestHeader() {
      /* Test records the HTTP method and body. */
    }
    send(file: File) {
      send(file);
      this.upload.onprogress?.({
        lengthComputable: true,
        loaded: file.size,
        total: file.size,
      });
      queueMicrotask(() => this.onload?.());
    }
  }
  vi.stubGlobal("XMLHttpRequest", ArchiveRequest);
  const fetchMock = setup({ landing: true });
  fireEvent.click(
    screen.getAllByRole("button", { name: "Analyze Repository" })[0],
  );
  await screen.findByRole("heading", { name: "Connect your codebase." });
  fireEvent.click(screen.getByRole("button", { name: /Upload ZIP/ }));
  const input = screen.getByLabelText("Repository ZIP archive");
  fireEvent.change(input, {
    target: { files: [new File(["x"], "wrong.txt")] },
  });
  expect(screen.getByRole("alert").textContent).toContain(
    "Choose a ZIP archive",
  );
  const zip = new File(["zip fixture"], "repository.zip", {
    type: "application/zip",
  });
  fireEvent.change(input, { target: { files: [zip] } });
  fireEvent.click(screen.getByRole("button", { name: "Analyze Repository" }));
  await screen.findByRole(
    "heading",
    { name: "Codebase Explorer" },
    { timeout: 8000 },
  );
  expect(open).toHaveBeenCalledWith(
    "POST",
    "/api/repositories/archive?name=repository.zip",
  );
  expect(send).toHaveBeenCalledWith(zip);
  expect(fetchMock).toHaveBeenCalledWith(
    "/api/repositories/repo/analyses/start",
    expect.objectContaining({ method: "POST" }),
  );
}, 15000);

test("renders dependency graph, applies filters, shows impact and highlights the exact selected cycle", async () => {
  setup();
  fireEvent.click(screen.getByRole("button", { name: "Dependency Graph" }));
  await screen.findByTestId(`edge-${a}-${b}`);
  expect(screen.getByRole("main").classList.contains("graph-page")).toBe(true);
  expect(screen.queryByTestId("minimap")).toBeNull();
  expect(
    within(screen.getByTestId("graph")).getAllByRole("button"),
  ).toHaveLength(5);
  fireEvent.change(screen.getByLabelText("Folder filter"), {
    target: { value: "src/" },
  });
  expect(screen.queryByTestId(`node-${d}`)).toBeNull();
  fireEvent.change(screen.getByLabelText("Folder filter"), {
    target: { value: "" },
  });
  fireEvent.click(screen.getByTestId(`node-${a}`));
  fireEvent.click(screen.getByLabelText("Direct neighbors"));
  expect(screen.queryByTestId("node-other/isolated.js")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Impact Analysis" }));
  await screen.findByText("Maximum depth: 2");
  expect(screen.getByRole("main").classList.contains("graph-page")).toBe(true);
  expect(screen.queryByTestId("minimap")).toBeNull();
  expect(
    screen.getByText("Potentially affected files").previousElementSibling
      ?.textContent,
  ).toBe("3");
  fireEvent.click(
    screen.getByRole("button", { name: "Circular Dependencies" }),
  );
  await screen.findByRole("button", { name: /Cycle 1/ });
  expect(screen.getByRole("main").classList.contains("graph-page")).toBe(true);
  expect(screen.queryByTestId("minimap")).toBeNull();
  expect(screen.getByTestId(`edge-${a}-${b}`).getAttribute("data-color")).toBe(
    "#c18b55",
  );
  expect(screen.getByTestId(`edge-${a}-${c}`).getAttribute("data-color")).toBe(
    "#8799b1",
  );
  fireEvent.click(screen.getByRole("button", { name: /Cycle 2/ }));
  expect(screen.getByTestId(`edge-${a}-${c}`).getAttribute("data-color")).toBe(
    "#c18b55",
  );
  expect(screen.getByTestId(`edge-${a}-${b}`).getAttribute("data-color")).toBe(
    "#8799b1",
  );
});

test("switches to grouped architecture without reanalyzing and preserves file selection and filters", async () => {
  const fetchMock = setup();
  fireEvent.click(screen.getByRole("button", { name: "Impact Analysis" }));
  await screen.findByText("Maximum depth: 2");
  fireEvent.change(screen.getByLabelText("Folder filter"), {
    target: { value: "src/" },
  });
  fireEvent.change(screen.getByLabelText("Graph Style"), {
    target: { value: "architecture" },
  });
  await screen.findByTestId("node-module:src");
  expect(screen.queryByTestId("node-module:other")).toBeNull();
  expect(
    (screen.getByLabelText("Selected file") as HTMLSelectElement).value,
  ).toBe(a);
  fireEvent.click(screen.getByRole("button", { name: "Expand src" }));
  expect(screen.getByTestId(`edge-file:${a}-file:${b}`)).toBeTruthy();
  expect(screen.getByText("Maximum depth: 2")).toBeTruthy();
  fireEvent.click(screen.getByTestId(`node-file:${b}`));
  await waitFor(() =>
    expect(fetchMock).toHaveBeenCalledWith(
      `/api/analyses/latest/impact?path=${encodeURIComponent(b)}`,
      expect.objectContaining({ method: "GET" }),
    ),
  );
  fireEvent.change(screen.getByLabelText("Graph Style"), {
    target: { value: "flow" },
  });
  expect(screen.getByTestId(`node-${a}`)).toBeTruthy();
  expect(
    (screen.getByLabelText("Selected file") as HTMLSelectElement).value,
  ).toBe(b);
  expect(
    (screen.getByLabelText("Folder filter") as HTMLSelectElement).value,
  ).toBe("src/");
  fireEvent.change(screen.getByLabelText("Graph Style"), {
    target: { value: "architecture" },
  });
  expect(screen.getByTestId(`node-file:${b}`)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Reset layout" }));
  expect(screen.queryByTestId(`node-file:${b}`)).toBeNull();
  expect(
    fetchMock.mock.calls.some(
      ([path, init]) =>
        String(path).includes("/analy") && init?.method === "POST",
    ),
  ).toBe(false);
});

test("reports dependency request errors instead of an empty graph", async () => {
  setup({ graphError: true });
  fireEvent.click(screen.getByRole("button", { name: "Dependency Graph" }));
  expect((await screen.findByRole("alert")).textContent).toBe(
    "Dependency request failed",
  );
  expect(screen.queryByTestId("graph")).toBeNull();
});

test("force graph uses snapshot metrics, keeps filters and selection across styles, and highlights the chosen cycle", async () => {
  const fetchMock = setup();
  fireEvent.click(screen.getByRole("button", { name: "Dependency Graph" }));
  await screen.findByTestId(`node-${a}`);
  const style = screen.getByLabelText("Graph Style") as HTMLSelectElement;
  expect([...style.options].map((option) => option.text)).toEqual([
    "Dependency Flow",
    "Architecture View",
    "Force-Directed Graph",
  ]);
  fireEvent.change(style, { target: { value: "force" } });
  const node = await screen.findByTestId(`force-node-${a}`);
  const radiusSquared = node.getAttribute("data-size");
  fireEvent.mouseEnter(node);
  expect(screen.getByRole("tooltip").textContent).toContain(
    "2 incoming · 2 outgoing",
  );
  fireEvent.mouseLeave(node);
  fireEvent.change(screen.getByLabelText("Folder filter"), {
    target: { value: "src/" },
  });
  expect(screen.queryByTestId(`force-node-${d}`)).toBeNull();
  expect(screen.getByTestId(`force-node-${a}`).getAttribute("data-size")).toBe(
    radiusSquared,
  );
  fireEvent.change(screen.getByLabelText("Search graph"), {
    target: { value: "b.js" },
  });
  expect(screen.queryByTestId(`force-node-${a}`)).toBeNull();
  fireEvent.click(screen.getByTestId(`force-node-${b}`));
  expect(
    (screen.getByLabelText("Selected file") as HTMLSelectElement).value,
  ).toBe(b);
  fireEvent.change(style, { target: { value: "flow" } });
  expect(screen.getByTestId(`node-${b}`)).toBeTruthy();
  expect(screen.queryByTestId(`node-${a}`)).toBeNull();
  fireEvent.change(style, { target: { value: "force" } });
  fireEvent.change(screen.getByLabelText("Search graph"), {
    target: { value: "" },
  });
  fireEvent.change(screen.getByLabelText("Node size metric"), {
    target: { value: "uniform" },
  });
  expect(screen.getByTestId(`force-node-${a}`).getAttribute("data-size")).toBe(
    "64",
  );
  fireEvent.click(screen.getByRole("button", { name: "Impact Analysis" }));
  await screen.findByText("Maximum depth: 2");
  expect(screen.getByTestId("force-renderer")).toBeTruthy();
  expect(screen.getByText("Direct", { exact: true })).toBeTruthy();
  expect(screen.getByText("Transitive", { exact: true })).toBeTruthy();
  fireEvent.click(
    screen.getByRole("button", { name: "Circular Dependencies" }),
  );
  await screen.findByRole("button", { name: /Cycle 1/ });
  expect(
    screen.getByTestId(`force-edge-${a}-${b}`).getAttribute("data-color"),
  ).toBe("#ffc781");
  expect(
    screen.getByTestId(`force-edge-${a}-${c}`).getAttribute("data-color"),
  ).toMatch(/^#[0-9a-f]{6}90$/);
  fireEvent.click(screen.getByRole("button", { name: /Cycle 2/ }));
  expect(
    screen.getByTestId(`force-edge-${a}-${c}`).getAttribute("data-color"),
  ).toBe("#ffc781");
  expect(
    screen.getByTestId(`force-edge-${a}-${b}`).getAttribute("data-color"),
  ).toMatch(/^#[0-9a-f]{6}90$/);
  expect(
    fetchMock.mock.calls.some(
      ([path, init]) =>
        String(path).includes("/analy") && init?.method === "POST",
    ),
  ).toBe(false);
}, 15000);

test("opens earlier snapshots and returns to the latest after reanalysis", async () => {
  const fetchMock = setup();
  fireEvent.click(screen.getByRole("button", { name: "Analysis History" }));
  await screen.findByText("previous-commit");
  fireEvent.click(screen.getAllByRole("button", { name: "Open snapshot" })[1]);
  expect((await screen.findByTestId("source")).textContent).toBe(
    "source for old.js",
  );
  fireEvent.click(screen.getByRole("button", { name: "Repositories" }));
  fireEvent.click(screen.getByRole("button", { name: "Analyze" }));
  await screen.findByText("Analysis attempt saved");
  expect(fetchMock).toHaveBeenCalledWith(
    "/api/repositories/repo/analyze",
    expect.objectContaining({ method: "POST" }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Codebase Explorer" }));
  await waitFor(() =>
    expect(screen.getByTestId("source").textContent).not.toBe(
      "source for old.js",
    ),
  );
});

test("creates, edits and deletes a file-associated issue", async () => {
  const fetchMock = setup();
  vi.spyOn(window, "confirm").mockReturnValue(true);
  fireEvent.click(screen.getByRole("button", { name: "Issues" }));
  await screen.findByText("No issues found.");
  fireEvent.click(screen.getByRole("button", { name: "+ New issue" }));
  fireEvent.change(screen.getByLabelText("Title"), {
    target: { value: "Review dependency" },
  });
  const select = screen.getByLabelText(
    "Associated source files",
  ) as HTMLSelectElement;
  await waitFor(() => expect(select.options.length).toBe(paths.length));
  select.options[0].selected = true;
  fireEvent.change(select);
  fireEvent.click(screen.getByRole("button", { name: "Save issue" }));
  await screen.findByText("Review dependency");
  expect(fetchMock).toHaveBeenCalledWith(
    "/api/issues",
    expect.objectContaining({
      method: "POST",
      body: expect.stringContaining(a),
    }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Edit" }));
  fireEvent.change(screen.getByLabelText("Status"), {
    target: { value: "Resolved" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Save issue" }));
  await waitFor(() =>
    expect(
      within(
        screen.getByText("Review dependency").closest("article")!,
      ).getByText("Resolved"),
    ).toBeTruthy(),
  );
  fireEvent.click(screen.getByRole("button", { name: "Delete" }));
  await screen.findByText("No issues found.");
});
