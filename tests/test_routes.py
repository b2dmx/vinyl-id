"""The page's web API and the record stream, end to end over HTTP."""

import asyncio
import base64
import sys

from aiohttp.test_utils import TestClient, TestServer

import vinyl_id.__main__ as main_mod
from vinyl_id import stream, web
from vinyl_id.config import Settings
from test_spin import Pub, tracks

JPEG = b"\xff\xd8\xffcover"
PIC = {"data": base64.b64encode(JPEG).decode()}


def serve(tmp_path, monkeypatch, check, **settings):
    monkeypatch.setattr(main_mod, "Publisher", Pub)

    async def go():
        app = main_mod.App(Settings(data_dir=str(tmp_path), audio_input="x", **settings))
        try:
            async with TestClient(TestServer(web.build(app))) as client:
                await check(app, client)
        finally:
            await app.close()

    asyncio.run(go())


async def new_album(c, artist="Band", album="LP", song="Song") -> tuple[int, int]:
    album_id = (await (await c.post("/api/albums", json={"artist": artist, "album": album})).json())["id"]
    song_id = (await (await c.post(f"/api/albums/{album_id}/songs", json={"title": song})).json())["id"]
    return album_id, song_id


def test_status_and_page(tmp_path, monkeypatch):
    async def check(app, c):
        st = await (await c.get("/api/status")).json()
        assert st["playing"] is False and st["now"] is None and st["listener"] == "Vinyl ID Listener"
        assert st["signature"].startswith("Vinyl ID v") and {"level", "start_level", "library_mb"} <= set(st)
        album = app.lib.add_album_from_release("The Band", "Test LP", "mb-1", tracks())
        assert (await c.post("/api/spin", json={"album_id": album})).status == 200
        assert len((await (await c.get("/api/status")).json())["spin"]["tracks"]) == 3
        assert "tracks" not in (await (await c.get("/api/status?tracks=0")).json())["spin"]
        assert (await c.post("/api/spin/same")).status == 409             # nothing to match
        app.spin.mismatch = {"id": None, "key": "x9", "shazam_id": "x9", "title": "Other Name", "artist": "B", "album": ""}
        assert (await c.post("/api/spin/same")).status == 200
        assert app.lib.shazam_song("x9") == app.lib.album_tracks(album)[0]["song_id"] and app.spin.mismatch is None
        assert (await c.delete("/api/spin")).status == 200
        assert (await (await c.get("/api/status")).json())["spin"] is None
        page = await c.get("/")
        assert page.status == 200 and page.headers["Cache-Control"] == "no-cache"
        assert (await c.get("/ui/app.js")).headers["Cache-Control"] == "no-cache"

    serve(tmp_path, monkeypatch, check)


def test_albums_songs_and_covers(tmp_path, monkeypatch):
    async def check(app, c):
        album, song = await new_album(c)
        assert [(a["album"], a["songs"], a["has_art"]) for a in await (await c.get("/api/albums")).json()] == [("LP", 1, 0)]
        assert (await c.get(f"/api/albums/{album}/art")).status == 404
        assert (await c.post(f"/api/albums/{album}/art", json={"data": "bm90IGFuIGltYWdl"})).status == 400
        assert (await c.post(f"/api/albums/{album}/art", json={"url": "file:///etc/passwd"})).status == 400
        assert (await c.post(f"/api/albums/{album}/art", json=PIC)).status == 200
        art = await c.get(f"/api/albums/{album}/art?v=1")
        assert await art.read() == JPEG and "immutable" in art.headers["Cache-Control"]
        assert (await c.get(f"/api/albums/{album}/art")).headers["Cache-Control"] == "no-cache"

        assert (await c.patch(f"/api/songs/{song}", json={"title": "New", "artist": "Band"})).status == 200
        assert (await (await c.get(f"/api/albums/{album}/songs")).json())[0]["title"] == "New"
        assert (await c.patch(f"/api/songs/{song}", json={"title": "New"})).status == 400      # a field is missing

        other, _ = await new_album(c, album="Second LP")
        assert (await c.patch(f"/api/albums/{other}", json={"artist": "Band", "album": "lp"})).status == 409
        assert (await c.patch(f"/api/albums/{other}", json={"artist": "Band", "album": "Third LP"})).status == 200
        assert (await c.patch(f"/api/albums/{other}", json={"artist": " ", "album": "Third LP"})).status == 400
        assert (await c.post("/api/albums", json={"artist": "Band", "album": ""})).status == 400

        assert (await c.post(f"/api/albums/{album}/discs/2/art", json=PIC)).status == 404      # no such LP
        assert (await c.post("/api/albums/999/art", json=PIC)).status == 404                   # no such album
        assert (await c.post("/api/albums/999/songs", json={"title": "T"})).status == 404
        assert (await c.get("/api/albums/99999999999999999999999/art")).status == 400          # not a 500
        assert (await c.post("/api/spin", json={"album_id": album})).status == 404             # no track list
        assert (await c.post("/api/now/label", json={"title": "T", "artist": "A"})).status == 409   # nothing plays

    serve(tmp_path, monkeypatch, check)


