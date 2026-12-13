// Vinyl ID library page. Plain JS; every URL is relative so it works through Home Assistant ingress.
"use strict";

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const I = {
  close: "M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z",
  album: "M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 14.5c-2.49 0-4.5-2.01-4.5-4.5S9.51 7.5 12 7.5s4.5 2.01 4.5 4.5-2.01 4.5-4.5 4.5zm0-5.5c-.55 0-1 .45-1 1s.45 1 1 1 1-.45 1-1-.45-1-1-1z",
  image: "M21 19V5c0-1.1-.9-2-2-2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2zM8.5 13.5l2.5 3.01L14.5 12l4.5 6H5l3.5-4.5z",
  play: "M8 5v14l11-7z",
  check: "M9 16.17 4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z",
  note: "M12 3v10.55A4 4 0 1 0 14 17V7h4V3h-6z",
};
const icon = (p, s = "") => `<svg class="i ${s}" viewBox="0 0 24 24" aria-hidden="true"><path d="${p}"/></svg>`;

let status = null, albums = [], loose = 0, query = "", artBust = Date.now();

async function api(path, opts = {}) {
  const init = { ...opts };
  if (opts.body && !(opts.body instanceof FormData)) {
    init.headers = { "Content-Type": "application/json" };
    init.body = JSON.stringify(opts.body);
  }
  const r = await fetch("api/" + path, init);
  if (!r.ok) throw new Error((await r.text()) || r.statusText);
  return r.json();
}
const post = (p, body) => api(p, { method: "POST", body });

let toastTimer;
function toast(msg, ms = 3500) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.add("on");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("on"), ms);
}
$("#toast").onclick = () => $("#toast").classList.remove("on");
// something went wrong: stays long enough to read, and a press puts it away
const fail = (e) => toast(String(e.message || e).slice(0, 200), 9000);

// Something that cannot be undone asks once more: the second press within a few seconds does it.
function twice(btn, ask, run) {
  const was = btn.textContent;
  let armed = false, t;
  btn.onclick = () => {
    if (!armed) {
      armed = true; btn.textContent = ask; btn.classList.add("danger");
      t = setTimeout(() => { armed = false; btn.textContent = was; btn.classList.remove("danger"); }, 4000);
      return;
    }
    clearTimeout(t); btn.disabled = true;
    run();
  };
}

