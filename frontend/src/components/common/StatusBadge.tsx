const STATUS_STYLES: Record<string, { label: string; classes: string }> = {
  draft: {
    label: "Draft",
    classes: "bg-surface-muted text-ink-muted border-border",
  },
  pending_review: {
    label: "Pending review",
    classes: "bg-warning/15 text-warning border-warning/30",
  },
  published: {
    label: "Published",
    classes: "bg-success/15 text-success border-success/30",
  },
  rejected: {
    label: "Needs revision",
    classes: "bg-danger/15 text-danger border-danger/30",
  },
};

export function StatusBadge({ status }: { status: string }) {
  const cfg = STATUS_STYLES[status] ?? {
    label: status,
    classes: "bg-surface-muted text-ink-muted border-border",
  };
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${cfg.classes}`}
    >
      {cfg.label}
    </span>
  );
}
