import { GitFork } from "lucide-react";

export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <span className="brand-mark">
      <span className="brand-symbol">
        <GitFork size={22} strokeWidth={2.2} />
      </span>
      {!compact && (
        <span className="brand-name">
          TraceFlow<small>CODE INTELLIGENCE</small>
        </span>
      )}
    </span>
  );
}