const mmss = (s) => { s = Math.max(0, Math.round(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
// v changes whenever the cover does (the album list says so), so a stale cover is never shown
const artUrl = (id) => { const a = albums.find((x) => x.id === id); return `api/albums/${id}/art?v=${a && a.art_v ? a.art_v : artBust}`; };
const art = (id, has = true, glyph = I.album) => `<div class="art">${id && has ? `<img src="${artUrl(id)}" alt="" loading="lazy" onerror="this.remove()">` : icon(glyph)}</div>`;
const heard = (s) => s.level > -88;                              // any sound at all is arriving
const quietKnown = (s) => !s.quiet_auto || s.quiet_set;

// ---- dialogs ---------------------------------------------------------------
const dlg = $("#dlg");
function dialog(title, body, foot = "") {
  dlg.innerHTML = `<div class="dlg-head"><h2 id="dlg-title">${esc(title)}</h2>
    <button class="icon-btn" data-close aria-label="Close">${icon(I.close)}</button></div>
    <div class="dlg-body">${body}</div>${foot ? `<div class="dlg-foot">${foot}</div>` : ""}`;
  if (!dlg.open) dlg.showModal();
  dlg.querySelectorAll("[data-close]").forEach((b) => (b.onclick = () => dlg.close()));
  return dlg;
}
dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });   // click on the scrim

// ---- Getting started: only until the first song is known ---------------------
function renderSetup() {
  const s = status, el = $("#setup");
  const done = quietKnown(s) && s.library > 0;
  el.hidden = done;
  if (done) return;
  const where = s.source === "stream"
    ? "Check the Stream address on the app's Configuration tab."
    : "In Home Assistant, open Settings > Devices & services > Vinyl ID > Configure and check the player your turntable is plugged into. That player must be switched on.";
  const steps = [
    [heard(s), "The record player reaches Vinyl ID", `No sound is arriving yet. ${where}`],
    [quietKnown(s), "Vinyl ID knows your turntable's silence", "Switch the turntable on and leave the needle up for half a minute."],
    [s.library > 0, "The first song is recognized", "Put a record on. The song shows up below within about 15 seconds."],
  ];
  const next = steps.findIndex((x) => !x[0]);
  const html = `<h2>Getting started</h2><ol class="steps">${steps.map(([ok, title, todo], i) => `<li class="${ok ? "ok" : i === next ? "next" : ""}">
    <span class="dot">${ok ? icon(I.check, "s") : i + 1}</span><div><b>${title}</b>${!ok && i === next ? `<p class="muted">${todo}</p>` : ""}</div></li>`).join("")}</ol>`;
  if (el.innerHTML !== html) el.innerHTML = html;
}

// ---- Now Playing -------------------------------------------------------------
function renderNow() {
  const s = status, n = s.now, el = $("#now");
  if (!n) {
    const silent = !s.playing && !heard(s) && $("#setup").hidden;
    el.innerHTML = `<div class="now"><div class="art">${icon(I.album)}</div><div class="info">
      <h2 class="title">${s.playing ? "Listening..." : "Nothing playing"}</h2>
      <p class="sub">${s.playing ? (s.unknown ? (s.shazam_ok === false ? "Couldn't reach Shazam. Trying again; you can name the song yourself." : "Shazam doesn't know this one. You can name it yourself.") : "Working out what's playing.") : "Put a record on and it shows up here."}</p>
      ${silent ? `<p class="muted">No sound is arriving from the record player. If a record is on, check that the player your turntable is plugged into is switched on.</p>` : ""}
      ${s.playing ? `<div class="row"><button class="btn tonal" id="nameit">Name this song</button></div>` : ""}</div></div>`;
    if (s.playing) $("#nameit").onclick = () => nameDialog(null);
    return;
  }
  const side = n.side ? `<span class="chip tonal">Side ${esc(n.side)} · ${n.track_number} of ${n.side_tracks}</span>` : "";
  const src = { local: "From your library", shazam: "Shazam", manual: "Named by you", spin: "Album track list", unknown: "Unknown" }[n.source] || n.source;
  el.innerHTML = `<div class="now">${art(n.album_id)}<div class="info">
    <div class="row"><span class="chip good">Playing</span><span class="chip">${esc(src)}</span>${side}</div>
    <h2 class="title">${esc(n.title)}</h2>
    <p class="sub">${esc([n.artist, n.album].filter(Boolean).join(" · "))}</p>
    ${n.track_length ? `<div><div class="meter" id="meter" role="progressbar" aria-label="How far into the song" aria-valuemin="0" aria-valuemax="100"><span style="width:0"></span></div>
      <div class="times"><span id="t-now"></span><span>${mmss(n.track_length)}</span></div></div>` : ""}
    <div class="row"><button class="btn tonal" id="nameit">${n.source === "unknown" ? "Name this song" : "Wrong song?"}</button></div>
  </div></div>`;
  $("#nameit").onclick = () => nameDialog(n);
  const say = `Now playing: ${n.title}${n.artist ? ", " + n.artist : ""}`;
  if ($("#say").textContent !== say) $("#say").textContent = say;      // read out once per song
  tickProgress();
}

function tickProgress() {
  const n = status && status.now, m = $("#meter");
  if (!n || !m || !n.track_length) return;
  if (!n.track_started_at) { m.classList.add("indeterminate"); m.removeAttribute("aria-valuenow"); $("#t-now").textContent = "Progress shows from the next song"; return; }
  m.classList.remove("indeterminate");
  const done = (Date.now() - Date.parse(n.track_started_at)) / 1000;
  const pct = Math.min(100, Math.max(0, (done / n.track_length) * 100));
  m.firstElementChild.style.width = pct + "%";
  m.setAttribute("aria-valuenow", Math.round(pct));
  $("#t-now").textContent = mmss(done);
}
setInterval(tickProgress, 1000);

function nameDialog(n) {
  dialog(n && n.source !== "unknown" ? "What is this song?" : "Name this song", `
    <p class="muted">Vinyl ID learns it from what it just heard, so next time it knows.</p>
    <label class="field"><span>Song</span><input id="f-title" value="${esc(n && n.source !== "unknown" ? n.title : "")}" autocomplete="off"></label>
    <label class="field"><span>Artist</span><input id="f-artist" value="${esc(n ? n.artist : "")}" autocomplete="off"></label>
    <label class="field"><span>Album (optional)</span><input id="f-album" value="${esc(n ? n.album : "")}" autocomplete="off"></label>`,
    `<button class="btn text" data-close>Cancel</button><button class="btn filled" id="save">Save</button>`);
  $("#save").onclick = async (ev) => {
    const title = $("#f-title").value.trim(), artist = $("#f-artist").value.trim();
    if (!title || !artist) return toast("Fill in the song and the artist");
    ev.currentTarget.disabled = true;          // a second press would save the song twice
    try {
      await post("now/label", { title, artist, album: $("#f-album").value.trim() });
      dlg.close(); refresh(); loadAlbums();
    } catch (e) { fail(e); if ($("#save")) $("#save").disabled = false; }
  };
}

// ---- Now spinning: the album being followed -------------------------------------
const follow = (album_id, side = "", pos = 1) => post("spin", { album_id, side, pos });
const trackRow = (t, on, label) => `<div class="trk ${on ? "now-on" : ""}"><span>${esc(t.side)}${t.pos}</span>
  <span>${esc(t.title)}</span><span class="len"${t.source === "listed" ? ' title="Listed length, not measured on your record yet"' : ""}>${t.length ? (t.source === "listed" ? "~" : "") + mmss(t.length) : ""}</span>
  <button class="icon-btn" data-go="${esc(t.side)}|${t.pos}" aria-label="${label} ${esc(t.side)}${t.pos}, ${esc(t.title)}"${on ? ' aria-current="true"' : ""}>${icon(I.play)}</button></div>`;
function trackRows(tracks, onIndex, label) {
  const multi = tracks.some((t) => t.disc > 1);
  let side = "";
  return tracks.map((t, i) => {
    const head = t.side !== side ? `<div class="side-label">${multi ? `LP ${t.disc} · ` : ""}Side ${esc(t.side)}</div>` : "";
    side = t.side;
    return head + trackRow(t, i === onIndex, label);
  }).join("");
}

function renderSpin() {
  const sp = status.spin, el = $("#spin");
  if (!sp) {
    el.innerHTML = `<div class="card row" style="justify-content:space-between"><div><h3>Now spinning</h3>
      <p class="muted">Vinyl ID follows an album's track list by itself once it recognizes a song. You can also pick the album.</p></div>
      <button class="btn tonal" id="choose">Follow an album</button></div>`;
    $("#choose").onclick = chooseAlbum;
    return;
  }
  const cur = sp.tracks[sp.index];
  el.innerHTML = `<div class="card" style="display:grid;gap:12px"><div class="section-head"><div><h3>Now spinning</h3>
    <p class="muted">${esc(sp.album)} · ${esc(sp.artist)}${sp.auto ? " · picked automatically" : ""}</p></div>
    <button class="btn tonal" id="unspin">Stop following</button></div>
    ${sp.mismatch ? `<div class="notice">Shazam calls this <b>${esc(sp.mismatch.title)}</b> by ${esc(sp.mismatch.artist)}, which isn't on this album's track list. Which is it?
      <div class="row"><button class="btn tonal sm" id="same">It's ${esc(cur.side)}${cur.pos}, ${esc(cur.title)}</button><button class="btn text sm" id="unspin2">It's a different record</button></div></div>` : ""}
    <p class="muted">Wrong track? Press the arrow on the right one.</p>
    <div class="list" style="gap:2px">${trackRows(sp.tracks, sp.index, "This is")}</div></div>`;
  for (const id of ["unspin", "unspin2"]) if ($("#" + id)) $("#" + id).onclick = () => api("spin", { method: "DELETE" }).then(refresh, fail);
  if ($("#same")) $("#same").onclick = () => post("spin/same", {}).then(() => { toast("Got it. Vinyl ID will know it next time."); refresh(); }, fail);
  el.querySelectorAll("[data-go]").forEach((b) => (b.onclick = () => {
    const [sd, pos] = b.dataset.go.split("|");
    follow(sp.album_id, sd, Number(pos)).then(refresh, fail);
  }));
}

async function chooseAlbum() {
  let all = [];
  try { all = await api("albums"); } catch (e) { return fail(e); }     // every album, whatever is typed in the search
  all.sort((a, b) => (b.tracks > 0) - (a.tracks > 0));
  dialog("Follow an album", all.length
    ? `<div class="list">${all.map((a) => `<button class="pick" data-id="${a.id}" data-tracks="${a.tracks}"><span><b>${esc(a.album)}</b>
        <div class="sub">${esc(a.artist)}${a.tracks ? "" : " · no track list yet: open it to find one"}</div></span></button>`).join("")}</div>`
    : `<p class="muted">You have no albums yet. Play a record, or add one with <b>Add album</b>.</p>`);
  dlg.querySelectorAll(".pick").forEach((b) => (b.onclick = () => {
    const id = Number(b.dataset.id);
    if (!Number(b.dataset.tracks)) return albumDialog(id);
    follow(id).then(() => { dlg.close(); refresh(); }, fail);
  }));
}

// ---- Albums ------------------------------------------------------------------------
function renderAlbums() {
  $("#empty").hidden = albums.length > 0 || loose > 0 || query !== "";
  $("#none").hidden = albums.length > 0 || query === "";
  $("#albums").innerHTML = albums.map((a) => `<button class="tile" data-id="${a.id}">${art(a.id, a.has_art)}
    <div class="t">${esc(a.album)}</div><div class="a">${esc(a.artist)}</div>
    <div class="chips">${a.tracks ? `<span class="chip tonal">${a.tracks} tracks</span>` : ""}${a.songs ? `<span class="chip">${a.songs} learned</span>` : ""}</div></button>`).join("")
    + (loose && !query ? `<button class="tile" id="loose">${art(0, false, I.note)}
    <div class="t">Songs without an album</div><div class="a">Learned, but on no album</div>
    <div class="chips"><span class="chip">${loose} learned</span></div></button>` : "");
  $("#albums").querySelectorAll(".tile[data-id]").forEach((b) => (b.onclick = () => albumDialog(Number(b.dataset.id))));
  if ($("#loose")) $("#loose").onclick = () => songsDialog(null);
}

async function loadAlbums() {
  try {
    albums = await api("albums?q=" + encodeURIComponent(query));
    loose = (await api("songs/loose")).length;
    renderAlbums();
  } catch (e) { fail(e); }
}

const firstArtist = (artist) => String(artist || "").split(/,|&|\band\b/i)[0].trim();

async function albumDialog(id) {
  let tracks = [], a = albums.find((x) => x.id === id);
  let discArt = [];
  try { tracks = await api(`albums/${id}/tracks`); discArt = await api(`albums/${id}/discs`); if (!a) a = (await api("albums")).find((x) => x.id === id); } catch (e) { return fail(e); }
  const discs = tracks.some((t) => t.disc > 1) ? [...new Set(tracks.map((t) => t.disc))] : [];
  const each = !!(a && a.lp_covers);
  const pressed = (on, text) => `aria-pressed="${on}">${on ? icon(I.check, "s") : ""}${text}`;
  dialog(a ? a.album : "Album", `
    <div class="cover-row">${art(id, a && a.has_art)}<div class="group">
      <label class="field"><span>Album</span><input id="f-album" value="${esc(a && a.album)}"></label>
      <label class="field"><span>Artist</span><input id="f-artist" value="${esc(a && a.artist)}"></label>
      <div class="row"><button class="btn tonal sm" id="save" disabled>Save name</button></div></div></div>
    <div class="group"><h3>Cover</h3>
      <div class="row"><button class="btn tonal" id="cover">Change cover</button></div>
      ${discs.length ? `<details><summary>A cover for each LP</summary><div class="group">
        <p class="muted">Show while this album plays:</p>
        <div class="row"><button class="btn tonal" data-lp="0" ${pressed(!each, "The album's cover")}</button><button class="btn tonal" data-lp="1" ${pressed(each, "Each LP's own cover")}</button></div>
        <p class="muted">Press an LP to upload its cover:</p>
        <div class="row">${discs.map((d) => `<button class="btn tonal sm" data-disc="${d}" aria-label="Upload a cover for LP ${d}${discArt.includes(d) ? " (it has one)" : ""}">${discArt.includes(d) ? icon(I.check, "s") : ""}LP ${d}</button>`).join("")}</div>
        <input type="file" id="disc-file" accept="image/*" hidden></div></details>` : ""}</div>
    <div class="group"><h3>Track list</h3>
      ${tracks.length ? "" : `<p class="muted">None yet. With a track list, Vinyl ID shows the track, the side and how far in you are.</p>`}
      <div class="row"><button class="btn tonal" id="find">${tracks.length ? "Change track list" : "Find track list"}</button>
        ${tracks.length ? `<button class="btn tonal" id="lengths">Track lengths</button>` : ""}</div>
      ${tracks.length ? `<details${tracks.length <= 24 ? " open" : ""}><summary>${tracks.length} tracks</summary>
        <div class="list" style="gap:2px">${trackRows(tracks, -1, "Follow from")}</div></details>` : ""}</div>
    ${a && a.songs ? `<div class="group"><h3>Learned songs</h3>
      <p class="muted">${a.songs} ${a.songs === 1 ? "song" : "songs"} of this album ${a.songs === 1 ? "is" : "are"} recognized without the internet.</p>
      <div class="row"><button class="btn tonal" id="songs">Rename or forget songs</button></div></div>` : ""}`,
    `<button class="btn text left" id="remove">Remove</button><button class="btn text" data-close>Close</button>${tracks.length ? `<button class="btn filled" id="spinit">${icon(I.play, "s")}Follow</button>` : ""}`);
  const changed = () => { $("#save").disabled = false; };
  $("#f-album").oninput = $("#f-artist").oninput = changed;
  $("#save").onclick = async () => {
    const artist = $("#f-artist").value.trim(), album = $("#f-album").value.trim();
    if (!artist || !album) return toast("An album needs an artist and a name");
    try {
      await api(`albums/${id}`, { method: "PATCH", body: { artist, album } });
      toast("Name saved"); await loadAlbums(); refresh(); albumDialog(id);
    } catch (e) { fail(e); }
  };
  twice($("#remove"), "Really remove?", async () => {
    try {
      await api(`albums/${id}`, { method: "DELETE" });
      dlg.close(); toast("Album removed. Its cover is kept for 30 days at the bottom of the page.", 6000);
      await loadAlbums(); loadLeftovers(); refresh();
    } catch (e) { fail(e); if ($("#remove")) $("#remove").disabled = false; }
  });
  $("#cover").onclick = () => coverDialog(id, a);
  $("#find").onclick = () => addAlbumDialog(id, a ? `${firstArtist(a.artist)} ${a.album}` : "", tracks.length > 0);
  if ($("#lengths")) $("#lengths").onclick = () => lengthsDialog(id, tracks);
  if ($("#songs")) $("#songs").onclick = () => songsDialog(id);
  let disc = 0;
  dlg.querySelectorAll("[data-lp]").forEach((b) => (b.onclick = async () => {
    try { await api(`albums/${id}/lp-covers`, { method: "PUT", body: { on: b.dataset.lp === "1" } }); await loadAlbums(); refresh(); await albumDialog(id); const d = dlg.querySelector("details"); if (d) d.open = true; } catch (er) { fail(er); }
  }));
  dlg.querySelectorAll("[data-disc]").forEach((b) => (b.onclick = () => { disc = Number(b.dataset.disc); $("#disc-file").click(); }));
  if ($("#disc-file")) $("#disc-file").onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    const fd = new FormData(); fd.append("file", f);
    try { await api(`albums/${id}/discs/${disc}/art`, { method: "POST", body: fd }); toast(`Cover saved for LP ${disc}`); refresh(); await albumDialog(id); const d = dlg.querySelector("details"); if (d) d.open = true; } catch (er) { fail(er); }
  };
  const spinTo = (sd, pos) => follow(id, sd, pos).then(() => { dlg.close(); refresh(); }, fail);
  if ($("#spinit")) $("#spinit").onclick = () => spinTo("", 1);
  dlg.querySelectorAll("[data-go]").forEach((b) => (b.onclick = () => { const [sd, p] = b.dataset.go.split("|"); spinTo(sd, Number(p)); }));
}