def test_track_lengths_and_lp_covers(tmp_path, monkeypatch):
    async def check(app, c):
        album = app.lib.add_album_from_release("The Band", "Test LP", "mb-1", tracks())
        r = await c.patch(f"/api/albums/{album}/tracks", json={"lengths": {"A1": "1:30", "b1": 45, "Z9": 10}})
        assert await r.json() == {"set": 2, "not_on_album": ["Z9"]}
        assert [t["length"] for t in await (await c.get(f"/api/albums/{album}/tracks")).json()] == [90, 90, 45]
        assert (await c.patch(f"/api/albums/{album}/tracks", json={"lengths": {"A1": "soon"}})).status == 400
        r = await c.patch(f"/api/albums/{album}/tracks", json={"lengths": {"A1": "2:00"}, "placeholder": True})
        assert (await r.json())["set"] == 1
        one = (await (await c.get(f"/api/albums/{album}/tracks")).json())[0]
        assert (one["length"], one["listed"], one["source"]) == (90, 120, "typed")      # yours still counts
        await c.patch(f"/api/albums/{album}/tracks", json={"lengths": {"A1": None}})
        one = (await (await c.get(f"/api/albums/{album}/tracks")).json())[0]
        assert (one["length"], one["source"]) == (120, "listed")
        await c.patch(f"/api/albums/{album}/tracks", json={"lengths": {"A1": "1:30"}})
        assert (await c.patch(f"/api/albums/{album}/tracks", json=["A1"])).status == 400

        assert (await c.post(f"/api/albums/{album}/discs/1/art", json=PIC)).status == 200
        assert await (await c.get(f"/api/albums/{album}/discs")).json() == [1]
        assert await (await c.get(f"/api/albums/{album}/discs/1/art")).read() == JPEG
        assert (await c.put(f"/api/albums/{album}/lp-covers", json={"on": False})).status == 200
        assert (await (await c.get("/api/albums")).json())[0]["lp_covers"] == 0

    serve(tmp_path, monkeypatch, check)


def test_covers_of_removed_albums(tmp_path, monkeypatch):
    async def check(app, c):
        gone, song = await new_album(c, album="Gone LP")
        await c.post(f"/api/albums/{gone}/art", json=PIC)
        kept, _ = await new_album(c, album="Kept LP")
        assert (await c.delete(f"/api/songs/{song}")).status == 200          # the album's last song
        [left] = await (await c.get("/api/leftovers")).json()
        assert left["album"] == "Gone LP" and left["days_left"] == 30
        assert await (await c.get(f"/api/leftovers/{left['id']}/art")).read() == JPEG
        assert (await c.post(f"/api/leftovers/{left['id']}/restore", json={"album_id": 999})).status == 404
        assert (await c.post(f"/api/leftovers/{left['id']}/restore", json={"album_id": kept})).status == 200
        assert await (await c.get(f"/api/albums/{kept}/art")).read() == JPEG
        assert await (await c.get("/api/leftovers")).json() == []
        assert (await c.delete(f"/api/leftovers/{left['id']}")).status == 404

    serve(tmp_path, monkeypatch, check)


