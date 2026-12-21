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
- **Follows an album.** When it recognizes a song, it fetches the album's vinyl track list from MusicBrainz, so it knows the track, the side and where you are in it, flipping to side B on its own. You can also pick the track list that matches your record yourself.
- **Keeps the record connected** after restarts, and plays it direct or in sync with other rooms (see below).

## What you need

- Home Assistant.
- A way to get the record's audio onto your network. The tested way is a line-in player that **Music Assistant** can play from, such as an Apollo CAST: turntable (with a phono preamp) into its Line In. It qualifies if, in Music Assistant, that player's list of sources includes its line-in.
- For that way: the **Music Assistant** app with its **Sendspin** provider on, and the Music Assistant integration.
- **HACS** (or the Marketplace), for the integration.

## Installation

[![Add repository](https://my.home-assistant.io/badges/supervisor_add_addon_repository.svg)](https://my.home-assistant.io/redirect/supervisor_add_addon_repository/?repository_url=https%3A%2F%2Fgithub.com%2Fb2dmx%2Fvinyl-id)

**1. The app**

1. Add the repository with the button above, install **Vinyl ID** and start it. Nothing on its Configuration tab needs changing.
2. In Music Assistant a new speaker appears: **Vinyl ID Listener** (or the name you gave it on the app's Configuration tab). It is silent. It is how the record reaches the app.

**2. The integration**

1. In HACS, add `https://github.com/b2dmx/vinyl-id` as a custom repository of type **Integration**, download **Vinyl ID**, and restart Home Assistant.
2. Settings > Devices & services > Add integration > **Vinyl ID**. It asks two things, both optional:
   - **Your speaker or amp:** what you listen on. The Record Player's volume and power buttons control it.
   - **The player your turntable is plugged into:** your line-in player (the CAST), usually filled in already.

   Vinyl ID finds the rest by itself. It only asks more when it has to: which input of your speaker the record is on, or anything it could not find. Nothing needs to be set up in Music Assistant by hand, and you can change all of it later under Settings > Devices & services > Vinyl ID > Configure.

**3. Play a record**

Open the Vinyl ID page: on the app's page in Home Assistant press **Open Web UI**, and switch on **Show in sidebar** to keep it one click away.

The page shows **Getting started** with three steps and tells you what to do for each: the record player reaches Vinyl ID, Vinyl ID learns your turntable's silence (leave the needle up for half a minute), and the first song is recognized. When all three are done, it goes away.

A song appears within about 10 to 15 seconds, on the page and on the **Record Player**. If Shazam doesn't know it, press **Name this song** and Vinyl ID learns it.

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

Open the Vinyl ID page. You don't have to do anything here: albums, covers and track lists arrive by themselves as you play records. The page is for fixing what came out wrong.

- **Wrong song?** on the playing song corrects it, and Vinyl ID learns the correction.
- **Now spinning** shows the album Vinyl ID is following and where the needle is. If the wrong track is marked, press the arrow on the right one. **Follow an album** picks the album yourself.
- **Track lists** come from MusicBrainz the first time a song of a new album is recognized. Until a second track of that album is heard the list is a guess, so a compilation never shows another album's track. Albums MusicBrainz has no vinyl entry for get no track list and no progress bar.
- **Open an album** to change its name or cover, pick the track list that matches your record (**Change track list**), rename or forget learned songs, or **Remove** it. A box set can have a cover for each LP.
- **Shazam knows a track by another name?** While a record plays on, Vinyl ID goes by the track's place on the album. If it is unsure, the page asks **It's A1, ...** or **It's a different record**: press one and it remembers.
- **Track lengths** are measured as your record plays. Until then the listed length stands in, shown with a ~. You can type one yourself; it is then never replaced.
- **Songs without an album** holds learned songs that Shazam named no album for.
- **Covers of removed albums** are kept for 30 days at the bottom of the page.

## Tips

- **Quiet level:** how loud your turntable is with the needle up. Vinyl ID finds it by itself and raises it if the hum gets louder. It never lowers it by itself, so after making your set-up quieter, open **Sound levels** at the bottom of the page and press the button there (turntable on, needle up). Leave **Quiet level** on the app's Configuration tab empty; a number typed there is used as it is and switches the automatic finding off.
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
  Vinyl ID v0.15.1 by Goobis<br>
  AI was used to help develop this application
</p>