// How long each track is: the progress bar and songs that run together both need it.
function lengthsDialog(id, tracks) {
  let side = "";
  const rows = tracks.map((t, i) => {
    const head = t.side !== side ? `<div class="side-label">Side ${esc(t.side)}</div>` : "";
    side = t.side;
    return `${head}<div class="trk edit"><span>${esc(t.side)}${t.pos}</span><span>${esc(t.title)}
      <small class="len-src">${{ measured: "Measured on your record", typed: "Typed by you", listed: "Listed, not measured yet" }[t.source] || "Not known yet"}</small></span>
      <input class="len-in" data-i="${i}" value="${t.length ? mmss(t.length) : ""}" placeholder="m:ss" inputmode="numeric" aria-label="Length of ${esc(t.side)}${t.pos}, ${esc(t.title)}"></div>`;
  }).join("");
  dialog("Track lengths", `<p class="muted">You don't need to fill these in: Vinyl ID measures each track as your record plays. To set one yourself, type minutes and seconds (like 3:41). Empty a field to have it measured again.</p>
    <div class="list" style="gap:2px">${rows}</div>`,
    `<button class="btn text" id="back">Back</button><button class="btn filled" id="save">Save</button>`);
  $("#back").onclick = () => albumDialog(id);
  // A field you typed in counts, also when it now says what it said before: typing the listed
  // length over itself is how you make it yours.
  dlg.querySelectorAll(".len-in").forEach((inp) => (inp.oninput = () => { inp.dataset.touched = "1"; }));
  $("#save").onclick = async () => {
    const lengths = {};
    let bad = "";
    dlg.querySelectorAll(".len-in").forEach((inp) => {
      const t = tracks[Number(inp.dataset.i)], v = inp.value.trim();
      const same = v === (t.length ? mmss(t.length) : "");
      if (!inp.dataset.touched || (same && (!v || t.source === "typed"))) return;
      if (v && !/^\d{1,2}:[0-5]\d$/.test(v)) { bad = `${t.side}${t.pos}`; return; }
      lengths[`${t.side}|${t.pos}`] = v || null;
    });
    if (bad) return toast(`${bad}: write the length as minutes:seconds, like 3:41`, 6000);
    if (!Object.keys(lengths).length) return albumDialog(id);
    try {
      const r = await api(`albums/${id}/tracks`, { method: "PATCH", body: { lengths } });
      toast(r.not_on_album.length ? `${r.set} saved, ${r.not_on_album.length} could not be matched to a track` : "Lengths saved");
      refresh(); albumDialog(id);
    } catch (e) { fail(e); }
  };
}

