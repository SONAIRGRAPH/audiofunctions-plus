import React, { useState, useEffect, useRef } from "react";
import { Description, Dialog, DialogPanel, DialogTitle } from "@headlessui/react";
import { useGraphContext } from "../../../context/GraphContext";
import { updateLandmarkWithValidation, validateLandmarkCoordinates, removeLandmarkWithValidation } from "../../../utils/graphObjectOperations";
import { useMixer } from "../../../context/MixerContext";
import { MIXER_CHANNELS } from "../../../audio/mixerBus";
import { focusFirstInvalid, useEscapeToCancel, useStatusMessage, useCloseFeedback } from "./dialogHooks";
import { NUMBERED_HOTKEYS } from "../hotkeys";
import { shortcutGlyphs } from "../command-palette/shortcuts";

/** Accepts a decimal comma as well, since many users type "0,5". */
const parseX = (text) => {
  const normalized = String(text).trim().replace(",", ".");
  return normalized === "" ? NaN : Number(normalized);
};

const formatY = (y) => (typeof y === "number" ? y.toFixed(6) : "");

const MAX_LABEL_LENGTH = 100;

// The digits a landmark can carry, in the order they are offered (1-9, then 0)
const LANDMARK_KEYS = NUMBERED_HOTKEYS["jump-to-landmark"];
const shortcutText = (digit) => shortcutGlyphs(LANDMARK_KEYS.combo(digit));

// A landmark has to sit on the curve, so an x whose y cannot be determined must not be
// saved -- neither with a 0 nor with the y of the previous x.
const Y_UNAVAILABLE = "Could not calculate y for this x. The function may have no value there.";

const validateX = (text) => {
  if (String(text).trim() === "") return ["x cannot be empty"];
  const x = parseX(text);
  if (!Number.isFinite(x)) return ["x must be a number"];
  const validation = validateLandmarkCoordinates(x, 0);
  return validation.valid ? [] : [validation.message];
};

const validateLabel = (text) =>
  text && text.length > MAX_LABEL_LENGTH ? [`Label cannot be longer than ${MAX_LABEL_LENGTH} characters`] : [];

/** Text fields, where Delete edits the text instead of deleting the landmark. */
const isTextField = (element) =>
  element?.tagName === "TEXTAREA" || (element?.tagName === "INPUT" && element.type !== "button");

/**
 * Close behaviour, the same as in the other settings dialogs:
 *   Save button, Enter in a field, click outside  -> keep the changes
 *   Cancel button, Escape                         -> discard them; a new landmark
 *                                                    is removed again
 * Delete (outside the text fields) deletes the landmark after a confirmation.
 */