def test_only_allowed_addresses_may_change_things(tmp_path, monkeypatch):
    async def check(app, c):
        assert (await c.post("/api/albums", json={"artist": "Band", "album": "LP"})).status == 403
        assert (await c.delete("/api/spin")).status == 403
        assert (await c.get("/api/albums")).status == 200                    # reading stays open

    serve(tmp_path, monkeypatch, check, edit_from="10.9.9.9")

    async def in_range(app, c):                                              # the test client is 127.0.0.1
        assert (await c.post("/api/albums", json={"artist": "Band", "album": "LP"})).status == 200

    serve(tmp_path / "range", monkeypatch, in_range, edit_from="10.9.9.9, 127.0.0.0/8")


def test_a_page_of_another_website_cannot_change_things(tmp_path, monkeypatch):
    async def check(app, c):
        new = {"artist": "Band", "album": "LP"}
        host = f"{c.host}:{c.port}"
        for headers in ({"Origin": "http://evil.example"}, {"Sec-Fetch-Site": "cross-site"},
                        {"Origin": "null"}, {"Origin": f"http://{host}", "Sec-Fetch-Site": "cross-site"}):
            r = await c.post("/api/albums", data='{"artist": "Band", "album": "LP"}', headers=headers)
            assert r.status == 403, headers
        assert await (await c.get("/api/albums")).json() == []
        # the page itself, Home Assistant's sidebar (it passes the page's own address on), and tools
        assert (await c.post("/api/albums", json=new, headers={"Origin": f"http://{host}", "Sec-Fetch-Site": "same-origin"})).status == 200
        assert (await c.post("/api/albums", json=new, headers={"Origin": "http://ha.local:8123", "X-Forwarded-Host": "ha.local:8123"})).status == 200
        assert (await c.post("/api/albums", json=new)).status == 200
        assert (await c.get("/api/albums", headers={"Origin": "http://evil.example"})).status == 200

    serve(tmp_path, monkeypatch, check)


def test_covers_are_only_fetched_from_the_internet(tmp_path, monkeypatch):
    from vinyl_id import recognize

    async def check(app, c):
        album, _ = await new_album(c)
        for url in ("http://127.0.0.1:1/x.jpg", "http://192.168.1.50/cover.jpg", "http://[::1]/x.jpg", "http://169.254.169.254/"):
            r = await c.post(f"/api/albums/{album}/art", json={"url": url})
            assert r.status == 400 and "upload" in await r.text(), url
            assert await app.rec.fetch(url) is None          # also when a web address forwards there
        assert await recognize.is_public("http://8.8.8.8/a.jpg") and not await recognize.is_public("ftp://8.8.8.8/a")
        r = await c.post(f"/api/albums/{album}/art", json={"data": base64.b64encode(b"GIF8 but no picture").decode()})
        assert r.status == 400 and "picture" in await r.text()
        assert (await c.get(f"/api/albums/{album}/art")).status == 404

    serve(tmp_path, monkeypatch, check)


def test_searches_do_not_pile_up(tmp_path, monkeypatch):
    async def check(app, c):
        gate = asyncio.Event()

        async def slow(_q):
            await gate.wait()
            return []

        monkeypatch.setattr(app.rec, "search_releases", slow)
        monkeypatch.setattr(app.rec, "search_art", slow)
        waiting = [asyncio.ensure_future(c.get("/api/mb/search?q=x")) for _ in range(web.MAX_SEARCHES)]
        await asyncio.sleep(0.2)
        assert (await c.get("/api/mb/search?q=x")).status == 429
        assert (await c.get("/api/art-search?q=x")).status == 429
        gate.set()
        assert [r.status for r in await asyncio.gather(*waiting)] == [200] * web.MAX_SEARCHES
        assert (await c.get("/api/mb/search?q=x")).status == 200

    serve(tmp_path, monkeypatch, check)