// The songs Vinyl ID has learned from this album (id null: the ones on no album): fix a name, or forget one.
async function songsDialog(id) {
  let songs = [];
  try { songs = await api(id ? `albums/${id}/songs` : "songs/loose"); } catch (e) { return fail(e); }
  dialog(id ? "Learned songs" : "Songs without an album", songs.length ? `<p class="muted">${id ? "" : "Shazam named no album for these. "}Forgetting a song removes what Vinyl ID learned of it. It is learned again the next time it plays.</p>
    <div class="list">${songs.map((s) => `<div class="song-row" data-id="${s.id}">
      <label class="field"><span>Song</span><input class="s-title" value="${esc(s.title)}"></label>
      <label class="field"><span>Artist</span><input class="s-artist" value="${esc(s.artist)}"></label>
      <div class="row end"><button class="btn text sm s-forget">Forget</button><button class="btn tonal sm s-save">Save</button></div></div>`).join("")}</div>`
    : `<p class="muted">Nothing learned here yet.</p>`,
    `<button class="btn text" id="back">${id ? "Back" : "Close"}</button>`);
  $("#back").onclick = () => (id ? albumDialog(id) : dlg.close());
  dlg.querySelectorAll(".song-row").forEach((row) => {
    const sid = row.dataset.id;
    row.querySelector(".s-save").onclick = async () => {
      const title = row.querySelector(".s-title").value.trim(), artist = row.querySelector(".s-artist").value.trim();
      if (!title || !artist) return toast("Fill in the song and the artist");
      try { await api(`songs/${sid}`, { method: "PATCH", body: { title, artist } }); toast("Saved"); refresh(); } catch (e) { fail(e); }
    };
    twice(row.querySelector(".s-forget"), "Really forget?", async () => {
      try {
        await api(`songs/${sid}`, { method: "DELETE" }); toast("Forgotten");
        await loadAlbums(); loadLeftovers(); refresh();
        (id ? albums.some((x) => x.id === id) : loose) ? songsDialog(id) : dlg.close();
      } catch (e) { fail(e); }
    });
  });
}

