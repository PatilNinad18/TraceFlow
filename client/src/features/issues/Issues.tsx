import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../api/http";
import type { Issue, SourceFile } from "../../types";
import { Status } from "../../components/Status";
const blank = {
  title: "",
  description: "",
  priority: "Medium",
  status: "Open",
  files: [] as string[],
};
export function Issues({
  repo,
  files,
  notify,
}: {
  repo: string;
  files: SourceFile[];
  notify: (message: string) => void;
}) {
  const [search, setSearch] = useState(""),
    [filter, setFilter] = useState(""),
    [priority, setPriority] = useState(""),
    [editing, setEditing] = useState<string | null>(null),
    [form, setForm] = useState(blank),
    [show, setShow] = useState(false);
  const query = useQuery({
    queryKey: ["issues", repo, search, filter, priority],
    queryFn: () =>
      api<Issue[]>(
        "/issues?repositoryId=" +
          repo +
          "&search=" +
          encodeURIComponent(search) +
          (filter ? "&status=" + encodeURIComponent(filter) : "") +
          (priority ? "&priority=" + priority : ""),
      ),
    enabled: !!repo,
  });
  async function save() {
    try {
      await api(
        editing ? "/issues/" + editing : "/issues",
        editing ? "PATCH" : "POST",
        editing ? form : { ...form, repositoryId: repo },
      );
      setShow(false);
      setEditing(null);
      setForm(blank);
      await query.refetch();
      notify("Issue saved");
    } catch (e) {
      notify(String(e));
    }
  }
  return (
    <>
      <div className="toolbar">
        <input
          aria-label="Search issues"
          placeholder="Search issues"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          aria-label="Filter status"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        >
          <option value="">All statuses</option>
          {["Open", "In Progress", "Resolved"].map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <select
          aria-label="Filter priority"
          value={priority}
          onChange={(e) => setPriority(e.target.value)}
        >
          <option value="">All priorities</option>
          {["Low", "Medium", "High", "Critical"].map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <button
          className="primary"
          onClick={() => {
            setForm(blank);
            setEditing(null);
            setShow(true);
          }}
        >
          + New issue
        </button>
      </div>
      {show && (
        <form
          className="panel form"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <label>
            Title
            <input
              required
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
            />
          </label>
          <label>
            Description
            <textarea
              value={form.description}
              onChange={(e) =>
                setForm({ ...form, description: e.target.value })
              }
            />
          </label>
          <label>
            Priority
            <select
              value={form.priority}
              onChange={(e) => setForm({ ...form, priority: e.target.value })}
            >
              {["Low", "Medium", "High", "Critical"].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          <label>
            Status
            <select
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value })}
            >
              {["Open", "In Progress", "Resolved"].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          <label>
            Associated source files
            <select
              multiple
              value={form.files}
              onChange={(e) =>
                setForm({
                  ...form,
                  files: Array.from(e.target.selectedOptions, (o) => o.value),
                })
              }
            >
              {files.map((f) => (
                <option key={f.path}>{f.path}</option>
              ))}
            </select>
          </label>
          <div className="toolbar">
            <button className="primary">Save issue</button>
            <button type="button" onClick={() => setShow(false)}>
              Cancel
            </button>
          </div>
        </form>
      )}
      <Status loading={query.isLoading} error={query.error}>
        {query.data?.length ? (
          query.data.map((i) => (
            <article className="panel issue" key={i._id}>
              <div>
                <strong>{i.title}</strong>
                <p>{i.description}</p>
                <small>
                  {i.files.join(" · ")} · {i.status} · {i.priority}
                </small>
              </div>
              <button
                onClick={() => {
                  setEditing(i._id);
                  setForm({
                    title: i.title,
                    description: i.description,
                    priority: i.priority,
                    status: i.status,
                    files: i.files,
                  });
                  setShow(true);
                }}
              >
                Edit
              </button>
              <button
                onClick={async () => {
                  if (confirm("Delete this issue?")) {
                    try {
                      await api("/issues/" + i._id, "DELETE");
                      await query.refetch();
                      notify("Issue deleted");
                    } catch (e) {
                      notify(String(e));
                    }
                  }
                }}
              >
                Delete
              </button>
            </article>
          ))
        ) : (
          <div className="empty">No issues found.</div>
        )}
      </Status>
    </>
  );
}
