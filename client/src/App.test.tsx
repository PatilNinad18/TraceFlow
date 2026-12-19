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
import type { Analysis, Issue } from "./types";
import App from "./App";

// Keep the real Graph component and inspect the directed nodes and edges it
// supplies to React Flow without requiring a browser layout engine.
vi.mock("@xyflow/react", () => ({
  ReactFlow: ({
    nodes,
    edges,
    onNodeClick,
  }: {
    nodes: Node[];
    edges: FlowEdge[];
    onNodeClick: (event: unknown, node: Node) => void;
  }) => (
    <div data-testid="graph">
      {nodes.map((node) => (
        <button
          key={node.id}
          data-testid={`node-${node.id}`}
          onClick={() => onNodeClick(null, node)}
        >
          {String(node.data.label)}
        </button>
      ))}
      {edges.map((edge) => (
        <span
          key={edge.id}
          data-testid={`edge-${edge.source}-${edge.target}`}
          data-color={edge.style?.stroke}
        />
      ))}
    </div>
  ),
  Background: () => null,
  Controls: () => null,
  MiniMap: () => null,
  MarkerType: { ArrowClosed: "arrowclosed" },
}));
vi.mock("./features/explorer/SourceViewer", () => ({
  default: ({ content }: { content: string }) => (
    <pre data-testid="source">{content}</pre>
  ),
}));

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

function setup({ graphError = false } = {}) {
  let issues: Issue[] = [];
  const fetchMock = vi.fn(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), "http://localhost");
      const path = url.pathname;
      const respond = (data: unknown) =>
        new Response(JSON.stringify({ data }), {
          headers: { "Content-Type": "application/json" },
        });
      if (path === "/api/repositories") return respond(repositories);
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
      <App />
    </QueryClientProvider>,
  );
  return fetchMock;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

test("renders dependency graph, applies filters, shows impact and highlights the exact selected cycle", async () => {
  setup();
  fireEvent.click(screen.getByRole("button", { name: "Dependency Graph" }));
  await screen.findByTestId(`edge-${a}-${b}`);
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
  expect(
    screen.getByText("Potentially affected files").previousElementSibling
      ?.textContent,
  ).toBe("3");
  fireEvent.click(
    screen.getByRole("button", { name: "Circular Dependencies" }),
  );
  await screen.findByRole("button", { name: /Cycle 1/ });
  expect(screen.getByTestId(`edge-${a}-${b}`).getAttribute("data-color")).toBe(
    "#fbbf24",
  );
  expect(screen.getByTestId(`edge-${a}-${c}`).getAttribute("data-color")).toBe(
    "#74829d",
  );
  fireEvent.click(screen.getByRole("button", { name: /Cycle 2/ }));
  expect(screen.getByTestId(`edge-${a}-${c}`).getAttribute("data-color")).toBe(
    "#fbbf24",
  );
  expect(screen.getByTestId(`edge-${a}-${b}`).getAttribute("data-color")).toBe(
    "#74829d",
  );
});

test("reports dependency request errors instead of an empty graph", async () => {
  setup({ graphError: true });
  fireEvent.click(screen.getByRole("button", { name: "Dependency Graph" }));
  expect((await screen.findByRole("alert")).textContent).toBe(
    "Dependency request failed",
  );
  expect(screen.queryByTestId("graph")).toBeNull();
});

test("opens earlier snapshots and returns to the latest after reanalysis", async () => {
  const fetchMock = setup();
  fireEvent.click(screen.getByRole("button", { name: "Analysis History" }));
  await screen.findByText("previous-commit");
  fireEvent.click(screen.getAllByRole("button", { name: "Open snapshot" })[1]);
  expect((await screen.findByTestId("source")).textContent).toBe(
    "source for old.js",
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Repositories" }),
  );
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
  await screen.findByText(/Resolved · Medium/);
  fireEvent.click(screen.getByRole("button", { name: "Delete" }));
  await screen.findByText("No issues found.");
});