// ---- Covers of removed albums ------------------------------------------------------------
async function loadLeftovers() {
  let left = [];
  try { left = await api("leftovers"); } catch (e) { return; }
  const el = $("#leftovers");
  if (!el) return;
  el.hidden = !left.length;
  if (!left.length) return;
  el.innerHTML = `<div class="section-head"><h2>Covers of removed albums</h2></div>
    <p class="muted" style="margin:8px 0 16px">When an album is removed, its covers are kept here for 30 days in case you want them back. Then they are deleted.</p>
    <div class="grid">${left.map((c) => `<div class="tile left" data-id="${c.id}"><div class="art"><img src="api/leftovers/${c.id}/art" alt="" loading="lazy"></div>
      <div class="t">${esc(c.album)}${c.disc ? ` · LP ${c.disc}` : ""}</div><div class="a">${esc(c.artist)}</div>
      <div class="chips"><span class="chip">${c.days_left} ${c.days_left === 1 ? "day" : "days"} left</span></div>
      <div class="row"><button class="btn tonal sm l-use">Put on an album</button><button class="btn text sm l-del">Delete now</button></div></div>`).join("")}</div>`;
  el.querySelectorAll(".left").forEach((tile) => {
    const lid = tile.dataset.id;
    twice(tile.querySelector(".l-del"), "Really delete?", () => api(`leftovers/${lid}`, { method: "DELETE" }).then(loadLeftovers, fail));
    tile.querySelector(".l-use").onclick = async () => {
      let all = [];
      try { all = await api("albums"); } catch (e) { return fail(e); }     // every album, whatever is typed in the search
      dialog("Put this cover on", all.length
        ? `<p class="muted">If that album already has a cover, the old one moves here for 30 days.</p><div class="list">${all.map((a) => `<button class="pick" data-id="${a.id}"><span><b>${esc(a.album)}</b><div class="sub">${esc(a.artist)}</div></span></button>`).join("")}</div>`
        : `<p class="muted">You have no albums to put it on.</p>`);
      dlg.querySelectorAll(".pick").forEach((b) => (b.onclick = async () => {
        try { await post(`leftovers/${lid}/restore`, { album_id: Number(b.dataset.id) }); artBust = Date.now(); dlg.close(); toast("Cover put back"); await loadAlbums(); loadLeftovers(); refresh(); } catch (e) { fail(e); }
      }));
    };
  });
}

