# Mixer UI guide (internal)

Internal developer guide for building a mixer panel. Not part of the published docs site.

You do **not** need Tone.js or audio-engine knowledge. Use the React hook `useMixer()`; the audio graph updates by itself.

Related files:

- React API: [`MixerContext.jsx`](./MixerContext.jsx)
- Mute controller: [`SonificationMuteController.jsx`](./SonificationMuteController.jsx)
- Audio engine (do not import from UI): [`../audio/mixerBus.js`](../audio/mixerBus.js)
- Provider is already wrapped in [`../App.jsx`](../App.jsx)

The user-facing panel is [`../components/ui/dialogs/MixerDialog.jsx`](../components/ui/dialogs/MixerDialog.jsx), opened from the command palette (Customization → Audio Mixer).

---

## Catalog, saving and preview

- **Catalog** — [`../audio/mixerCatalog.js`](../audio/mixerCatalog.js) lists every channel that is not a function tone (tick, pink noise, all `sample:*`) with a readable label, description and built-in level. `MixerProvider` creates their state on start (`mixerBus.presetChannel`), so they show up in the dialog and saved levels apply before a sound has played once. New earcon? Add it to the catalog.
- **Overall volume** — `master.volume` / `setMasterVolume(gain)` scales all three groups at once (folded into each group gain). It has no mute; on/off stays with **P**.
- **Volumes and sliders** — every volume is a linear gain relative to the source's built-in level: `1` = as designed, `0` = silent, above `1` = boost. The dialog sliders are linear in dB ([`../audio/fader.js`](../audio/fader.js)): catalog sounds start at their built-in level (`baseDb` in the catalog, e.g. pink noise −36 dB → 40 %) and reach 0 dB at the top; groups, overall volume and function tones start at 83 % with +12 dB headroom. A limiter before the speakers (GraphSonification) catches clipping from boosts.
- **Saving** — [`../audio/mixerSettings.js`](../audio/mixerSettings.js). One JSON value in localStorage under `audioMixer`: overall volume, group levels, catalog channel levels, `audioModality`, `audioIdleTimeoutSec`, `clarinetOctave`. Loaded on start, saved 300 ms after every change and on `pagehide`. `instrument:*` channels are never saved — their ids mean something else in every graph.
- **Snapshot** — `getSettingsSnapshot()` / `restoreSettingsSnapshot()` / `resetToDefaults()` back Cancel and Reset in the dialog.
- **Built-in levels** — `baseDb` in the catalog is the only place an earcon's, the tick's or the pink noise's loudness is set. `audioSampleManager.playSample()` takes no volume; it always uses the catalog level. To make a sound louder by design, change it there.
- **Preview** — `previewChannel(channelId)` plays a short sample of any channel with `channel.previewable`. Engines register previews via `mixerBus.registerPreview`: `audioSampleManager` for every catalog sample, `GraphSonification` for tick, pink noise and every function (one 0.8 s tone with the function's instrument, mid-range pitch; inactive functions get a temporary instrument). The output opens for ~1.5 s even while a dialog is open or audio is off, and every other channel stays silent meanwhile (`mixerBus.setPreviewSolo(channelId)`).

---

## Mental model

Treat the mixer like a volume desk with folders:

1. **Sources** make sound (function tones, earcons, pink noise).
2. Each source plugs into a **channel** (one fader + mute).
3. Channels sit in a **group** (Instruments / Earcons / Noise).
4. Groups go to a shared **master output**. Master mute is part of `useMixer()` (`isAudioEnabled`, `isOutputOpen`, `audioModality`).

```
source  →  channel fader  →  group fader  →  master (P / AUTO idle / overlays)  →  speakers
```

Everyday analogy:

- **Group** = “all guitars” / “all vocals” / “all FX”
- **Channel** = “Guitar 1”, “Guitar 2”, “snare click”, “applause sample”

Muting the **Instruments** group silences every function tone. Muting only `instrument:f1` leaves Function 2 playing.

---

## Audio modality (AUTO / MANUAL)

The mixer also owns how the **whole** sonification is armed and muted. The two modalities are mutually exclusive; default is **AUTO**.

```js
import { useMixer, AUDIO_MODALITIES } from "../context/MixerContext";

const { audioModality, setAudioModality, AUDIO_MODALITIES } = useMixer();

setAudioModality(AUDIO_MODALITIES.AUTO);    // default
setAudioModality(AUDIO_MODALITIES.MANUAL);
// also accepts "auto" / "manual" (any case)
```

| | AUTO (default) | MANUAL |
|---|---|---|
| On page load | Sonification is off. Cursor can move with no sound. | Same: off until **P**. |
| First enable | First cursor-move key (←/→, J/L, **B**, Space) arms audio as if **P** was pressed. Only once per page load. | Only **P** / header / skip link. |
| After that | **P** (and header) toggle on/off. | Same as today. |
| Idle | After `audioIdleTimeoutSec` seconds without keyboard/pointer activity (default **4**, slider **2–10**), master mutes (clarinet no longer drones). Fade-out starts 0.5s before that so the stop is gradual. Activity unmutes without needing **P**. Batch / held-arrow playback is not treated as idle. | Sound stays on until **P**. |
| Overlays | Command palette and dialogs still mute while open. | Same. |

`isAudioEnabled` is the user’s mute/unmute choice — drive the speaker icon from this. AUTO idle mute is temporary and does not change `isAudioEnabled` or the icon; chart activity resumes sound. `isOutputOpen` is whether sound actually reaches the speakers.

---

## Clarinet octave (continuous sonification)

The mixer also owns the **clarinet pitch range**. Default maps the visible y axis to 100–1000 Hz. Hearing-impaired users can drop the whole range by one or two octaves (each octave down **halves** every frequency). Guitar / discrete pitch classes are not affected.

```js
import { useMixer, CLARINET_OCTAVES } from "../context/MixerContext";

const { clarinetOctave, setClarinetOctave, CLARINET_OCTAVES, CLARINET_OCTAVE_LABELS } = useMixer();

setClarinetOctave(CLARINET_OCTAVES.DEFAULT); // 100–1000 Hz
setClarinetOctave(CLARINET_OCTAVES.DOWN_1);  // 50–500 Hz
setClarinetOctave(CLARINET_OCTAVES.DOWN_2);  // 25–250 Hz
```

| Value | Shift | Frequency range |
|---|---|---|
| `default` | 0 | 100–1000 Hz (current) |
| `down1` | −1 octave | 50–500 Hz |
| `down2` | −2 octaves | 25–250 Hz |

The three values are mutually exclusive. Default is **DEFAULT**.

Related files:

- Mute policy: [`SonificationMuteController.jsx`](./SonificationMuteController.jsx)
- Idle window: `audioIdleTimeoutSec` (default 4s, range 2–10) in [`MixerContext.jsx`](./MixerContext.jsx). The fade itself stays `AUDIO_IDLE_FADE_DURATION_MS` (500ms) at the end of that window. Bounds announcements still use the shorter `USER_IDLE_DELAY_MS` in [`../utils/boundsAnnouncement.js`](../utils/boundsAnnouncement.js).

---

## Groups vs channels

| | Group | Channel |
|---|---|---|
| What it is | A category of sound | One specific source |
| How many | Fixed: **3** | Dynamic: created when something starts making sound |
| Controls | All sounds of that type at once | Only that one source |
| Example | “Turn all instruments down” | “Mute Function 1 only” |

### The three groups

| Group id (`MIXER_GROUPS`) | Label | What it controls |
|---|---|---|
| `instruments` | Instruments | Musical tones of the plotted functions |
| `earcons` | Earcons | Short cues (borders, landmarks, ticks, notifications) |
| `noise` | Noise | Pink noise when y is negative |

Groups always exist from app start. Build three group faders first; add a channel list later.

### Channel examples

**Under Instruments**

- `instrument:f1` — tone for function id `f1`
- `instrument:f2` — tone for function `f2`
- One channel per function that has an instrument

**Under Earcons**

- `tick` — grid tick while Shift+moving
- `sample:chart_border` — hit left/right chart edge
- `sample:chart_border_start` — batch playback leaving the start edge
- `sample:no_y` — function leaves visible y range
- `sample:y_exit_top` — a step leaves the visible graph through the top edge
- `sample:y_exit_bottom` — a step leaves the visible graph through the bottom edge
- `sample:y_enter_top` — a step re-enters the visible graph through the top edge
- `sample:y_enter_bottom` — a step re-enters the visible graph through the bottom edge
- `sample:y_axis_intersection` — crossing x = 0
- `sample:notification` — point of interest while stepping
- `sample:deny` — invalid zoom/bounds
- `sample:wasd_keypress` — W/A/S/D pan of the visible chart
- `sample:zoomin` — zoom in (Z)
- `sample:zoomout` — zoom out (Shift+Z)
- `sample:landmark_triangle` / `landmark_square` / `landmark_diamond`

**Under Noise**

- `pinkNoise` — currently the only noise channel (muting the group or this channel is the same in practice)

---

## How channels are named

Use `id` for controls and `label` for display.

| Kind | Id pattern | Example |
|---|---|---|
| Instrument | `instrument:<functionId>` | `instrument:f1` |
| Sample earcon | `sample:<sampleName>` | `sample:chart_border` |
| Tick | `tick` | `tick` |
| Pink noise | `pinkNoise` | `pinkNoise` |

Helpers on `MIXER_CHANNELS`:

```js
MIXER_CHANNELS.tick                         // "tick"
MIXER_CHANNELS.pinkNoise                    // "pinkNoise"
MIXER_CHANNELS.instrument("f1")             // "instrument:f1"
MIXER_CHANNELS.sample("chart_border")       // "sample:chart_border"
```

### Labels today

| Channel id | Label |
|---|---|
| `instrument:f1` | Function name, else instrument name, else `"Instrument f1"` |
| `tick` | `"Tick"` |
| `pinkNoise` | `"Pink noise"` |
| `sample:*` | Raw sample name (`"chart_border"`, `"landmark_triangle"`, …) |

Sample labels are technical. You may map them to friendlier copy in the UI.

### Channel object shape

```js
{
  id: "instrument:f1",      // pass this to setChannelVolume / setChannelMuted
  label: "Function 1",      // show this to the user
  groupId: "instruments",   // which group section this belongs under
  muted: false,
  volume: 1                 // linear gain (1 = built-in level, 0 = silent, >1 = boost)
}
```

Group objects look the same, except `groupId` is unused/null.

---

## React API: `useMixer()`

Must be used under `MixerProvider` (already wrapping the app in `App.jsx`).

```js
import { useMixer } from "../context/MixerContext";

const {
  mixerState,          // full snapshot { groups, channels }
  groups,              // same as mixerState.groups
  channels,            // same as mixerState.channels
  setGroupVolume,      // (groupId, gain) => void
  setGroupMuted,       // (groupId, true|false) => void
  setChannelVolume,    // (channelId, gain) => void
  setChannelMuted,     // (channelId, true|false) => void
  MIXER_GROUPS,        // { earcons, instruments, noise }
  MIXER_GROUP_LABELS,  // { earcons: "Earcons", ... }
  MIXER_CHANNELS,      // { tick, pinkNoise, sample(name), instrument(id) }
  AUDIO_MODALITIES,    // { AUTO: "auto", MANUAL: "manual" }
  audioModality,       // "auto" | "manual"
  setAudioModality,    // (modality) => void
  audioIdleTimeoutSec, // seconds before AUTO fade-out to mute (2–10, default 4)
  setAudioIdleTimeoutSec, // (seconds) => void
  AUDIO_IDLE_TIMEOUT_MIN_S, // 2
  AUDIO_IDLE_TIMEOUT_MAX_S, // 10
  AUDIO_IDLE_TIMEOUT_STEP_S, // 1
  AUDIO_IDLE_FADE_DURATION_MS, // 500 — fade length, not the slider value
  CLARINET_OCTAVES,    // { DEFAULT: "default", DOWN_1: "down1", DOWN_2: "down2" }
  CLARINET_OCTAVE_LABELS,
  clarinetOctave,      // "default" | "down1" | "down2"
  setClarinetOctave,   // (octave) => void
  isAudioEnabled,      // user's mute/unmute choice — drive the speaker icon from this
  setIsAudioEnabled,   // (bool | fn) => void
  toggleAudio,         // P / header: toggle isAudioEnabled
  isOutputOpen,        // true when sound should actually play
} = useMixer();
```

### Does the UI update automatically?

Yes. `MixerProvider` subscribes to the mixer bus. When groups/channels are created, removed, or have volume/mute changed, `groups` and `channels` update and React re-renders.

---

## Boundaries (what not to do)

1. **Mute/volume only.** Do not start/stop sonification, landmarks, or navigation from the mixer.
2. **Master vs faders.** `setAudioModality` / `setIsAudioEnabled` are the master gate. Mixer faders are per group/channel and do not replace **P**.
3. **Volumes are linear gains**, not dB; `1` is the built-in level. Use `gainAt` / `positionOf` from `audio/fader.js` for sliders. Saved values are clamped to each slider's range.
4. **No Tone.js in UI.** Do not import `mixerBus` or create Gain nodes. Call the setters.
5. **Channels come and go.** Prefer group controls for a first UI. Key lists on `ch.id`, not array index.
6. **Mute/volume can survive** a temporary audio rebuild. A channel may disappear from the live graph and reappear later with the same settings.
7. **Modalities are exclusive.** There is one `audioModality` value, never AUTO and MANUAL at once.

---

## Code examples

### 1. Three group faders (recommended first UI)

```jsx
import { useMixer } from "../context/MixerContext";

export function MixerGroups() {
  const {
    groups,
    setGroupVolume,
    setGroupMuted,
    MIXER_GROUPS,
    MIXER_GROUP_LABELS,
  } = useMixer();

  return (
    <section>
      <h2>Mixer</h2>
      {Object.values(MIXER_GROUPS).map((groupId) => {
        const group = groups[groupId];

        return (
          <div key={groupId}>
            <label>{MIXER_GROUP_LABELS[groupId]}</label>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={group.volume}
              onChange={(e) =>
                setGroupVolume(groupId, Number(e.target.value))
              }
              aria-label={`${MIXER_GROUP_LABELS[groupId]} volume`}
            />
            <span>{Math.round(group.volume * 100)}%</span>
            <button
              type="button"
              onClick={() => setGroupMuted(groupId, !group.muted)}
              aria-pressed={group.muted}
            >
              {group.muted ? "Unmute" : "Mute"}
            </button>
          </div>
        );
      })}
    </section>
  );
}
```

### 2. Dynamic channel list under each group

```jsx
import { useMixer } from "../context/MixerContext";

export function MixerChannels() {
  const {
    channels,
    setChannelVolume,
    setChannelMuted,
    MIXER_GROUPS,
    MIXER_GROUP_LABELS,
  } = useMixer();

  const byGroup = Object.values(channels).reduce((acc, ch) => {
    (acc[ch.groupId] ??= []).push(ch);
    return acc;
  }, {});

  return (
    <>
      {Object.values(MIXER_GROUPS).map((groupId) => (
        <section key={groupId}>
          <h3>{MIXER_GROUP_LABELS[groupId]}</h3>
          {(byGroup[groupId] ?? []).map((ch) => (
            <div key={ch.id}>
              <span title={ch.id}>{ch.label}</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={ch.volume}
                onChange={(e) =>
                  setChannelVolume(ch.id, Number(e.target.value))
                }
                aria-label={`${ch.label} volume`}
              />
              <button
                type="button"
                onClick={() => setChannelMuted(ch.id, !ch.muted)}
              >
                {ch.muted ? "Unmute" : "Mute"}
              </button>
            </div>
          ))}
          {(byGroup[groupId] ?? []).length === 0 && (
            <p>No channels yet</p>
          )}
        </section>
      ))}
    </>
  );
}
```

### 3. Look up a known channel by convention

Channels may not exist until sonification has created them. Check before controlling.

```jsx
import { useMixer } from "../context/MixerContext";

export function KnownChannelButtons() {
  const {
    channels,
    setChannelVolume,
    setChannelMuted,
    setGroupVolume,
    MIXER_GROUPS,
    MIXER_CHANNELS,
  } = useMixer();

  const tick = channels[MIXER_CHANNELS.tick];
  const f1 = channels[MIXER_CHANNELS.instrument("f1")];
  const border = channels[MIXER_CHANNELS.sample("chart_border")];

  return (
    <div>
      <button
        type="button"
        disabled={!tick}
        onClick={() => setChannelVolume(MIXER_CHANNELS.tick, 0.5)}
      >
        Tick → 50%
      </button>

      <button
        type="button"
        disabled={!f1}
        onClick={() =>
          setChannelVolume(MIXER_CHANNELS.instrument("f1"), 0.8)
        }
      >
        Function 1 → 80%
      </button>

      <button
        type="button"
        disabled={!border}
        onClick={() =>
          setChannelMuted(MIXER_CHANNELS.sample("chart_border"), true)
        }
      >
        Mute chart border
      </button>

      <button
        type="button"
        onClick={() => setGroupVolume(MIXER_GROUPS.earcons, 0.3)}
      >
        Earcons group → 30%
      </button>
    </div>
  );
}
```

### 4. Optional prettier labels for `sample:*` channels

```js
const SAMPLE_LABELS = {
  chart_border: "Chart border",
  chart_border_start: "Chart border start",
  no_y: "No Y value",
  y_exit_top: "Left view (top)",
  y_exit_bottom: "Left view (bottom)",
  y_enter_top: "Entered view (top)",
  y_enter_bottom: "Entered view (bottom)",
  y_axis_intersection: "Y-axis intersection",
  notification: "Notification",
  deny: "Denied",
  wasd_keypress: "WASD pan",
  zoomin: "Zoom in",
  zoomout: "Zoom out",
  landmark_triangle: "Landmark (triangle)",
  landmark_square: "Landmark (square)",
  landmark_diamond: "Landmark (diamond)",
};

function displayLabel(channel) {
  if (channel.id.startsWith("sample:")) {
    const name = channel.id.slice("sample:".length);
    return SAMPLE_LABELS[name] ?? channel.label;
  }
  return channel.label;
}
```

### 5. AUTO / MANUAL modality toggle

```jsx
import { useMixer } from "../context/MixerContext";

export function MixerModality() {
  const { audioModality, setAudioModality, AUDIO_MODALITIES } = useMixer();

  return (
    <fieldset>
      <legend>Audio modality</legend>
      <label>
        <input
          type="radio"
          name="audio-modality"
          checked={audioModality === AUDIO_MODALITIES.AUTO}
          onChange={() => setAudioModality(AUDIO_MODALITIES.AUTO)}
        />
        Auto
      </label>
      <label>
        <input
          type="radio"
          name="audio-modality"
          checked={audioModality === AUDIO_MODALITIES.MANUAL}
          onChange={() => setAudioModality(AUDIO_MODALITIES.MANUAL)}
        />
        Manual
      </label>
    </fieldset>
  );
}
```

### 6. AUTO idle timeout (slider)

Only applies in **AUTO**. The value is how many seconds of inactivity pass before sonification fades out and mutes. Default is 4. The fade itself is always the last 0.5s of that window (at 4s, fade starts at 3.5s and mute lands at 4s; at 10s, fade starts at 9.5s).

```jsx
import { useMixer } from "../context/MixerContext";

export function MixerIdleTimeout() {
  const {
    audioIdleTimeoutSec,
    setAudioIdleTimeoutSec,
    AUDIO_IDLE_TIMEOUT_MIN_S,
    AUDIO_IDLE_TIMEOUT_MAX_S,
    AUDIO_IDLE_TIMEOUT_STEP_S,
  } = useMixer();

  return (
    <label>
      Auto mute after {audioIdleTimeoutSec}s
      <input
        type="range"
        min={AUDIO_IDLE_TIMEOUT_MIN_S}
        max={AUDIO_IDLE_TIMEOUT_MAX_S}
        step={AUDIO_IDLE_TIMEOUT_STEP_S}
        value={audioIdleTimeoutSec}
        onChange={(e) => setAudioIdleTimeoutSec(Number(e.target.value))}
        aria-valuetext={`${audioIdleTimeoutSec} seconds`}
      />
    </label>
  );
}
```

Values outside 2–10 are clamped. Non-numbers are ignored. Changing the slider restarts the current idle window.

### 7. Clarinet octave (continuous range)

```jsx
import { useMixer } from "../context/MixerContext";

export function MixerClarinetOctave() {
  const {
    clarinetOctave,
    setClarinetOctave,
    CLARINET_OCTAVES,
    CLARINET_OCTAVE_LABELS,
  } = useMixer();

  return (
    <fieldset>
      <legend>Clarinet octave</legend>
      {Object.values(CLARINET_OCTAVES).map((octave) => (
        <label key={octave}>
          <input
            type="radio"
            name="clarinet-octave"
            checked={clarinetOctave === octave}
            onChange={() => setClarinetOctave(octave)}
          />
          {CLARINET_OCTAVE_LABELS[octave]}
        </label>
      ))}
    </fieldset>
  );
}
```

---

## How to test without a finished panel

1. Enable audio with **P**.
2. Explore the chart so instruments (and maybe ticks/noise) are sounding.
3. Temporarily render one of the examples above, or call setters from a button:
   - `setGroupVolume(MIXER_GROUPS.instruments, 0.2)` — function tones get quieter
   - `setGroupMuted(MIXER_GROUPS.earcons, true)` — landmarks/borders/ticks silent
   - `setChannelMuted(MIXER_CHANNELS.pinkNoise, true)` — no pink noise
4. Confirm **P** still mutes everything regardless of mixer faders.
5. Confirm AUTO (default): leave the clarinet ringing, wait ~3.5s for a fade then mute at 4s; move again and it returns. `setAudioIdleTimeoutSec(10)` should fade at 9.5s and mute at 10s. First ←/→ or **B** after a reload should arm audio without **P**.
6. Confirm MANUAL: `setAudioModality(AUDIO_MODALITIES.MANUAL)` — idle no longer ducks, and cursor keys do not auto-enable.
7. Confirm clarinet octave: with continuous sonification, `setClarinetOctave(CLARINET_OCTAVES.DOWN_2)` drops the whole y-mapped range two octaves; guitar notes stay the same.
