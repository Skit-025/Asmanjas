import { useState } from "react";

import { getErrorMessage } from "../../api/client";
import {
  getProviderConnectUrlApi,
  useDisconnectProviderMutation,
  useExternalMusicProvidersQuery,
  useSpotifyPlaylistsQuery,
} from "../../api/music";
import { useToast } from "../../context/ToastContext";
import { Button } from "../common/Button";
import { Modal } from "../common/Modal";
import { Spinner } from "../common/Spinner";

export interface ExternalMusicConnectionsProps {
  open: boolean;
  onClose: () => void;
}

export function ExternalMusicConnections({
  open,
  onClose,
}: ExternalMusicConnectionsProps) {
  const { showToast } = useToast();
  const providersQuery = useExternalMusicProvidersQuery(open);
  const disconnectMutation = useDisconnectProviderMutation();
  const [connecting, setConnecting] = useState(false);

  const spotifyProvider = providersQuery.data?.find(
    (p) => p.provider === "spotify"
  );
  const spotifyConnected = spotifyProvider?.connection_status === "connected";
  const spotifyPlaylistsQuery = useSpotifyPlaylistsQuery(
    open && Boolean(spotifyConnected)
  );

  const handleConnectSpotify = async () => {
    setConnecting(true);
    try {
      const url = await getProviderConnectUrlApi("spotify");
      window.location.assign(url);
    } catch (err) {
      showToast(getErrorMessage(err), "error");
      setConnecting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Connect Spotify"
      description="Manage your official Spotify OAuth connection. Asmanjas never asks for your Spotify password and respects platform playback terms."
    >
      {providersQuery.isLoading ? (
        <div className="flex justify-center py-8">
          <Spinner label="Checking Spotify connection..." />
        </div>
      ) : providersQuery.isError ? (
        <p className="text-xs text-danger">
          {getErrorMessage(providersQuery.error)}
        </p>
      ) : (
        <div className="space-y-4">
          {providersQuery.data?.map((prov) => {
            const isConnected = prov.connection_status === "connected";
            return (
              <div
                key={prov.provider}
                className="rounded-xl border border-border bg-bg p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-semibold text-ink">
                        {prov.display_name}
                      </h3>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                          isConnected
                            ? "bg-success/15 text-success"
                            : prov.supported
                            ? "bg-surface-muted text-ink-muted"
                            : "bg-warning/15 text-warning"
                        }`}
                      >
                        {prov.connection_status}
                      </span>
                    </div>
                    {isConnected && prov.account_display_name ? (
                      <p className="mt-1 text-xs text-ink">
                        Signed in as{" "}
                        <strong>{prov.account_display_name}</strong>
                      </p>
                    ) : null}
                    <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
                      {prov.limitation_notice}
                    </p>
                  </div>

                  {prov.provider === "spotify" ? (
                    isConnected ? (
                      <Button
                        size="sm"
                        variant="secondary"
                        loading={disconnectMutation.isPending}
                        onClick={() =>
                          disconnectMutation.mutate("spotify", {
                            onSuccess: () =>
                              showToast("Spotify disconnected.", "info"),
                            onError: (err) =>
                              showToast(getErrorMessage(err), "error"),
                          })
                        }
                      >
                        Disconnect
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        disabled={!prov.configured}
                        loading={connecting}
                        onClick={() => void handleConnectSpotify()}
                      >
                        {prov.configured ? "Connect Spotify" : "Not Configured"}
                      </Button>
                    )
                  ) : null}
                </div>

                {prov.provider === "spotify" && isConnected ? (
                  <div className="mt-4 border-t border-border pt-3">
                    <p className="text-xs font-semibold text-ink">
                      Your Spotify Playlists
                    </p>
                    {spotifyPlaylistsQuery.isLoading ? (
                      <p className="mt-2 text-xs text-ink-muted">
                        Loading playlists...
                      </p>
                    ) : spotifyPlaylistsQuery.data &&
                      spotifyPlaylistsQuery.data.length > 0 ? (
                      <ul className="mt-2 max-h-48 space-y-2 overflow-y-auto">
                        {spotifyPlaylistsQuery.data.map((pl) => (
                          <li
                            key={pl.id}
                            className="flex items-center justify-between gap-3 rounded-lg border border-border bg-surface px-3 py-2 text-xs"
                          >
                            <div className="flex min-w-0 items-center gap-2.5">
                              {pl.image_url ? (
                                <img
                                  src={pl.image_url}
                                  alt={pl.name}
                                  className="h-8 w-8 rounded object-cover"
                                />
                              ) : null}
                              <div className="min-w-0">
                                <p className="truncate font-medium text-ink">
                                  {pl.name}
                                </p>
                                <p className="text-[11px] text-ink-muted">
                                  {pl.track_count} tracks
                                </p>
                              </div>
                            </div>
                            {pl.external_url ? (
                              <a
                                href={pl.external_url}
                                target="_blank"
                                rel="noreferrer"
                                className="shrink-0 font-medium text-accent hover:underline"
                              >
                                Open in Spotify →
                              </a>
                            ) : null}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="mt-2 text-xs text-ink-muted">
                        No playlists found in your Spotify account.
                      </p>
                    )}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
    </Modal>
  );
}
