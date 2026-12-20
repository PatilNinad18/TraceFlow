import {
  ArrowDownRight,
  ArrowRight,
  Boxes,
  CircleDot,
  ClipboardList,
  Code2,
  FolderGit2,
  GitBranch,
  Github,
  Network,
  ScanLine,
  ShieldCheck,
  Workflow,
} from "lucide-react";
import { Brand } from "../components/Brand";

const features = [
  {
    icon: FolderGit2,
    name: "Repository Intelligence",
    description:
      "Connect a repository and turn source files, commits, and analysis snapshots into a searchable engineering workspace.",
  },
  {
    icon: Code2,
    name: "Codebase Explorer",
    description:
      "Navigate source, inspect imports, and follow dependencies without losing context.",
  },
  {
    icon: Network,
    name: "Dependency Graph",
    description:
      "Trace file-level relationships or zoom out to see how folders and modules connect.",
  },
  {
    icon: ScanLine,
    name: "Impact Analysis",
    description:
      "Follow direct and transitive dependents to understand the potential reach of a change.",
  },
  {
    icon: Workflow,
    name: "Circular Dependencies",
    description: "Find closed import paths and inspect the modules involved.",
  },
  {
    icon: ClipboardList,
    name: "Issue Tracking",
    description:
      "Record engineering findings, associate source files, and track resolution.",
  },
];

function ArchitecturePreview() {
  return (
    <div
      className="hero-preview"
      aria-label="Illustrated example of a dependency map"
    >
      <div className="preview-header">
        <span>
          <GitBranch size={14} /> Example architecture
        </span>
        <span className="preview-tag">
          <CircleDot size={12} /> Dependency flow
        </span>
      </div>
      <div className="preview-canvas">
        <svg
          className="preview-edges"
          viewBox="0 0 560 320"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <defs>
            <marker
              id="hero-arrow"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="5"
              markerHeight="5"
              orient="auto-start-reverse"
            >
              <path d="M0 0L10 5L0 10z" fill="#c18b55" />
            </marker>
          </defs>
          <g
            fill="none"
            stroke="#7b5b3e"
            strokeWidth="1.8"
            markerEnd="url(#hero-arrow)"
          >
            <path d="M280 78 C280 111 145 98 145 130" />
            <path d="M280 78 C280 111 415 98 415 130" />
            <path d="M145 181 C145 214 280 205 280 241" />
            <path d="M415 181 C415 214 280 205 280 241" />
          </g>
        </svg>
        <div className="preview-node preview-entry">
          <Code2 size={18} />
          <span>
            <strong>app.ts</strong>
            <small>Entry point</small>
          </span>
          <CircleDot size={12} />
        </div>
        <div className="preview-node preview-left">
          <Boxes size={18} />
          <span>
            <strong>services/</strong>
            <small>Application logic</small>
          </span>
        </div>
        <div className="preview-node preview-right">
          <Network size={18} />
          <span>
            <strong>routes/</strong>
            <small>API boundary</small>
          </span>
        </div>
        <div className="preview-node preview-bottom">
          <FolderGit2 size={18} />
          <span>
            <strong>data/</strong>
            <small>Shared dependency</small>
          </span>
          <span className="preview-indicator" />
        </div>
      </div>
      <div className="preview-footer">
        <span>
          <i /> Module
        </span>
        <span>
          <ArrowRight size={14} /> Imports
        </span>
        <span className="preview-context">Illustrative repository</span>
      </div>
    </div>
  );
}

