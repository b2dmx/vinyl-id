<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/logo-white.png">
    <img src="assets/logo.png" height="150" alt="Vinyl ID">
  </picture>
</p>

<p align="center"><b>Shows what's spinning on your record player, with no microphone.</b></p>

<p align="center">
  <a href="https://my.home-assistant.io/redirect/supervisor_add_addon_repository/?repository_url=https%3A%2F%2Fgithub.com%2Fb2dmx%2Fvinyl-id"><img src="https://img.shields.io/badge/Home%20Assistant-App-41BDF5?logo=homeassistant&logoColor=white" alt="Home Assistant app"></a>
  <a href="https://ko-fi.com/goobis2dmx"><img src="https://img.shields.io/badge/Ko--fi-Support-FF5E5B?logo=kofi&logoColor=white" alt="Support on Ko-fi"></a>
</p>

Vinyl ID listens to your record player and shows the song, artist, album and cover in Home Assistant. It needs no microphone: it listens to the same audio your speakers get. It comes in two parts:

- **The app** listens, identifies the songs and keeps your library.
- **The integration** adds a **Record Player** media player: song, cover and progress, with the volume and power of the speaker you choose.

## What it does

- **Identifies songs** with Shazam once, then from its own library.
- **Learns your records**, so replays work offline.
- **Shows the cover** in Home Assistant and on displays. A box set can have a cover for each LP.
- **Follows an album.** When it recognizes a song, it fetches the album's vinyl track list from MusicBrainz, so it knows the track, the side and where you are in it, flipping to side B on its own. You can also pick your exact pressing yourself.
- **Keeps the record connected** after restarts, and plays it direct or in sync with other rooms (see below).

## What you need

- Home Assistant.
- A way to get the record's audio onto your network. The tested way is a line-in player that **Music Assistant** can play from, such as an Apollo CAST: turntable (with a phono preamp) into its Line In. It qualifies if, in Music Assistant, that player's list of sources includes its line-in.
- For that way: the **Music Assistant** app with its **Sendspin** provider on, and the Music Assistant integration.
- **HACS** (or the Marketplace), for the integration.

## Installation

