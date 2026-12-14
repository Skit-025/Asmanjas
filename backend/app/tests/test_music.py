import io
import wave
from pathlib import Path

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.security import create_access_token, hash_password
from app.core.music_storage import music_storage
from app.models.user import User


def _make_wav_bytes(duration_sec: float = 1.0, sample_rate: int = 8000) -> bytes:
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        wf.writeframes(b"\x00\x00" * int(duration_sec * sample_rate))
    return buf.getvalue()


def _register_and_headers(client: TestClient, name: str, email: str) -> dict[str, str]:
    resp = client.post(
        "/api/v1/auth/register",
        json={"name": name, "email": email, "password": "Password123!"},
    )
    assert resp.status_code == 201
    token = resp.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def _create_admin_headers(db: Session, email: str = "music_admin@example.com") -> dict[str, str]:
    admin = User(
        name="Music Admin",
        email=email,
        password_hash=hash_password("AdminPass123"),
        role="admin",
    )
    db.add(admin)
    db.flush()
    return {"Authorization": f"Bearer {create_access_token(str(admin.id), 'admin')}"}


def test_admin_choice_and_personal_library_end_to_end(
    client: TestClient, db: Session, tmp_path: Path, monkeypatch
) -> None:
    from app.core import music_storage as ms_mod
    from app.core.config import settings
    from app.core.music_storage import LocalObjectStorageBackend

    isolated_storage = LocalObjectStorageBackend(tmp_path / "music")
    monkeypatch.setattr(settings, "music_storage_dir", str(tmp_path / "music"))
    monkeypatch.setattr(ms_mod, "music_storage", isolated_storage)
    from app.services import music_service as m_svc

    monkeypatch.setattr(m_svc, "music_storage", isolated_storage)

    admin_h = _create_admin_headers(db)
    user_a = _register_and_headers(client, "Author A", "author_a@example.com")
    user_b = _register_and_headers(client, "Author B", "author_b@example.com")

    wav_data = _make_wav_bytes(1.5)

    # 1. Admin uploads a published track and an unpublished track
    pub_res = client.post(
        "/api/v1/admin/music",
        data={
            "title": "Monsoon Rain",
            "artist": "Asmanjas Studio",
            "collection": "Devanshu's Choices",
            "genre": "Romantic",
            "license_info": "CC0",
            "allow_library_add": "true",
            "publication_status": "published",
        },
        files={"file": ("monsoon.wav", wav_data, "audio/wav")},
        headers=admin_h,
    )
    assert pub_res.status_code == 201
    assert pub_res.json()["collection"] == "Devanshu's Choices"
    assert pub_res.json()["genre"] == "Romantic"
    admin_track_id = pub_res.json()["id"]

    unpub_res = client.post(
        "/api/v1/admin/music",
        data={
            "title": "Hidden Draft Track",
            "artist": "Asmanjas Studio",
            "genre": "Ambient",
            "publication_status": "unpublished",
        },
        files={"file": ("hidden.wav", wav_data, "audio/wav")},
        headers=admin_h,
    )
    assert unpub_res.status_code == 201

    # Admin can access Admin's Choice without passphrase
    admin_cat = client.get("/api/v1/music/admin-choice", headers=admin_h)
    assert admin_cat.status_code == 200
    assert admin_cat.json()["total"] == 1

    # Ordinary users must unlock Admin's Choice with the passphrase
    locked_cat = client.get("/api/v1/music/admin-choice", headers=user_a)
    assert locked_cat.status_code == 403

    bad_unlock = client.post(
        "/api/v1/music/admin-choice/unlock",
        json={"password": "wrong password"},
        headers=user_a,
    )
    assert bad_unlock.status_code == 403

    good_unlock = client.post(
        "/api/v1/music/admin-choice/unlock",
        json={"password": "ASMANJAS OPEN THE REALMS OF MUSIC 025"},
        headers=user_a,
    )
    assert good_unlock.status_code == 200
    unlock_token = good_unlock.json()["unlock_token"]
    user_a_unlocked = {**user_a, "X-Curated-Unlock-Token": unlock_token}

    # Ordinary users see only published tracks in Admin's Choice once unlocked
    catalog = client.get("/api/v1/music/admin-choice", headers=user_a_unlocked)
    assert catalog.status_code == 200
    assert catalog.json()["total"] == 1
    assert catalog.json()["items"][0]["id"] == admin_track_id

    # 2. Invalid upload (bad magic bytes / missing rights) rejected
    bad_rights = client.post(
        "/api/v1/music/library/upload",
        data={"title": "No Rights", "rights_confirmed": "false"},
        files={"file": ("song.wav", wav_data, "audio/wav")},
        headers=user_a,
    )
    assert bad_rights.status_code == 400

    bad_magic = client.post(
        "/api/v1/music/library/upload",
        data={"title": "Fake MP3", "rights_confirmed": "true"},
        files={"file": ("fake.mp3", b"NOT_AN_AUDIO_FILE_CONTENT", "audio/mpeg")},
        headers=user_a,
    )
    assert bad_magic.status_code == 400

    # 3. Valid user upload persisted in storage & DB
    up_res = client.post(
        "/api/v1/music/library/upload",
        data={
            "title": "My Focus Theme",
            "artist": "Author A",
            "album": "Drafts",
            "rights_confirmed": "true",
        },
        files={"file": ("focus.wav", wav_data, "audio/wav")},
        headers=user_a,
    )
    assert up_res.status_code == 201
    user_track = up_res.json()
    user_track_id = user_track["id"]
    assert user_track["file_format"] == "wav"
    assert user_track["duration_seconds"] >= 1

    # User A can stream their own private track via signed URL
    stream_path = user_track["stream_url"].replace("http://testserver", "")
    stream_resp = client.get(stream_path)
    assert stream_resp.status_code == 200

    # User B cannot access User A's private track
    assert (
        client.get(f"/api/v1/music/library/{user_track_id}", headers=user_b).status_code
        == 404
    )
    assert client.get("/api/v1/music/library", headers=user_b).json()["total"] == 0

    # 4. User A adds Admin's Choice track to personal library & creates/manages playlist
    add_admin = client.post(
        f"/api/v1/music/library/add-admin/{admin_track_id}", headers=user_a
    )
    assert add_admin.status_code == 201
    assert client.get("/api/v1/music/library", headers=user_a).json()["total"] == 2

    pl_res = client.post(
        "/api/v1/music/playlists",
        json={"name": "Writing Flow", "description": "Late night focus"},
        headers=user_a,
    )
    assert pl_res.status_code == 201
    pl_id = pl_res.json()["id"]

    add_pl = client.post(
        f"/api/v1/music/playlists/{pl_id}/tracks",
        json={"track_id": user_track_id, "source_type": "user"},
        headers=user_a,
    )
    assert add_pl.status_code == 200
    assert len(add_pl.json()["tracks"]) == 1

    ren_pl = client.patch(
        f"/api/v1/music/playlists/{pl_id}",
        json={"name": "Deep Flow"},
        headers=user_a,
    )
    assert ren_pl.status_code == 200
    assert ren_pl.json()["name"] == "Deep Flow"

    # 5. Playback history saved & restored
    hist_put = client.put(
        f"/api/v1/music/history/{user_track_id}",
        json={"track_source": "user", "last_position_seconds": 1.2},
        headers=user_a,
    )
    assert hist_put.status_code == 200
    hist_get = client.get("/api/v1/music/history", headers=user_a)
    assert hist_get.status_code == 200
    assert hist_get.json()[0]["track_id"] == user_track_id
    assert hist_get.json()[0]["last_position_seconds"] == 1.2

    # 6. Deleting user track removes DB record AND storage file
    from app.models.music import UserMusicTrack

    db_track = db.get(UserMusicTrack, user_track_id)
    assert db_track is not None
    storage_key = db_track.storage_key
    assert isolated_storage.resolve_path(storage_key) is not None

    del_res = client.delete(f"/api/v1/music/library/{user_track_id}", headers=user_a)
    assert del_res.status_code == 204
    assert isolated_storage.resolve_path(storage_key) is None

    # Clean up admin tracks storage too
    assert (
        client.delete(f"/api/v1/admin/music/{admin_track_id}", headers=admin_h).status_code
        == 204
    )
    assert (
        client.delete(
            f"/api/v1/admin/music/{unpub_res.json()['id']}", headers=admin_h
        ).status_code
        == 204
    )


