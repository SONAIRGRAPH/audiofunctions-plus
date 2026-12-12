import React, { useEffect, useRef, useState } from "react";
import { Description, Dialog, DialogPanel, DialogTitle } from "@headlessui/react";
import {
  THEMES,
  THEME_MODES,
  themeFamilyOf,
  getThemeMode,
  selectThemeFamily,
  selectThemeMode,
  setTheme,
  getTheme,
} from "../../../utils/theme";
import {
  getPreferenceSnapshot,
  restorePreferenceSnapshot,
} from "../../../utils/prefs";
import { SegmentedOptions, AxisOptions, AxisSelect, PalettePicker } from "./SettingControls";
import { SECTIONS, MODE_LABELS } from "./appearanceAxes";
import { useGraphContext } from "../../../context/GraphContext";
import { useEscapeToCancel, useStatusMessage, useCloseFeedback } from "./dialogHooks";

const themeById = (id) => THEMES.find((theme) => theme.id === id);

/** Theme plus every preference, to tell whether Save changed anything. */
const appearanceState = () => JSON.stringify([getTheme(), getThemeMode(), getPreferenceSnapshot()]);

/**
 * Close behaviour, the same as in the other settings dialogs:
 *   Save button, click outside  -> keep the changes
 *   Cancel button, Escape       -> restore the appearance from opening
 */
const CustomizationDialog = ({ isOpen, onClose }) => {
  const { focusChart } = useGraphContext();
  const notify = useCloseFeedback();
  const snapshotRef = useRef(null);
  const openStateRef = useRef(null);
  const [statusMessage, announceStatus] = useStatusMessage();
  // Preferences live outside React; bumped after every change to re-read them
  const [, setRevision] = useState(0);
  const refresh = () => setRevision((revision) => revision + 1);

  useEffect(() => {
    if (!isOpen) return;
    snapshotRef.current = getPreferenceSnapshot();
    openStateRef.current = appearanceState();
    refresh();
  }, [isOpen]);

  const palette = getTheme();
  const current = themeFamilyOf(palette); // null for a standalone theme
  // While a standalone theme is active this is the last choice, which a
  // family gets again when picked
  const mode = getThemeMode();

  const handleFamily = (family) => {
    selectThemeFamily(family.id);
    refresh();
    announceStatus(`Color palette: ${family.label}`);
  };

  const handleStandalone = (theme) => {
    setTheme(theme.id);
    refresh();
    announceStatus(`Color palette: ${theme.shortLabel}`);
  };

  const handleMode = (value, label) => {
    if (!selectThemeMode(value)) return;
    refresh();
    announceStatus(`Light or dark: ${label}`);
  };

  const handleAxis = (axis, value, label) => {
    axis.pref.set(value);
    refresh();
    announceStatus(`${axis.label}: ${label}`);
  };

  const closeDialog = () => {
    onClose();
    setTimeout(() => focusChart(), 100);
  };

  // Save button and click outside
  const handleSave = () => {
    snapshotRef.current = null;
    if (appearanceState() !== openStateRef.current) notify("Appearance saved", 1500);
    closeDialog();
  };

  // Cancel button and Escape
  const handleCancel = () => {
    if (snapshotRef.current) {
      restorePreferenceSnapshot(snapshotRef.current);
      snapshotRef.current = null;
    }
    notify("Changes discarded", 1500);
    closeDialog();
  };

  useEscapeToCancel(isOpen, handleCancel);

  return (
    // Click outside saves (onClose), Escape cancels (useEscapeToCancel)
    <Dialog open={isOpen} onClose={handleSave} className="relative">
      <div className="fixed inset-0 bg-overlay" aria-hidden="true" />
      <div className="dialog-container">
        <DialogPanel className="dialog-panel w-full max-w-xl bg-background rounded-lg shadow-lg">
          <div className="dialog-body">
            <div className="p-6 pb-4">
              {/* Initial focus sits on the title, not on a control: arrow keys on a
                  radio would switch the palette right away (WAI-ARIA dialog pattern). */}
              <DialogTitle
                className="text-lg font-bold text-titles outline-none"
                tabIndex={-1}
                data-autofocus
              >
                Customize Appearance
              </DialogTitle>
              <Description className="text-descriptions">
                Changes apply immediately. Cancel or Escape restores the previous appearance.
              </Description>
            </div>

            {/* Live region for status announcements */}
            <div aria-live="polite" aria-atomic="true" className="sr-only" role="status">
              {statusMessage}
            </div>

            <div className="px-6 pb-2 space-y-6">
              <section aria-labelledby="customize-colors-title" className="space-y-4">
                <h3 id="customize-colors-title" className="customize-section-title">Colors</h3>
                {/* First, as it applies to every palette below. Disabled rather
                    than hidden for a standalone theme (no variants), so the
                    cards below do not jump when one is picked */}
                <SegmentedOptions
                  name="appearance-mode"
                  legend="Light or dark"
                  hint={
                    current
                      ? "System follows your operating system."
                      : `Not available for ${themeById(palette)?.shortLabel}.`
                  }
                  options={THEME_MODES.map((value) => ({ value, label: MODE_LABELS[value] }))}
                  value={mode}
                  onChange={handleMode}
                  disabled={!current}
                />

                {/* One radio group across both blocks: families and the
                    standalone themes exclude each other */}
                <fieldset aria-describedby="palette-hint">
                  <legend className="customize-legend">Color palette</legend>
                  <p className="customize-hint" id="palette-hint">
                    For the interface and the graph. Settings on "Theme default" follow it.
                  </p>
                  <PalettePicker
                    name="appearance-palette"
                    palette={palette}
                    mode={mode}
                    onFamily={handleFamily}
                    onStandalone={handleStandalone}
                  />
                </fieldset>

              </section>

              {SECTIONS.map((section) => {
                const sectionId = `customize-${section.title.toLowerCase().replace(/[^a-z]+/g, "-")}`;
                return (
                  <section key={section.title} aria-labelledby={sectionId} className="space-y-4">
                    <h3 id={sectionId} className="customize-section-title">{section.title}</h3>
                    {section.axes.map((axis) => {
                      const Control = axis.control === "select" ? AxisSelect : AxisOptions;
                      return (
                        <Control
                          key={axis.pref.key}
                          axis={axis}
                          value={axis.pref.get()}
                          onChange={(value, label) => handleAxis(axis, value, label)}
                        />
                      );
                    })}
                  </section>
                );
              })}
            </div>
          </div>

          <div className="px-6 py-4">
            <div className="flex justify-end items-center gap-2">
              <button type="button" onClick={handleCancel} className="btn-secondary sm:w-auto">
                Cancel
              </button>
              <button type="button" onClick={handleSave} className="btn-primary sm:w-auto">
                Save
              </button>
            </div>
          </div>
        </DialogPanel>
      </div>
    </Dialog>
  );
};

export default CustomizationDialog;