async function coverDialog(id, a) {
  dialog("Change cover", `<div class="row"><button class="btn tonal" id="upload">${icon(I.image, "s")}Upload your own</button>
    <input type="file" id="file" accept="image/*" hidden></div>
    <div id="covers" class="muted">Looking for covers...</div>`, `<button class="btn text" id="back">Back</button>`);
  $("#back").onclick = () => albumDialog(id);
  $("#upload").onclick = () => $("#file").click();
  $("#file").onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    const fd = new FormData(); fd.append("file", f);
    try { await api(`albums/${id}/art`, { method: "POST", body: fd }); done(); } catch (er) { fail(er); }
  };
  const done = async () => { artBust = Date.now(); toast("Cover saved. It stays as you set it."); await loadAlbums(); refresh(); albumDialog(id); };
  try {
    const found = await api("art-search?q=" + encodeURIComponent(a ? `${firstArtist(a.artist)} ${a.album}` : ""));
    if (!$("#covers")) return;
    $("#covers").className = "covers";
    $("#covers").innerHTML = found.length ? found.map((c, i) => `<button data-i="${i}" aria-label="Use the cover of ${esc(c.album)} by ${esc(c.artist)}" title="${esc(c.album)} · ${esc(c.artist)}"><img src="${esc(c.art)}" alt=""></button>`).join("") : "No covers found. Upload your own instead.";
    $("#covers").querySelectorAll("button").forEach((b) => (b.onclick = async () => {
      try { await post(`albums/${id}/art`, { url: found[Number(b.dataset.i)].art }); done(); } catch (er) { fail(er); }
    }));
  } catch (e) { if ($("#covers")) $("#covers").textContent = "Couldn't search for covers right now. You can still upload your own."; }
}

