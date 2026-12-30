import {
  LayoutDashboard,
  GitBranch,
  FolderCode,
  Network,
  ScanLine,
  Repeat,
  ClipboardList,
  History,
  PanelLeftClose,
  PanelLeftOpen,
  Home,
  Plus,
  UserRound,
  ChevronDown,
  LogOut,
} from "lucide-react";
import { Brand } from "../components/Brand";
import type { Repository, User } from "../types";
const tabs = [
  ["Overview", LayoutDashboard],
  ["Repositories", GitBranch],
  ["Codebase Explorer", FolderCode],
  ["Dependency Graph", Network],
  ["Impact Analysis", ScanLine],
  ["Circular Dependencies", Repeat],
  ["Issues", ClipboardList],
  ["Analysis History", History],
] as const;
export function Sidebar({
  tab,
  collapsed,
  onToggle,
  onNavigate,
  repositories,
  repoId,
  onChooseRepository,
  onHome,
  onAnalyze,
  user,
  onLogout,
}: {
  user?: User;
  onLogout?: () => void;
  tab: string;
  collapsed: boolean;
  onToggle: () => void;
  onNavigate: (name: string) => void;
  repositories: Repository[];
  repoId: string;
  onChooseRepository: (id: string) => void;
  onHome: () => void;
  onAnalyze: () => void;
}) {
  return (
    <aside>
      <div className="sidebar-brand">
        <Brand compact={collapsed} />
        <button
          className="sidebar-toggle"
          aria-label="Toggle sidebar"
          onClick={onToggle}
        >
          {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
        </button>
      </div>
      {!collapsed && (
        <label className="repo-context">
          ACTIVE REPOSITORY
          <select
            aria-label="Workspace repository"
            value={repoId}
            onChange={(e) => onChooseRepository(e.target.value)}
          >
            <option value="">Select repository</option>
            {repositories.map((repo) => (
              <option key={repo._id} value={repo._id}>
                {repo.owner}/{repo.name}
                {repo.demo ? " (Demo)" : ""}
              </option>
            ))}
          </select>
        </label>
      )}
      {!collapsed && <div className="sidebar-label">Workspace</div>}
      <nav>
        {tabs.map(([name, Icon]) => (
          <button
            key={name}
            title={name}
            className={tab === name ? "active" : ""}
            onClick={() => onNavigate(name)}
          >
            <Icon size={17} />
            <span className={collapsed ? "sr-only" : ""}>{name}</span>
          </button>
        ))}
      </nav>
      <div className="sidebar-bottom">
        <button onClick={onAnalyze} title="Connect repository">
          <Plus size={15} />
          <span className={collapsed ? "sr-only" : "sidebar-text"}>
            Connect repository
          </span>
        </button>
        <button onClick={onHome} title="Home">
          <Home size={15} />
          <span className={collapsed ? "sr-only" : "sidebar-text"}>
            Product home
          </span>
        </button>
      </div>
      {user && (
        <details className="account-menu">
          <summary aria-label="Account menu" title={user.name}>
            <UserRound size={17} />
            {!collapsed && (
              <>
                <span className="sidebar-text">{user.name}</span>
                <ChevronDown className="sidebar-text" size={14} />
              </>
            )}
          </summary>
          <div className="account-popover">
            <strong>{user.name}</strong>
            <p>{user.email}</p>
            <button onClick={onLogout}>
              <LogOut size={16} /> Log out
            </button>
          </div>
        </details>
      )}
    </aside>
  );
}