[![Add repository](https://my.home-assistant.io/badges/supervisor_add_addon_repository.svg)](https://my.home-assistant.io/redirect/supervisor_add_addon_repository/?repository_url=https%3A%2F%2Fgithub.com%2Fb2dmx%2Fvinyl-id)

**1. The app**

1. Add the repository with the button above, install **Vinyl ID** and start it. The default **Audio source**, Sendspin, is the tested one.
2. In Music Assistant a new speaker appears: **Vinyl ID Listener** (or the name you gave it on the app's Configuration tab). It is silent. It is how the record reaches the app.

**2. The integration**

1. In HACS, add `https://github.com/b2dmx/vinyl-id` as a custom repository of type **Integration**, download **Vinyl ID**, and restart Home Assistant.
2. Settings > Devices & services > Add integration > **Vinyl ID**. Two short forms, mostly filled in for you:
   - **Address of the Vinyl ID app:** leave as it is.
   - **Speaker that plays your record:** the speaker or amp you listen on. The Record Player's volume and power buttons control it.
   - **Player your turntable is plugged into:** your line-in player (the CAST).
   - Then: **your speaker's input for the record** (the Record Player switches your speaker to it when a record starts), **the player's line-in**, picked from its list of sources, and **the app's silent speaker**, Vinyl ID Listener. With these, Vinyl ID connects the record to the app and keeps it connected. Nothing needs to be set up in Music Assistant by hand.

   If **The app's silent speaker** is empty, wait a minute for Music Assistant to find it and open the form again. You can change all of this later under Settings > Devices & services > Vinyl ID > Configure.

**3. Check it hears the record**

Open the Vinyl ID page: on the app's page in Home Assistant press **Open Web UI**, and switch on **Show in sidebar** to keep it one click away.

1. Switch the turntable on and leave the needle up for half a minute. Vinyl ID learns your turntable's silence (its hum and hiss) by itself, so it can tell songs from the gaps between them; the bottom of the page says **Quiet level ... (found by itself)** when it has. The button **Needle is up: use this as the quiet level** does the same at once.
2. Drop the needle. The bottom of the page shows how loud the input is and how loud it must be for a record to start. If the first number never rises while a record plays, the record is not reaching the silent speaker: check the line-in fields of the integration (Settings > Devices & services > Vinyl ID > Configure), or connect it by hand in Music Assistant (open your line-in player, choose its line-in as the **source**, then **group** Vinyl ID Listener onto it).

The song should appear within about 10 to 15 seconds on the page and on the **Record Player**. If Shazam doesn't know it, press **Name it** on the page and Vinyl ID learns it.

**Other audio sources**

- **Stream:** if something already serves the turntable as an audio stream, choose Stream and enter its address (for example `http://192.168.1.50:8000/turntable.mp3`). Music Assistant is not needed.
- **AirPlay:** Vinyl ID Listener appears as an AirPlay speaker instead. This path has not been tested yet.

The Stream address, the listener's name, **Also allow edits from** and **Library size limit** are optional settings: on the app's Configuration tab, switch on **Show unused optional configuration options** to see them.

**On a NAS or server instead of Home Assistant OS:** download [`docker-compose.yml`](docker-compose.yml), look through it (the defaults work; MQTT is optional), then run `docker compose up -d` next to it. The library page is at `http://<that machine>:8780`, and that is also the address to give the integration. Anyone on your network can open the page and, unless you set `EDIT_FROM` (addresses or ranges), change your library.

## Which entity is which

- **Record Player** (from the integration) is the one to look at and put on dashboards: song, cover, progress, and your speaker's volume.
- Optional, off by default (turn on **Also publish MQTT entities** in the app's settings; needs the **Mosquitto broker** app and the MQTT integration), for automations and displays: **Turntable Sound**, **Now Playing**, **Album Art**, **Library Size**, **Input Level**, and a **Forget Current Song** button.
- **Vinyl ID Listener** is the silent speaker in Music Assistant. It says "playing" whenever the line-in is on, even with no record. The integration hides it from dashboards; it stays under Settings > Entities.

## Keeping the record connected

The record reaches Vinyl ID as playback in Music Assistant, so restarting the app, Music Assistant or the line-in player drops it. The integration puts it back by itself within a couple of minutes. It only does this while the line-in player is idle: it never takes the player away from other music, and leaves it alone when paused or switched off.

To hear the record in more rooms, group those speakers onto the line-in player in Music Assistant, as for any music. If the player has a direct/in-sync switch for its line-in, Vinyl ID uses direct while only that player is listening and in sync once other rooms join.

## Your library

Open the Vinyl ID page.

- **Track lists come by themselves.** The first time a song from a new album is recognized, Vinyl ID asks MusicBrainz (sending the artist and album name) for the usual vinyl pressing that has that song, usually within seconds. Until a second track of that album is heard, the list is a guess: the next track is shown once it is heard, so a compilation never shows another album's track. Albums MusicBrainz has no vinyl entry for are left without one, and have no progress bar.
- **Add an album** from MusicBrainz to pick the entry that matches your record (LP, year, label): ahead of playing it, or to replace a fetched list that differs from your pressing.
- **Now spinning:** choose an album and where the needle is, if Vinyl ID hasn't worked it out by itself.
- **Not right?** on the playing song corrects it, and Vinyl ID learns the correction.
- **Shazam knows a track by another name?** Soundtracks and reissues often do. While a record plays on with nothing longer than a gap between songs, Vinyl ID goes by the track's place on the album and learns it under the album's title, whatever Shazam calls it. Only after a flip, a stop or a long silence is it unsure again, until a track is recognized or ends on time. If it then asks, the page offers **It's A1, ...**: press it once and Vinyl ID knows that track from then on. If the wrong track of the album is shown, press the play button on the right one in the track list; that is remembered too.
- **Quiet passages** in a song are not taken for the gap between two songs as long as the track's length says it is not nearly over. That is one more thing the track list is for.
- **Change cover**, or give each LP of a box set its own.
- **Track lengths** are measured as your record plays: from gap to gap, or from one recognized song to the next where songs run together. Until a track has been measured, the listed length (from MusicBrainz, often the CD's) stands in, shown with a ~. You can type a length yourself; it is then never replaced.
- **Learned songs:** rename a song, or forget one that was learned wrongly.
- **Covers of removed albums** are kept for 30 days at the bottom of the page, where you can put one back on an album or delete it.

## Tips

- **Quiet level** (the signal threshold): the level of your turntable when it is on but not playing. Vinyl ID finds it by itself and raises it if the hum gets louder; it never lowers it by itself, so use the button at the bottom of the page (turntable on, needle up) after making your set-up quieter. A record starts once the sound is 12 dB above it, and a gap between songs is sound that falls back to it. A number typed on the app's Configuration tab is used as it is, and switches the automatic finding off.
- **Learn my records** is on by default. Turn it off to always use Shazam.
- The library can only be changed from the Vinyl ID page in Home Assistant. To let a script or another computer change it too, list its address (or a range, like `192.168.1.0/24`) under **Also allow edits from**. A page of another website open in your browser can never change it. Anyone on your network can view the page and play the stream; only changes are restricted.
- Covers you set are never replaced automatically.
- `http://<home assistant>:8780/stream.mp3` is the record as a stream that names its songs, for a player that should show the title itself. It runs a few seconds behind the record.
- Space: a cover is about 50-150 KB and a learned song about 0.2 MB, so 1,000 songs is roughly 250 MB. The page shows the current size. **Library size limit** stops learning at a size you choose; songs already learned keep working.
- The app moved to another machine or port? Settings > Devices & services, open the **Vinyl ID** integration (not the Vinyl ID device under MQTT), then the three-dot menu > Reconfigure.

## Help

Open an issue at [github.com/b2dmx/vinyl-id/issues](https://github.com/b2dmx/vinyl-id/issues) with the app's log (Settings > Apps > Vinyl ID > Log), both version numbers (app and integration), your audio source and your line-in player.

## Updating and removing

- **Update the app:** Settings > Apps > Vinyl ID > Update. **Update the integration:** HACS > Vinyl ID > Update, then restart Home Assistant.
- **Your library** lives in the app's data. It is included in Home Assistant backups of the app, and uninstalling the app deletes it.
- **To remove everything:** delete the Vinyl ID integration, remove it in HACS, uninstall the app, then delete the Vinyl ID device under MQTT if you have one.

## License

The code is [MIT](LICENSE). The Vinyl ID logo and icons (everything in `assets/` and `custom_components/vinyl_id/brand/`, plus `app/icon.png`, `app/logo.png` and `app/vinyl_id/ui/logo.svg`) are © Goobis, all rights reserved. They are not covered by the MIT license, so please don't reuse them without permission. The bundled Google Sans font is under the SIL Open Font License (`app/vinyl_id/ui/fonts/OFL.txt`).

---

<p align="center">
  <a href="LICENSE">MIT</a> · <a href="https://ko-fi.com/goobis2dmx">Support on Ko-fi</a><br><br>
  Vinyl ID v0.14.1 by Goobis<br>
  AI was used to help develop this application
</p>