// ---- Add album (MusicBrainz) ------------------------------------------------------------
function addAlbumDialog(forId = null, preset = "", replacing = false) {
  dialog(forId ? (replacing ? "Change track list" : "Find track list") : "Add album", `
    <label class="field"><span>Artist and album</span><input id="f-q" value="${esc(preset)}" placeholder="Artist and album name" autocomplete="off"></label>
    <div id="res" class="muted">Search, then pick the entry that matches your record: look for LP or Vinyl, the year and the label.${forId ? "" : " You don't have to do this: albums are added by themselves as you play them."}</div>`,
    `<button class="btn text" id="manual">Add without a track list</button><button class="btn filled" id="go">Search</button>`);
  const input = $("#f-q");
  const search = async () => {
    const q = input.value.trim(); if (!q) return toast("Type the artist and the album first");
    $("#res").className = "muted"; $("#res").textContent = "Searching...";
    try {
      const r = await api("mb/search?q=" + encodeURIComponent(q));
      if (!$("#res")) return;
      $("#res").className = "";
      $("#res").innerHTML = r.length ? `<div class="list">${r.map((x, i) => `<button class="pick" data-i="${i}"><span><b>${esc(x.album)}</b>
        <div class="sub">${esc(x.artist)} · ${esc([x.year, x.country, x.format, x.tracks ? x.tracks + " tracks" : ""].filter(Boolean).join(" · "))}${x.label ? " · " + esc(x.label) : ""}</div></span></button>`).join("")}</div>` : `<p class="muted">Nothing found. Try fewer words: one artist name and the album.</p>`;
      $("#res").querySelectorAll(".pick").forEach((b) => (b.onclick = async () => {
        const sub = b.querySelector(".sub"), was = sub.textContent;
        b.disabled = true; sub.textContent = "Adding...";
        try {
          const added = await post("albums/from-mb", { mbid: r[Number(b.dataset.i)].mbid, album_id: forId });
          artBust = Date.now(); toast(`${forId ? "Track list set" : "Added"}: ${added.tracks} tracks`);
          await loadAlbums(); albumDialog(added.id);
        } catch (e) { b.disabled = false; sub.textContent = was; fail(e); }
      }));
    } catch (e) { if ($("#res")) $("#res").textContent = "The search didn't answer. Try again in a moment."; }
  };
  $("#go").onclick = search;
  input.onkeydown = (e) => { if (e.key === "Enter") search(); };
  $("#manual").hidden = !!forId;
  $("#manual").onclick = () => nameOnlyDialog(input.value);
  input.focus();
}