def test_record_stream_names_its_song(tmp_path, monkeypatch):
    every = stream.META_EVERY
    script = f"import sys; sys.stdout.buffer.write(b'a' * {2 * every})"
    monkeypatch.setattr(stream, "ffmpeg_input", lambda *_a: [sys.executable, "-c", script])

    async def check(app, c):
        r = await c.get("/stream.mp3", headers={"Icy-MetaData": "1"})
        assert r.status == 200 and r.headers["icy-metaint"] == str(every)
        assert await r.content.readexactly(every) == b"a" * every
        units = (await r.content.readexactly(1))[0]
        assert (await r.content.readexactly(units * 16)).startswith(b"StreamTitle='Vinyl ID';")
        assert await r.content.readexactly(every) == b"a" * every
        assert await r.content.readexactly(1) == b"\0"                       # nothing new to say
        r.close()

        plain = await c.get("/stream.mp3")                                   # a player that wants no titles
        assert "icy-metaint" not in plain.headers and await plain.read() == b"a" * 2 * every

        assert (await c.head("/stream.mp3")).status == 200 and stream._listeners == 0   # a check starts no encoder

        monkeypatch.setattr(stream, "_by_client", {"127.0.0.1": stream.MAX_PER_CLIENT})
        assert (await c.get("/stream.mp3")).status == 503                    # one device cannot take every place
        monkeypatch.setattr(stream, "_by_client", {})
        monkeypatch.setattr(stream, "_listeners", stream.MAX_LISTENERS)
        assert (await c.get("/stream.mp3")).status == 503

    serve(tmp_path, monkeypatch, check)


def test_the_quiet_level_is_set_from_the_page(tmp_path, monkeypatch):
    async def check(app, c):
        assert (await c.post("/api/quiet-level")).status == 409          # nothing heard yet
        app._idle.extend([-61.2] * app._idle.maxlen)
        st = await (await c.post("/api/quiet-level")).json()
        assert st["start_level"] == -49 and app.det.start_level == -49   # -61 + 12, at once
        app.det.playing = True
        assert (await c.post("/api/quiet-level")).status == 409          # not while a record plays

    serve(tmp_path, monkeypatch, check)
    again = main_mod.App(Settings(data_dir=str(tmp_path), audio_input="x"))
    assert again.det.start_level == -49 and again.cal.calibrated         # kept across a restart
    assert again._auto_quiet and not changed_option(tmp_path)._auto_quiet
    changed = main_mod.App(Settings(data_dir=str(tmp_path), audio_input="x", signal_threshold_db=-40))
    assert changed.det.start_level == -28                                # until the option itself is changed


def changed_option(tmp_path):
    return main_mod.App(Settings(data_dir=str(tmp_path), audio_input="x", signal_threshold_db=-40))


def test_an_album_can_be_removed_and_its_cover_is_kept(tmp_path, monkeypatch):
    async def check(app, c):
        album_id, song_id = await new_album(c)
        other, kept = await new_album(c, album="Other LP", song="Stays")
        app.lib.add_tracks(album_id, "mb-1", tracks())
        assert (await c.post(f"/api/albums/{album_id}/art", json=PIC)).status == 200
        assert (await c.post("/api/spin", json={"album_id": album_id})).status == 200
        assert (await c.delete(f"/api/albums/{album_id}")).status == 200
        assert app.spin is None and app.lib.album(album_id) is None and app.lib.song(song_id) is None
        assert app.lib.album_tracks(album_id) == [] and app.lib.song(kept) is not None
        assert [x["album"] for x in await (await c.get("/api/leftovers")).json()] == ["LP"]
        assert (await c.delete(f"/api/albums/{album_id}")).status == 404

    serve(tmp_path, monkeypatch, check)


def test_songs_on_no_album_are_listed(tmp_path, monkeypatch):
    async def check(app, c):
        await new_album(c)
        loose = app.lib.add_song(None, "Single", "Someone")
        got = await (await c.get("/api/songs/loose")).json()
        assert [(s["id"], s["title"]) for s in got] == [(loose, "Single")]
        assert (await c.delete(f"/api/songs/{loose}")).status == 200
        assert await (await c.get("/api/songs/loose")).json() == []

    serve(tmp_path, monkeypatch, check)


def test_the_page_is_told_when_it_may_only_look(tmp_path, monkeypatch):
    async def check(app, c):
        assert (await (await c.get("/api/status")).json())["can_edit"] is False
        assert (await c.post("/api/albums", json={"artist": "A", "album": "B"})).status == 403

    serve(tmp_path, monkeypatch, check, edit_from="10.9.8.7")

    async def free(app, c):
        assert (await (await c.get("/api/status")).json())["can_edit"] is True

    serve(tmp_path, monkeypatch, free)
