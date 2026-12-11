import {
  lineWidthPref,
  textSizePref,
  fontPref,
  spacingPref,
  shortcutPositionPref,
  highlightStylePref,
  toastPositionPref,
  getPreset,
} from "../../../utils/prefs";

// Font of the sample line below the font dropdown. Mirrors --af-font in
// styles/theme.css.
const FONT_PREVIEW = {
  auto: "system-ui, sans-serif",
  system: "system-ui, sans-serif",
  inter: '"Inter", system-ui, sans-serif',
  atkinson: '"Atkinson Hyperlegible Next", system-ui, sans-serif',
  lexend: '"Lexend", system-ui, sans-serif',
  andika: '"Andika", system-ui, sans-serif',
  "comic-neue": '"Comic Neue", system-ui, sans-serif',
  opendyslexic: '"OpenDyslexic", system-ui, sans-serif',
};

export const MODE_LABELS = { system: "System", light: "Light", dark: "Dark" };

/** Shown in the appearance dialog and on the first page of the welcome dialog. */
export const FONT_AXIS = {
  pref: fontPref,
  label: "Font",
  description:
    "Atkinson Hyperlegible keeps similar characters apart. Lexend, Andika, Comic Neue and OpenDyslexic suit many readers with dyslexia.",
  options: {
    system: "System",
    inter: "Inter",
    atkinson: "Atkinson Hyperlegible",
    lexend: "Lexend",
    andika: "Andika",
    "comic-neue": "Comic Neue",
    opendyslexic: "OpenDyslexic",
  },
  autoDefault: "system",
  control: "select",
  previewFont: (value) => FONT_PREVIEW[value],
};

export const TEXT_SIZE_AXIS = {
  pref: textSizePref,
  label: "Text size",
  description: "Scales text and spacing, like browser zoom.",
  options: { sm: "Small", normal: "Normal", lg: "Large", xl: "Extra large" },
  autoDefault: "normal",
  control: "select",
};

/**
 * Every adjustable axis below the color palette, grouped into sections.
 * `options` maps each value to its label. `autoDefault` is what 'auto' means
 * when the theme suggests nothing, so the label can name it. `control` picks
 * the widget: a dropdown for long lists, segmented radios (default) for up to
 * four short options.
 *
 * A future per-element line width belongs into the "Lines & text" section.
 */
export const SECTIONS = [
  {
    title: "Reading",
    axes: [
      FONT_AXIS,
      {
        pref: spacingPref,
        label: "Spacing",
        description: "Wider line, letter and word spacing.",
        options: { normal: "Normal", wide: "Wide" },
        autoDefault: "normal",
      },
    ],
  },
  {
    title: "Lines & text",
    axes: [
      {
        pref: lineWidthPref,
        label: "Line width",
        description: "Thickness of curves, axes, grid, focus rings and borders.",
        options: { thin: "Thin", normal: "Normal", thick: "Thick", "x-thick": "Extra thick" },
        autoDefault: "normal",
        control: "select",
      },
      TEXT_SIZE_AXIS,
    ],
  },
  {
    title: "Command palette",
    axes: [
      {
        pref: shortcutPositionPref,
        label: "Shortcut hints",
        description: "Where a command's keyboard shortcut is shown.",
        options: { end: "End of row", inline: "After the command" },
        autoDefault: "end",
      },
      {
        pref: highlightStylePref,
        label: "Active entry",
        description: "How the selected command is marked.",
        options: { fill: "Filled", outline: "Outline" },
        autoDefault: "fill",
      },
    ],
  },
  {
    title: "Info toasts",
    axes: [
      {
        pref: toastPositionPref,
        label: "Position",
        description: "Where short info messages appear.",
        options: { cursor: "Above the cursor", corner: "Top right corner" },
      },
    ],
  },
];

/** "Theme default (Inline)" -- names what 'auto' currently resolves to. */
function autoLabel(axis) {
  const value = getPreset(axis.pref.key) ?? axis.autoDefault;
  return value && axis.options[value] ? `Theme default (${axis.options[value]})` : "Theme default";
}

/** Value -> label for one axis, 'auto' first where the axis offers it. */
export function optionsOf(axis) {
  return axis.pref.values.map((value) => ({
    value,
    label: value === "auto" ? autoLabel(axis) : axis.options[value] ?? value,
  }));
}