def test_external_providers_honest_status(client: TestClient, monkeypatch) -> None:
    from app.core.config import settings

    user_h = _register_and_headers(client, "Provider User", "prov@example.com")
    prov = client.get("/api/v1/music/providers", headers=user_h)
    assert prov.status_code == 200
    items = {p["provider"]: p for p in prov.json()}
    assert "youtube_music" not in items
    assert "spotify" in items
    assert (
        client.get("/api/v1/music/connect/youtube_music", headers=user_h).status_code
        == 400
    )

    monkeypatch.setattr(settings, "spotify_client_id", "test-spotify-id")
    monkeypatch.setattr(settings, "spotify_client_secret", "test-spotify-secret")
    prov_cfg = client.get("/api/v1/music/providers", headers=user_h)
    assert prov_cfg.status_code == 200
    spotify_item = prov_cfg.json()[0]
    assert spotify_item["provider"] == "spotify"
    assert spotify_item["configured"] is True
    assert spotify_item["supported"] is True

    connect_res = client.get("/api/v1/music/connect/spotify", headers=user_h)
    assert connect_res.status_code == 200
    assert connect_res.json()["authorize_url"].startswith(
        "https://accounts.spotify.com/authorize?"
    )


def test_only_existing_folder_files_playable(
    client: TestClient, db: Session, tmp_path: Path, monkeypatch
) -> None:
    from app.core import music_storage as ms_mod
    from app.core.config import settings
    from app.core.music_storage import LocalObjectStorageBackend
    from app.models.music import MusicTrack
    from app.services import music_service as m_svc

    isolated_storage = LocalObjectStorageBackend(tmp_path / "music")
    monkeypatch.setattr(settings, "music_storage_dir", str(tmp_path / "music"))
    monkeypatch.setattr(ms_mod, "music_storage", isolated_storage)
    monkeypatch.setattr(m_svc, "music_storage", isolated_storage)

    user_h = _register_and_headers(client, "Folder User", "folderuser@example.com")

    # 1. Place a real wav file inside curated/Admin's Choice/Romantic
    target_dir = isolated_storage.root_dir / "curated" / "Admin's Choice" / "Romantic"
    target_dir.mkdir(parents=True, exist_ok=True)
    song_path = target_dir / "folder_song.wav"
    song_path.write_bytes(_make_wav_bytes(1.0))

    # 2. Also insert a stale DB track with no backing file on disk
    ghost_track = MusicTrack(
        title="Ghost Song",
        artist="Nobody",
        genre="Romantic",
        collection="Admin's Choice",
        category="romantic",
        license_info="Test",
        allow_library_add=True,
        audio_url="https://example.com/ghost.mp3",
        storage_key="",
        file_format="mp3",
        duration_seconds=10,
        publication_status="published",
        is_active=True,
    )
    db.add(ghost_track)
    db.commit()
    db.refresh(ghost_track)

    unlock_res = client.post(
        "/api/v1/music/admin-choice/unlock",
        json={"password": "ASMANJAS OPEN THE REALMS OF MUSIC 025"},
        headers=user_h,
    )
    assert unlock_res.status_code == 200
    user_unlocked = {
        **user_h,
        "X-Curated-Unlock-Token": unlock_res.json()["unlock_token"],
    }

    # Listing curated tracks syncs folders, prunes ghost_track, and returns folder_song
    res = client.get("/api/v1/music/admin-choice", headers=user_unlocked)
    assert res.status_code == 200
    items = res.json()["items"]
    titles = [it["title"] for it in items]
    assert "folder song" in titles
    assert "Ghost Song" not in titles

    real_item = next(it for it in items if it["title"] == "folder song")
    stream_path = real_item["stream_url"].replace("http://testserver", "")
    assert client.get(stream_path).status_code == 200

    # Ghost track cannot be added to library
    add_ghost = client.post(
        f"/api/v1/music/library/add-admin/{ghost_track.id}", headers=user_h
    )
    assert add_ghost.status_code == 404

    # 3. Delete the backing file from the folder -> no longer listed or streamable
    song_path.unlink()
    res_after = client.get("/api/v1/music/admin-choice", headers=user_unlocked)
    assert res_after.status_code == 200
    assert "folder song" not in [it["title"] for it in res_after.json()["items"]]
    assert client.get(stream_path).status_code == 404