export function Landing({
  onAnalyze,
  onWorkspace,
}: {
  onAnalyze: () => void;
  onWorkspace: () => void;
}) {
  return (
    <div className="landing">
      <header className="landing-nav">
        <div className="landing-container nav-inner">
          <a href="#home" aria-label="TraceFlow home">
            <Brand />
          </a>
          <nav aria-label="Product navigation">
            <a href="#features">Features</a>
            <a href="#how-it-works">How it works</a>
            <a href="#about">About</a>
          </nav>
          <div className="nav-actions">
            <a
              href="https://github.com/PatilNinad18/TraceFlow"
              className="icon-link"
              aria-label="TraceFlow on GitHub"
              title="GitHub"
              target="_blank"
              rel="noreferrer"
            >
              <Github size={20} />
            </a>
            <button onClick={onWorkspace} className="quiet">
              Access Workspace
            </button>
            <button className="primary" onClick={onAnalyze}>
              Analyze Repository <ArrowRight size={16} />
            </button>
          </div>
        </div>
      </header>
      <main className="landing-container landing-content" id="home">
        <section className="landing-hero">
          <div className="hero-copy">
            <span className="eyebrow">
              <span className="status-dot" /> Code intelligence platform
            </span>
            <h1>
              Understand Your <br className="desktop-break" />
              Codebase.
              <br />
              <span>
                Before It Becomes
                <br className="desktop-break" /> a Problem.
              </span>
            </h1>
            <p>
              TraceFlow analyzes your repositories, maps dependencies, uncovers
              circular relationships, and helps you understand the impact of
              changes across your codebase.
            </p>
            <div className="hero-actions">
              <button className="primary hero-button" onClick={onAnalyze}>
                Analyze Repository <ArrowRight size={19} />
              </button>
              <a href="#features" className="secondary-button">
                Explore Features <ArrowDownRight size={17} />
              </a>
            </div>
            <div className="hero-note">
              <ShieldCheck size={16} /> Static source analysis <span>·</span>{" "}
              GitHub and ZIP repositories
            </div>
          </div>
          <ArchitecturePreview />
        </section>
        <section className="landing-section" id="features">
          <div className="section-intro">
            <div>
              <span className="eyebrow">Capabilities</span>
              <h2>See the structure behind the source.</h2>
            </div>
            <p>
              From a single import to the architecture of an entire repository,
              follow the relationships that shape your code.
            </p>
          </div>
          <div className="feature-grid">
            {features.map(({ icon: Icon, name, description }, i) => (
              <article className={`feature-tile feature-${i}`} key={name}>
                <span className="feature-icon">
                  <Icon size={24} strokeWidth={1.7} />
                </span>
                <div>
                  <h3>{name}</h3>
                  <p>{description}</p>
                </div>
                {i === 0 || i === 2 ? (
                  <div className="feature-detail" aria-hidden="true">
                    {i === 0 ? (
                      <>
                        <GitBranch size={20} />
                        <span>
                          Repository
                          <br />
                          <strong>main</strong>
                        </span>
                        <span className="feature-link" />
                        <Code2 size={22} />
                      </>
                    ) : (
                      <>
                        <span className="mini-module">src/</span>
                        <span className="feature-link" />
                        <span className="mini-module">lib/</span>
                      </>
                    )}
                  </div>
                ) : null}
              </article>
            ))}
          </div>
        </section>
        <section className="landing-section workflow-section" id="how-it-works">
          <div className="section-intro">
            <div>
              <span className="eyebrow">How it works</span>
              <h2>From repository to understanding.</h2>
            </div>
          </div>
          <div className="workflow-steps">
            {[
              [
                "01",
                "Connect repository",
                "Connect a public GitHub repository or upload a supported ZIP archive.",
              ],
              [
                "02",
                "Analyze codebase",
                "TraceFlow scans source files, extracts imports and builds dependency relationships.",
              ],
              [
                "03",
                "Explore insights",
                "Inspect architecture, impact, circular relationships and your engineering issues.",
              ],
            ].map(([step, title, description]) => (
              <article key={step}>
                <span className="step-number">{step}</span>
                <h3>{title}</h3>
                <p>{description}</p>
              </article>
            ))}
          </div>
        </section>
        <section id="about" className="landing-final">
          <div>
            <span className="eyebrow">Built for developers</span>
            <h2>
              Your Codebase Has a Story.
              <br />
              <span>Understand Every Connection.</span>
            </h2>
            <p>
              Start analyzing your repository and uncover the relationships
              hidden inside your code.
            </p>
          </div>
          <button className="primary hero-button" onClick={onAnalyze}>
            Analyze Repository <ArrowRight size={19} />
          </button>
        </section>
      </main>
      <footer className="landing-footer">
        <div className="landing-container footer-inner">
          <Brand />
          <div>
            <a href="#features">Features</a>
            <a href="#how-it-works">How it works</a>
            <a
              href="https://github.com/PatilNinad18/TraceFlow#readme"
              target="_blank"
              rel="noreferrer"
            >
              Documentation
            </a>
            <a
              href="https://github.com/PatilNinad18/TraceFlow"
              target="_blank"
              rel="noreferrer"
            >
              GitHub <Github size={14} />
            </a>
          </div>
          <small>© {new Date().getFullYear()} TraceFlow</small>
        </div>
      </footer>
    </div>
  );
}
