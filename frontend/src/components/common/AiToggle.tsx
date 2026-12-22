import { useToggleAiMutation } from "../../api/auth";
import { getErrorMessage } from "../../api/client";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";

export interface AiToggleProps {
  compact?: boolean;
}

export function AiToggle({ compact = false }: AiToggleProps) {
  const { user, aiEnabled, setUser } = useAuth();
  const { showToast } = useToast();
  const toggleMutation = useToggleAiMutation();

  if (!user) {
    return null;
  }

  const handleToggle = () => {
    const previousUser = user;
    const nextValue = !aiEnabled;

    // Optimistic update
    setUser({ ...user, ai_enabled: nextValue });

    toggleMutation.mutate(
      { ai_enabled: nextValue },
      {
        onSuccess: (updated) => {
          setUser(updated);
          showToast(
            updated.ai_enabled
              ? "AI assistance enabled."
              : "AI assistance turned off.",
            "info"
          );
        },
        onError: (err) => {
          setUser(previousUser);
          showToast(getErrorMessage(err), "error");
        },
      }
    );
  };

  return (
    <div className="inline-flex items-center gap-2.5">
      <button
        type="button"
        role="switch"
        aria-checked={aiEnabled}
        aria-label="Toggle AI writing assistance"
        disabled={toggleMutation.isPending}
        onClick={handleToggle}
        className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border border-transparent transition-colors disabled:opacity-60 ${
          aiEnabled ? "bg-accent" : "bg-border"
        }`}
      >
        <span
          aria-hidden="true"
          className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
            aiEnabled ? "translate-x-6" : "translate-x-1"
          }`}
        />
      </button>
      <span className="text-xs font-medium text-ink">
        {compact
          ? `AI ${aiEnabled ? "On" : "Off"}`
          : `AI Assistance: ${aiEnabled ? "Enabled" : "Disabled"}`}
      </span>
    </div>
  );
}
