export interface SpinnerProps {
  size?: "sm" | "md" | "lg";
  label?: string;
}

const SIZE_MAP = {
  sm: "h-4 w-4 border-2",
  md: "h-6 w-6 border-2",
  lg: "h-9 w-9 border-[3px]",
};

export function Spinner({ size = "md", label = "Loading..." }: SpinnerProps) {
  return (
    <div
      role="status"
      aria-label={label}
      className="inline-flex items-center gap-2 text-ink-muted"
    >
      <span
        aria-hidden="true"
        className={`animate-spin rounded-full border-accent border-t-transparent ${SIZE_MAP[size]}`}
      />
      <span className="sr-only">{label}</span>
    </div>
  );
}
