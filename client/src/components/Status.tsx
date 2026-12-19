import type { ReactNode } from "react";
export function Status({
  loading,
  error,
  children,
}: {
  loading: boolean;
  error: Error | null;
  children: ReactNode;
}) {
  if (loading) return <div className="skeleton" aria-label="Loading" />;
  if (error)
    return (
      <div role="alert" className="notice error">
        {error.message}
      </div>
    );
  return <>{children}</>;
}
