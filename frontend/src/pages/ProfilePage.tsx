import { FormEvent, useEffect, useState } from "react";

import { useUpdateProfileMutation } from "../api/auth";
import { getErrorMessage } from "../api/client";
import { useLibraryFacetsQuery } from "../api/library";
import {
  useMyGenrePreferencesQuery,
  useUpdateGenrePreferencesMutation,
} from "../api/recommendations";
import { AiToggle } from "../components/common/AiToggle";
import { Button } from "../components/common/Button";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";

export function ProfilePage() {
  const { user, setUser } = useAuth();
  const { showToast } = useToast();
  const updateProfile = useUpdateProfileMutation();

  const [name, setName] = useState(user?.name ?? "");
  const [bio, setBio] = useState(user?.bio ?? "");
  const [nameError, setNameError] = useState<string | null>(null);

  const facetsQuery = useLibraryFacetsQuery();
  const genrePrefsQuery = useMyGenrePreferencesQuery(Boolean(user));
  const updateGenrePrefs = useUpdateGenrePreferencesMutation();
  const [selectedGenres, setSelectedGenres] = useState<string[]>([]);
  const [customGenre, setCustomGenre] = useState("");

  useEffect(() => {
    if (genrePrefsQuery.data) {
      setSelectedGenres(genrePrefsQuery.data);
    } else if (user?.preferred_genres) {
      setSelectedGenres(user.preferred_genres);
    }
  }, [genrePrefsQuery.data, user?.preferred_genres]);

  const defaultGenres = [
    "Fiction",
    "Fantasy",
    "Sci-Fi",
    "Mystery",
    "Thriller",
    "Romance",
    "Historical",
    "Poetry",
    "Drama",
    "Non-Fiction",
    "Biography",
    "Essay",
    "Horror",
    "Adventure",
    "Philosophy",
  ];
  const availableGenres = Array.from(
    new Set([
      ...defaultGenres,
      ...(facetsQuery.data?.genres ?? []),
      ...selectedGenres,
    ])
  ).sort((a, b) => a.localeCompare(b));

  const toggleGenre = (genre: string) => {
    setSelectedGenres((prev) =>
      prev.some((g) => g.toLowerCase() === genre.toLowerCase())
        ? prev.filter((g) => g.toLowerCase() !== genre.toLowerCase())
        : [...prev, genre]
    );
  };

  const handleAddCustomGenre = () => {
    const trimmed = customGenre.trim();
    if (!trimmed) return;
    if (!selectedGenres.some((g) => g.toLowerCase() === trimmed.toLowerCase())) {
      setSelectedGenres((prev) => [...prev, trimmed]);
    }
    setCustomGenre("");
  };

  const handleSaveGenres = () => {
    updateGenrePrefs.mutate(selectedGenres, {
      onSuccess: (saved) => {
        setSelectedGenres(saved);
        if (user) {
          setUser({ ...user, preferred_genres: saved });
        }
        showToast("Reading genre preferences saved.", "success");
      },
      onError: (err) => {
        showToast(getErrorMessage(err), "error");
      },
    });
  };

  useEffect(() => {
    if (user) {
      setName(user.name);
      setBio(user.bio);
    }
  }, [user]);

  if (!user) {
    return null;
  }

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setNameError("Name cannot be empty.");
      return;
    }
    setNameError(null);

    updateProfile.mutate(
      { name: trimmed, bio: bio.trim(), preferred_genres: selectedGenres },
      {
        onSuccess: (updated) => {
          setUser(updated);
          showToast("Profile and genre preferences updated.", "success");
        },
        onError: (err) => {
          showToast(getErrorMessage(err), "error");
        },
      }
    );
  };

  return (
    <div className="mx-auto max-w-2xl space-y-8 px-4 py-10 sm:px-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-widest text-accent">
          Account
        </p>
        <h1 className="mt-1 font-serif text-3xl font-semibold text-ink">
          Profile & Settings
        </h1>
      </div>

      {/* Profile Form */}
      <section className="rounded-2xl border border-border bg-surface p-6 shadow-sm sm:p-8">
        <h2 className="font-serif text-xl font-semibold text-ink">
          Author Profile
        </h2>
        <p className="mt-1 text-sm text-ink-muted">
          Your name and bio appear alongside your published books.
        </p>

        <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-4">
          <div>
            <label
              htmlFor="profile-email"
              className="block text-sm font-medium text-ink"
            >
              Email
            </label>
            <input
              id="profile-email"
              type="email"
              value={user.email}
              disabled
              className="mt-1 w-full cursor-not-allowed rounded-lg border border-border bg-surface-muted px-3 py-2 text-sm text-ink-muted"
            />
          </div>

          <div>
            <label
              htmlFor="profile-name"
              className="block text-sm font-medium text-ink"
            >
              Name
            </label>
            <input
              id="profile-name"
              type="text"
              maxLength={120}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1 w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-ink"
            />
            {nameError ? (
              <p className="mt-1 text-xs text-danger">{nameError}</p>
            ) : null}
          </div>

          <div>
            <label
              htmlFor="profile-bio"
              className="block text-sm font-medium text-ink"
            >
              Bio
            </label>
            <textarea
              id="profile-bio"
              rows={4}
              maxLength={2000}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Tell readers a bit about yourself..."
              className="mt-1 w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-ink"
            />
          </div>

          <div className="pt-2">
            <Button type="submit" loading={updateProfile.isPending}>
              Save profile
            </Button>
          </div>
        </form>
      </section>

      {/* Preferred Reading Genres */}
      <section className="rounded-2xl border border-border bg-surface p-6 shadow-sm sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="font-serif text-xl font-semibold text-ink">
              Preferred Reading Genres
            </h2>
            <p className="mt-1 text-sm text-ink-muted">
              Select the genres you enjoy so AI book suggestions match your taste.
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            onClick={handleSaveGenres}
            loading={updateGenrePrefs.isPending}
          >
            Save genres
          </Button>
        </div>

        <div className="mt-5 flex flex-wrap gap-2">
          {availableGenres.map((g) => {
            const active = selectedGenres.some(
              (s) => s.toLowerCase() === g.toLowerCase()
            );
            return (
              <button
                key={g}
                type="button"
                onClick={() => toggleGenre(g)}
                aria-pressed={active}
                className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                  active
                    ? "bg-accent text-white shadow-sm"
                    : "border border-border bg-surface-muted text-ink-muted hover:border-accent/60 hover:text-ink"
                }`}
              >
                {active ? `✓ ${g}` : g}
              </button>
            );
          })}
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={customGenre}
            onChange={(e) => setCustomGenre(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                handleAddCustomGenre();
              }
            }}
            placeholder="Add another genre..."
            maxLength={40}
            className="w-52 rounded-lg border border-border bg-bg px-3 py-1.5 text-xs text-ink"
          />
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={handleAddCustomGenre}
          >
            Add genre
          </Button>
        </div>
      </section>

      {/* AI Settings */}
      <section className="rounded-2xl border border-border bg-surface p-6 shadow-sm sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-md">
            <h2 className="font-serif text-xl font-semibold text-ink">
              AI Writing Assistance
            </h2>
            <p className="mt-1 text-sm leading-relaxed text-ink-muted">
              When enabled, you can request grammar fixes, style improvements,
              and automatic cleanup of voice dictation transcripts. AI never
              edits your text automatically—you always choose whether to accept
              or reject suggestions. This setting syncs across sessions.
            </p>
          </div>
          <AiToggle />
        </div>
      </section>
    </div>
  );
}
