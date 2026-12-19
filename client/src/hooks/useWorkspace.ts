import { useQuery } from "@tanstack/react-query";
import { api } from "../api/http";
import type {
  Repository,
  Analysis,
  SourceFile,
  Edge,
  Cycle,
  Impact,
  Dashboard,
} from "../types";
export function useWorkspace(
  tab: string,
  repository: string,
  snapshot: string,
  file: string,
) {
  const repos = useQuery({
    queryKey: ["repos"],
    queryFn: () => api<Repository[]>("/repositories"),
  });
  const repo = repos.data?.find((r) => r._id === repository) || repos.data?.[0];
  const repoId = repo?._id || "";
  const analysisId = snapshot || repo?.latest?._id || "";
  const dashboard = useQuery({
    queryKey: ["dashboard"],
    queryFn: () => api<Dashboard>("/dashboard"),
    enabled: tab === "Overview",
  });
  const history = useQuery({
    queryKey: ["history", repoId],
    queryFn: () => api<Analysis[]>("/repositories/" + repoId + "/analyses"),
    enabled: !!repoId,
  });
  const analysis = useQuery({
    queryKey: ["analysis", analysisId],
    queryFn: () => api<Analysis>("/analyses/" + analysisId),
    enabled: !!analysisId,
  });
  const files = useQuery({
    queryKey: ["files", analysisId],
    queryFn: () =>
      api<SourceFile[]>("/analyses/" + analysisId + "/files?limit=1000"),
    enabled: !!analysisId,
  });
  const selected = files.data?.some((f) => f.path === file)
    ? file
    : files.data?.[0]?.path || "";
  const complete = analysis.data?.status === "complete";
  const edges = useQuery({
    queryKey: ["edges", analysisId],
    queryFn: () => api<Edge[]>("/analyses/" + analysisId + "/dependencies"),
    enabled: !!analysisId && complete,
  });
  const cycles = useQuery({
    queryKey: ["cycles", analysisId],
    queryFn: () => api<Cycle[]>("/analyses/" + analysisId + "/cycles"),
    enabled: !!analysisId && complete,
  });
  const detail = useQuery({
    queryKey: ["file", analysisId, selected],
    queryFn: () =>
      api<SourceFile>(
        "/analyses/" +
          analysisId +
          "/file?path=" +
          encodeURIComponent(selected),
      ),
    enabled: !!selected,
  });
  const impact = useQuery({
    queryKey: ["impact", analysisId, selected],
    queryFn: () =>
      api<Impact>(
        "/analyses/" +
          analysisId +
          "/impact?path=" +
          encodeURIComponent(selected),
      ),
    enabled: complete && !!selected && tab === "Impact Analysis",
  });
  return {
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
  };
}
