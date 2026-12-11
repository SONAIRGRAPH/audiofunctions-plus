import React from "react";
import { Check, Play, Volume2, VolumeX } from "lucide-react";
import { RELATIVE_RANGE, gainAt, positionOf } from "../../../audio/fader";
import { THEME_FAMILIES, STANDALONE_THEMES, themeFamilyOf } from "../../../utils/theme";
import { optionsOf } from "./appearanceAxes";

/**
 * Building blocks shared by the settings dialogs (appearance, audio mixer)
 * and the welcome dialog, so they look and behave the same. Styles live in styles/components.css.
 */

/**
 * Segmented radio buttons: styled labels around visually hidden native
 * radios. The selected option is marked by border, weight and a check icon,
 * never by color alone.
 *
 * @param {object} props
 * @param {string} props.name     radio group name, also the id prefix
 * @param {string} props.legend
 * @param {string} [props.hint]
 * @param {{value: string, label: string}[]} props.options
 * @param {string} props.value
 * @param {(value: string, label: string) => void} props.onChange
 * @param {boolean} [props.disabled]  the whole group, e.g. not applicable right now
 */
export const SegmentedOptions = ({ name, legend, hint, options, value, onChange, disabled = false }) => {
  const hintId = hint ? `${name}-hint` : undefined;
  return (
    <fieldset aria-describedby={hintId} disabled={disabled}>
      <legend className="customize-legend">{legend}</legend>
      {hint && <p className="customize-hint" id={hintId}>{hint}</p>}
      <div className="flex flex-wrap gap-2 mt-2">
        {options.map((option) => {
          const checked = value === option.value;
          return (
            <label key={option.value} className="option-segment">
              <input
                type="radio"
                name={name}
                value={option.value}
                checked={checked}
                onChange={() => onChange(option.value, option.label)}
                className="sr-only"
              />
              {checked && <Check className="w-4 h-4 shrink-0" aria-hidden="true" />}
              <span>{option.label}</span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
};

/**
 * One volume strip: label, slider (0–100 %), mute toggle and an optional
 * preview button. `volume` is the mixer's linear gain; the slider shows its
 * position on the fader range (fader.js), so a quiet sound starts low and
 * can be turned up.
 *
 * Mute is shown by aria-pressed, icon and a pressed frame; the dimmed slider
 * is only an extra cue.
 *
 * @param {object} props
 * @param {string} props.id        unique DOM id prefix
 * @param {string} props.label
 * @param {string} [props.hint]
 * @param {number} props.volume    linear gain, 1 = built-in level
 * @param {{baseDb: number, maxDb: number}} [props.range]  fader range
 * @param {boolean} [props.muted]
 * @param {(volume: number) => void} props.onVolume
 * @param {(muted: boolean) => void} [props.onMuted]  no mute button without it
 * @param {() => void} [props.onPreview]
 * @param {boolean} [props.isPreviewing]
 * @param {boolean} [props.prominent]  group strip: larger label
 */
export const VolumeControl = ({
  id,
  label,
  hint,
  volume,
  range = RELATIVE_RANGE,
  muted = false,
  onVolume,
  onMuted,
  onPreview,
  isPreviewing = false,
  prominent = false,
}) => {
  const percent = Math.round(positionOf(volume, range) * 100);
  const sliderId = `${id}-volume`;
  const hintId = hint ? `${id}-hint` : undefined;
  const MuteIcon = muted ? VolumeX : Volume2;

  return (
    <div className="volume-control" data-muted={muted || undefined}>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <div className="flex-1 min-w-40">
          <label
            htmlFor={sliderId}
            className={prominent ? "customize-section-title" : "customize-legend"}
          >
            {label}
          </label>
          {hint && <p className="customize-hint" id={hintId}>{hint}</p>}
        </div>
        <div className="flex items-center gap-2">
          {onPreview && (
            <button
              type="button"
              className="mixer-icon-button"
              onClick={onPreview}
              aria-label={`Preview ${label}`}
              title={`Preview ${label}`}
              data-active={isPreviewing || undefined}
            >
              <Play className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
          {onMuted && (
            <button
              type="button"
              className="mixer-mute-button"
              onClick={() => onMuted(!muted)}
              aria-pressed={muted}
              aria-label={`Mute ${label}`}
            >
              <MuteIcon className="w-4 h-4 shrink-0" aria-hidden="true" />
              {/* Same word in both states, so the visible text stays part of the
                  accessible name; the state is aria-pressed, icon and frame */}
              <span>Mute</span>
            </button>
          )}
        </div>
      </div>
      <div className="mt-1 flex items-center gap-3">
        <input
          id={sliderId}
          type="range"
          min={0}
          max={100}
          step={1}
          value={percent}
          onChange={(event) => onVolume(gainAt(Number(event.target.value) / 100, range))}
          aria-describedby={hintId}
          aria-valuetext={muted ? `${percent} percent, muted` : `${percent} percent`}
          className="volume-slider"
        />
        <span className="volume-value" aria-hidden="true">{percent}%</span>
      </div>
    </div>
  );
};

/**
 * The color palettes as radio cards: one per theme family, in the given
 * light/dark mode, then the standalone themes. One radio group across both.
 *
 * @param {object} props
 * @param {string} props.name     radio group name, also the id prefix
 * @param {string} props.palette  the selected theme id
 * @param {'system'|'light'|'dark'} props.mode
 * @param {(family: object) => void} props.onFamily
 * @param {(theme: object) => void} props.onStandalone
 * @param {boolean} [props.compact]  standalone themes in the same grid, without their own heading
 */
export const PalettePicker = ({ name, palette, mode, onFamily, onStandalone, compact = false }) => {
  const current = themeFamilyOf(palette);
  const standaloneCards = STANDALONE_THEMES.map((theme) => (
    <PaletteCard
      key={theme.id}
      name={name}
      value={theme.id}
      label={theme.shortLabel}
      icon={theme.icon}
      previewIds={[theme.id]}
      checked={palette === theme.id}
      onChange={() => onStandalone(theme)}
    />
  ));
  return (
    <>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-2">
        {THEME_FAMILIES.map((family) => (
          <PaletteCard
            key={family.id}
            name={name}
            value={family.id}
            label={family.label}
            icon={family.icon}
            previewIds={
              mode === "system"
                ? [family.variants.light, family.variants.dark]
                : [family.variants[mode]]
            }
            checked={current?.family.id === family.id}
            onChange={() => onFamily(family)}
          />
        ))}
        {compact && standaloneCards}
      </div>

      {!compact && STANDALONE_THEMES.length > 0 && (
        <>
          <p className="customize-legend mt-4" id={`${name}-other-label`}>Special palettes</p>
          <p className="customize-hint">For specific visual needs, without light or dark variant.</p>
          <div className="grid grid-cols-3 gap-2 mt-2" role="group" aria-labelledby={`${name}-other-label`}>
            {standaloneCards}
          </div>
        </>
      )}
    </>
  );
};

/**
 * A palette (theme family or standalone theme) as a radio card with small
 * previews. Each preview carries its own data-theme, so theme.css colors it
 * with that theme's tokens; a family on "System" shows light and dark.
 */
const PaletteCard = ({ name, value, label, icon, previewIds, checked, onChange }) => {
  const Icon = icon;
  return (
    <label className="option-card">
      <input
        type="radio"
        name={name}
        value={value}
        checked={checked}
        onChange={onChange}
        className="sr-only"
      />
      <span className="flex gap-1" aria-hidden="true">
        {previewIds.map((id) => (
          <ThemePreview key={id} themeId={id} />
        ))}
      </span>
      <span className="flex items-center gap-2 text-sm">
        <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span className="flex-1">{label}</span>
        {checked && <Check className="w-4 h-4 shrink-0" aria-hidden="true" />}
      </span>
    </label>
  );
};

const ThemePreview = ({ themeId }) => (
  <span className="theme-preview" data-theme={themeId} aria-hidden="true">
    <svg viewBox="0 0 80 32" preserveAspectRatio="xMidYMid slice">
      <path className="theme-preview-grid" d="M0 16 H80 M20 0 V32 M40 0 V32 M60 0 V32" />
      <path className="theme-preview-curve" d="M0 24 C 16 24, 24 6, 40 8 S 64 26, 80 10" />
      <circle className="theme-preview-cursor" cx="40" cy="8" r="3.5" />
    </svg>
  </span>
);

/** One axis as a group of segmented radio buttons. */
export const AxisOptions = ({ axis, value, onChange }) => (
  <SegmentedOptions
    name={`appearance-${axis.pref.key}`}
    legend={axis.label}
    hint={axis.description}
    options={optionsOf(axis)}
    value={value}
    onChange={onChange}
  />
);

/**
 * One axis as a native dropdown -- the most robust control for screen readers
 * and keyboards. Same markup as the dropdowns in the other dialogs.
 */
export const AxisSelect = ({ axis, value, onChange }) => {
  const selectId = `appearance-${axis.pref.key}`;
  const hintId = `${selectId}-hint`;
  const options = optionsOf(axis);
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex-1 min-w-48">
          <label htmlFor={selectId} className="customize-legend">{axis.label}</label>
          <p className="customize-hint" id={hintId}>{axis.description}</p>
        </div>
        <div className="text-input-outer pr-1.5 min-w-52">
          <select
            id={selectId}
            value={value}
            onChange={(e) => {
              const option = options.find((o) => o.value === e.target.value);
              onChange(option.value, option.label);
            }}
            className="grow text-input-inner"
            aria-describedby={hintId}
          >
            {options.map((option) => (
              <option key={option.value} value={option.value} className="bg-background text-txt">
                {option.label}
              </option>
            ))}
          </select>
        </div>
      </div>
      {axis.previewFont && (
        // Decorative: the dropdown already names the font
        <p className="font-sample" style={{ fontFamily: axis.previewFont(value) }} aria-hidden="true">
          f(x) = 2x² + 1 · 0O 1lI
        </p>
      )}
    </div>
  );
};