const EditLandmarkDialog = ({ isOpen, onClose, landmarkData = null }) => {
  const { functionDefinitions, setFunctionDefinitions, evaluateFunctionAt, focusChart } = useGraphContext();
  const notify = useCloseFeedback();
  const [statusMessage, announceStatus] = useStatusMessage();
  const panelRef = useRef(null);
  const functionDefinitionsBackup = useRef(null);

  const appearanceChangedRef = useRef(false); // selection changed, so blur must not play the earcon again
  const appearanceSelectOpenedRef = useRef(false); // the dropdown was actually opened

  // x is the text in the field; y follows it and is null where it cannot be determined
  const [draft, setDraft] = useState({ label: "", x: "", y: null, appearance: "triangle", shortcut: "" });
  // Errors show for a field once it was left or a save was tried, not while typing
  const [touched, setTouched] = useState({});
  const [generalError, setGeneralError] = useState(null);

  const isNewLandmark = Boolean(landmarkData?.backupFunctionDefinitions);

  // Digits not taken by another landmark of this function, read on every render.
  // The current one stays in the list, and so does "None" for a landmark without one.
  const takenShortcuts = new Set(
    (functionDefinitions?.[landmarkData?.functionIndex]?.landmarks || [])
      .filter((_, index) => index !== landmarkData?.landmarkIndex)
      .map((landmark) => landmark.shortcut)
  );
  const shortcutOptions = LANDMARK_KEYS.digits.filter((digit) => !takenShortcuts.has(digit));
  if (draft.shortcut && !shortcutOptions.includes(draft.shortcut)) shortcutOptions.unshift(draft.shortcut);

  /**
   * The y of the function at this x, or `null` when it cannot be determined.
   *
   * Uses the chart's own evaluation, so a landmark lands exactly where the curve is
   * drawn. Callers must not fall back to a 0 or to the y of another x -- a landmark has
   * to sit on the curve.
   */
  const calculateYFromX = (x) => {
    const func = landmarkData && functionDefinitions?.[landmarkData.functionIndex];
    if (!func || !evaluateFunctionAt) return null;
    // undefined means the board is not ready, which is as good as no value here
    return evaluateFunctionAt(func.id, x) ?? null;
  };

  // Open dialogs mute the output (SonificationMuteController); a mixer preview still plays
  const { previewChannel, preparePreviews } = useMixer();
  const playShape = (shape) => {
    previewChannel(MIXER_CHANNELS.sample(`landmark_${shape}`)).catch((error) => {
      console.warn("Failed to play landmark sound:", error);
    });
  };

  // Load the samples now, so the first preview does not wait for the network
  useEffect(() => {
    if (isOpen) preparePreviews();
  }, [isOpen, preparePreviews]);

  // Initialize the draft when the dialog opens
  useEffect(() => {
    if (!isOpen || !landmarkData) return;
    const { landmark, backupFunctionDefinitions } = landmarkData;

    // A new landmark brings the functions from before it was added; Cancel removes it again
    functionDefinitionsBackup.current = backupFunctionDefinitions
      ?? JSON.parse(JSON.stringify(functionDefinitions));

    setDraft({
      label: landmark.label || "",
      x: String(landmark.x),
      y: landmark.y,
      appearance: landmark.shape || "triangle",
      shortcut: landmark.shortcut || "",
    });
    setTouched({});
    setGeneralError(null);
    // Only on opening: later changes to the functions are this dialog's own saving
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, landmarkData]);

  const xErrors = validateX(draft.x);
  const errors = {
    label: validateLabel(draft.label),
    x: xErrors,
    // Only meaningful once x itself is fine
    y: xErrors.length === 0 && draft.y === null ? [Y_UNAVAILABLE] : [],
  };
  const hasErrors = Object.values(errors).some((list) => list.length > 0);

  const closeDialog = () => {
    onClose();
    setTimeout(() => focusChart(), 100);
  };

  const handleXChange = (text) => {
    const x = parseX(text);
    let y = draft.y;
    if (Number.isFinite(x)) {
      // Back on the stored x: keep the stored y. Stored landmarks are rounded to two
      // decimals, and recalculating would swap that for the unrounded value.
      y = x === landmarkData?.landmark?.x ? landmarkData.landmark.y : calculateYFromX(x);
    }
    setDraft((prev) => ({ ...prev, x: text, y }));
  };

  const handleBlur = (field) => {
    setTouched((prev) => ({ ...prev, [field]: true }));
    const messages = field === "x" ? [...errors.x, ...errors.y] : errors[field];
    if (messages.length > 0) {
      announceStatus(`Error in ${field}: ${messages.join(". ")}`);
    }
  };

  const handleAppearanceChange = (value) => {
    setDraft((prev) => ({ ...prev, appearance: value }));
    // Mark that selection changed so blur handler knows not to play again
    appearanceChangedRef.current = true;
    playShape(value);
  };

  // Play the sound when the select gets focus
  const handleAppearanceFocus = () => playShape(draft.appearance);

  // These keys open the dropdown when the select is focused
  const handleAppearanceKeyDown = (e) => {
    if (e.key === ' ' || e.key === 'Enter' || e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      appearanceSelectOpenedRef.current = true;
    }
  };

  // Play earcon when the dropdown collapses -- only if it was actually opened and
  // the selection did not change (that already played it)
  const handleAppearanceBlur = () => {
    if (appearanceSelectOpenedRef.current && !appearanceChangedRef.current) {
      playShape(draft.appearance);
    }
    appearanceChangedRef.current = false;
    appearanceSelectOpenedRef.current = false;
  };

  // Save button, Enter in a field and click outside
  const handleSave = () => {
    if (!landmarkData) return;

    if (hasErrors) {
      // Stay open: show every error and put the user on the first one
      setTouched({ label: true, x: true });
      const [field, messages] = Object.entries(errors).find(([, list]) => list.length > 0);
      announceStatus(`Cannot save. Error in ${field}: ${messages.join(". ")}`);
      // Wait for the error state to render, so aria-invalid is set
      setTimeout(() => focusFirstInvalid(panelRef.current), 0);
      return;
    }

    const { functionIndex, landmarkIndex, landmark } = landmarkData;
    const updates = {
      label: draft.label,
      x: parseX(draft.x),
      y: draft.y,
      shape: draft.appearance,
      earcon: `landmark_${draft.appearance}`,
      // Without a key, the field is left out: an empty one would clash with other empty ones
      ...(draft.shortcut ? { shortcut: draft.shortcut } : {}),
    };

    const result = updateLandmarkWithValidation(functionDefinitions, functionIndex, landmarkIndex, updates);
    if (!result.success) {
      setGeneralError(result.message);
      announceStatus(`Cannot save. ${result.message}`);
      return;
    }

    setFunctionDefinitions(result.definitions);
    functionDefinitionsBackup.current = null;

    if (isNewLandmark) {
      notify(`Landmark added${draft.shortcut ? ` (${shortcutText(draft.shortcut)})` : ''}`, 2000);
    } else if (
      updates.label !== (landmark.label || "")
      || updates.x !== landmark.x
      || updates.shape !== (landmark.shape || "triangle")
      || draft.shortcut !== (landmark.shortcut || "")
    ) {
      notify("Landmark updated", 1500);
    }

    closeDialog();
  };

  // Cancel button and Escape
  const handleCancel = () => {
    if (functionDefinitionsBackup.current !== null) {
      // Removes a new landmark again
      setFunctionDefinitions(functionDefinitionsBackup.current);
    }
    functionDefinitionsBackup.current = null;
    notify(isNewLandmark ? "New landmark discarded" : "Changes discarded", 1500);
    closeDialog();
  };

  const handleDelete = () => {
    if (!landmarkData) return;
    const { functionIndex, landmarkIndex, landmark } = landmarkData;

    const landmarkName = landmark.label || `Landmark at x=${Number(landmark.x).toFixed(2)}`;
    if (!window.confirm(`Are you sure you want to delete "${landmarkName}"? This action cannot be undone.`)) {
      announceStatus('Delete cancelled.');
      return;
    }

    const result = removeLandmarkWithValidation(functionDefinitions, functionIndex, landmarkIndex);
    if (!result.success) {
      setGeneralError(result.message);
      announceStatus(`Cannot delete. ${result.message}`);
      return;
    }

    setFunctionDefinitions(result.definitions);
    functionDefinitionsBackup.current = null;
    notify(`${landmarkName} deleted`, 2000);
    closeDialog();
  };

  // Delete deletes the landmark -- but not while typing, where it deletes a character
  const handlePanelKeyDown = (event) => {
    if (event.key === "Delete" && !isTextField(event.target)) {
      event.preventDefault();
      handleDelete();
    }
  };

  useEscapeToCancel(isOpen, handleCancel);

  if (!landmarkData) {
    return null;
  }

  const showLabelErrors = touched.label ? errors.label : [];
  // The y problem comes from x, so x carries it too: that is where it can be fixed
  const showXErrors = touched.x ? [...errors.x, ...errors.y] : [];
  const showYErrors = touched.x ? errors.y : [];

  return (
    // Click outside saves (onClose), Escape cancels (useEscapeToCancel)
    <Dialog open={isOpen} onClose={handleSave} className="relative">
      <div className="fixed inset-0 bg-overlay" aria-hidden="true" />
      <div className="dialog-container">
        {/* The panel is the form, so Enter in a field saves */}
        <DialogPanel
          as="form"
          ref={panelRef}
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            handleSave();
          }}
          onKeyDown={handlePanelKeyDown}
          className="dialog-panel w-full max-w-lg bg-background rounded-lg shadow-lg"
        >
          <div className="dialog-body">
            <div className="p-6 pb-4">
              <DialogTitle className="text-lg font-bold text-titles">
                {isNewLandmark ? "New Landmark" : "Edit Landmark"}
              </DialogTitle>
              <Description className="text-descriptions">
                The y coordinate is calculated from x and the function. Press Enter to save, Escape to cancel, Delete outside the text fields to delete the landmark.
              </Description>
            </div>

            {/* Live region for status announcements */}
            <div aria-live="polite" aria-atomic="true" className="sr-only" role="status">
              {statusMessage}
            </div>

            <div className="px-6 space-y-4">
              {generalError && (
                <div className="error-message">
                  <span className="error-icon" aria-hidden="true">⚠️</span>
                  {generalError}
                </div>
              )}

              {/* Label */}
              <div className="pt-2">
                <div className={`text-input-outer ${showLabelErrors.length ? 'error-border error-input' : ''}`}>
                  <label htmlFor="landmark-label" className="text-input-label whitespace-nowrap shrink-0">
                    Label:
                  </label>
                  <input
                    id="landmark-label"
                    type="text"
                    autoComplete="off"
                    value={draft.label}
                    onChange={(e) => setDraft((prev) => ({ ...prev, label: e.target.value }))}
                    onBlur={() => handleBlur("label")}
                    className="text-input-inner min-w-0 grow"
                    placeholder="Optional"
                    aria-invalid={showLabelErrors.length ? 'true' : 'false'}
                    aria-describedby={showLabelErrors.length ? "landmark-label-error" : undefined}
                  />
                </div>
                {showLabelErrors.length > 0 && (
                  <FieldError id="landmark-label-error">{showLabelErrors.join(". ")}</FieldError>
                )}
              </div>

              {/* x and y side by side where there is room, else one below the other */}
              <div className="@container">
                <div className="grid grid-cols-1 gap-4 @sm:grid-cols-2">
                  <div>
                    <div className={`text-input-outer ${showXErrors.length ? 'error-border error-input' : ''}`}>
                      <label htmlFor="landmark-x" className="text-input-label whitespace-nowrap shrink-0">
                        x:
                      </label>
                      <input
                        id="landmark-x"
                        type="text"
                        inputMode="decimal"
                        autoComplete="off"
                        value={draft.x}
                        onChange={(e) => handleXChange(e.target.value)}
                        onBlur={() => handleBlur("x")}
                        className="text-input-inner min-w-0 grow"
                        aria-invalid={showXErrors.length ? 'true' : 'false'}
                        aria-describedby={showXErrors.length ? "landmark-x-error" : undefined}
                      />
                    </div>
                    {showXErrors.length > 0 && errors.x.length > 0 && (
                      <FieldError id="landmark-x-error">{showXErrors.join(". ")}</FieldError>
                    )}
                    {/* Only the y problem: shown below y, but x still points to it */}
                    {showXErrors.length > 0 && errors.x.length === 0 && (
                      <span id="landmark-x-error" className="sr-only">{showXErrors.join(". ")}</span>
                    )}
                  </div>

                  <div>
                    {/* Read-only, but reachable with Tab */}
                    <div className="text-input-outer opacity-60">
                      <label htmlFor="landmark-y" className="text-input-label whitespace-nowrap shrink-0">
                        y:
                      </label>
                      <input
                        id="landmark-y"
                        type="text"
                        value={formatY(draft.y)}
                        readOnly
                        className="text-input-inner min-w-0 grow"
                        aria-describedby={showYErrors.length ? "landmark-y-error" : "landmark-y-hint"}
                      />
                    </div>
                    {showYErrors.length > 0 ? (
                      <FieldError id="landmark-y-error">{showYErrors.join(". ")}</FieldError>
                    ) : (
                      <div id="landmark-y-hint" className="text-xs text-descriptions mt-1">
                        Calculated from x
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Appearance */}
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 pb-2">
                <div className="flex-1 min-w-48">
                  <label htmlFor="landmark-appearance" className="block text-sm font-semibold text-titles mb-1">
                    Appearance
                  </label>
                  <p id="landmark-appearance-hint" className="text-xs text-descriptions">
                    How the landmark looks and sounds. Try the options to hear each one.
                  </p>
                </div>
                <div className="text-input-outer pr-1.5 min-w-32">
                  <select
                    id="landmark-appearance"
                    value={draft.appearance}
                    onChange={(e) => handleAppearanceChange(e.target.value)}
                    onFocus={handleAppearanceFocus}
                    onMouseDown={() => { appearanceSelectOpenedRef.current = true; }}
                    onKeyDown={handleAppearanceKeyDown}
                    onBlur={handleAppearanceBlur}
                    className="grow text-input-inner"
                    aria-describedby="landmark-appearance-hint"
                  >
                    <option value="triangle" className="bg-background text-txt">Triangle</option>
                    <option value="square" className="bg-background text-txt">Square</option>
                    <option value="diamond" className="bg-background text-txt">Diamond</option>
                  </select>
                </div>
              </div>

              {/* Shortcut */}
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 pb-2">
                <div className="flex-1 min-w-48">
                  <label htmlFor="landmark-shortcut" className="block text-sm font-semibold text-titles mb-1">
                    Shortcut
                  </label>
                  <p id="landmark-shortcut-hint" className="text-xs text-descriptions">
                    Can be used to jump to this landmark. Only keys not used by another landmark are listed.
                  </p>
                </div>
                <div className="text-input-outer pr-1.5 min-w-32">
                  <select
                    id="landmark-shortcut"
                    value={draft.shortcut}
                    onChange={(e) => setDraft((prev) => ({ ...prev, shortcut: e.target.value }))}
                    className="grow text-input-inner"
                    aria-describedby="landmark-shortcut-hint"
                  >
                    {!draft.shortcut && (
                      <option value="" className="bg-background text-txt">None</option>
                    )}
                    {shortcutOptions.map((digit) => (
                      <option key={digit} value={digit} className="bg-background text-txt">
                        {shortcutText(digit)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          </div>

          {/* Delete on the left, Cancel and Save on the right */}
          <div className="px-6 py-4 flex flex-wrap justify-between items-center gap-2">
            <button
              type="button"
              onClick={handleDelete}
              className="btn-danger"
              title="Delete this landmark permanently"
            >
              Delete
            </button>
            <div className="flex items-center gap-2">
              <button type="button" onClick={handleCancel} className="btn-secondary">
                Cancel
              </button>
              <button type="submit" className="btn-primary">
                Save
              </button>
            </div>
          </div>
        </DialogPanel>
      </div>
    </Dialog>
  );
};

/** Visible error text below a field; the field points to it through aria-describedby. */
const FieldError = ({ id, children }) => (
  <div className="error-message mt-1 text-sm break-words">
    <span className="error-icon" aria-hidden="true">⚠️</span>
    <span id={id}>{children}</span>
  </div>
);

export default EditLandmarkDialog;