// An album by its name alone, for a record the search does not have.
function nameOnlyDialog(typed) {
  const m = typed.match(/^(.*?)\s+[-–]\s+(.*)$/);      // "Artist - Album", if that is how it was typed
  dialog("Add without a track list", `
    <p class="muted">For a record the search doesn't have. Songs are still recognized; there is just no track list or progress.</p>
    <label class="field"><span>Artist</span><input id="f-artist" value="${esc(m ? m[1].trim() : "")}" autocomplete="off"></label>
    <label class="field"><span>Album</span><input id="f-album" value="${esc(m ? m[2].trim() : typed.trim())}" autocomplete="off"></label>`,
    `<button class="btn text" id="back">Back</button><button class="btn filled" id="add">Add</button>`);
  $("#back").onclick = () => addAlbumDialog(null, typed);
  $("#add").onclick = () => {
    const artist = $("#f-artist").value.trim(), album = $("#f-album").value.trim();
    if (!artist || !album) return toast("Fill in the artist and the album");
    post("albums", { artist, album }).then(async (r) => { await loadAlbums(); albumDialog(r.id); }, fail);
  };
  $("#f-artist").focus();
}

// ---- wiring -------------------------------------------------------------------------------
// what the Now Playing and Now spinning cards are drawn from
const sig = (s) => JSON.stringify({ ...s, level: 0, start_level: 0, quiet_level: 0, quiet_set: 0, library: 0, library_mb: 0, library_full: 0, quiet: !s.playing && !heard(s) });

function renderSound(s) {
  $("#sound").textContent = !heard(s) ? "No sound is arriving from the record player."
    : s.playing ? "Hearing a record."
    : quietKnown(s) ? "Hearing the record player. No record is playing."
    : "Hearing the record player, and still learning its silence: leave the needle up for half a minute.";
  const how = !s.quiet_auto ? "typed on the app's Configuration tab" : s.quiet_set ? "found automatically" : "not found yet";
  $("#lvl").innerHTML = `<span>Sound now: <b>${s.level} dB</b></span><span>Quiet level: <b>${s.quiet_level} dB</b> (${how})</span><span>A record starts at: <b>${s.start_level} dB</b></span>`;
  $("#quiet").hidden = s.playing;
}

async function refresh() {
  try {
    const s = await api("status");
    const changed = !status || sig(s) !== sig(status);
    const grew = status && s.library !== status.library;
    status = s;
    $("#sig").textContent = s.signature;
    $("#ai").textContent = s.ai_note;
    $("#viewonly").hidden = s.can_edit !== false;
    document.body.classList.toggle("view-only", s.can_edit === false);
    const size = s.library_mb < 10 ? s.library_mb.toFixed(1) : Math.round(s.library_mb);
    $("#size").textContent = s.library_full
      ? `The library is full (${size} of ${s.library_limit_mb} MB): new songs are not learned. Forget songs you don't need, or raise the limit on the app's Configuration tab.`
      : `Library: ${s.library} ${s.library === 1 ? "song" : "songs"}, ${size} MB${s.library_limit_mb ? ` of ${s.library_limit_mb} MB` : ""}`;
    $("#size").classList.toggle("notice", !!s.library_full);
    renderSound(s);
    renderSetup();
    if (changed || !$("#now").firstChild) { renderNow(); renderSpin(); }
    if (grew) loadAlbums();   // a new record was learned: show it without a reload
  } catch (e) { /* the server restarting: try again next tick */ }
}

fetch("ui/logo.svg").then((r) => r.text()).then((t) => {
  const svg = t.slice(t.indexOf("<svg"));
  $("#logo").innerHTML = svg; $("#logo2").innerHTML = svg;
});
$("#add-album").onclick = () => addAlbumDialog();
$("#quiet").onclick = () => post("quiet-level", {}).then((s) => { toast(`Done. A record now starts at ${s.start_level} dB.`); refresh(); }, fail);
let qTimer;
$("#q").oninput = (e) => { query = e.target.value.trim(); clearTimeout(qTimer); qTimer = setTimeout(loadAlbums, 200); };
refresh(); loadAlbums(); loadLeftovers();
let polling = false;                         // a slow answer must not be overtaken by the next one
setInterval(async () => {
  if (polling) return;
  polling = true;
  try { await refresh(); } finally { polling = false; }
}, 3000);
