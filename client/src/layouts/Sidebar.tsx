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
  GitFork,
} from "lucide-react";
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
}: {
  tab: string;
  collapsed: boolean;
  onToggle: () => void;
  onNavigate: (name: string) => void;
}) {
  return (
    <aside>
      <div className="brand">
        <GitFork size={25} />
        {!collapsed && (
          <span>
            TraceFlow<small>CODE INTELLIGENCE</small>
          </span>
        )}
      </div>
      <button
        className="sidebar-toggle"
        aria-label="Toggle sidebar"
        onClick={onToggle}
      >
        {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
      </button>
      <nav>
        {tabs.map(([name, Icon]) => (
          <button
            key={name}
            title={name}
            className={tab === name ? "active" : ""}
            onClick={() => onNavigate(name)}
          >
            <Icon size={18} />
            {!collapsed && name}
          </button>
        ))}
      </nav>
      <div className="sidebar-bottom">{!collapsed && "LOCAL WORKSPACE"}</div>
    </aside>
  );
}
