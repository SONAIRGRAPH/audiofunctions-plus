import React, { useEffect, useRef, useState } from "react";
import { Description, Dialog, DialogPanel, DialogTitle } from "@headlessui/react";
import { useGraphContext } from "../../../context/GraphContext";
import { useInfoToast } from "../../../context/InfoToastContext";
import { MIN_SPEED, MIN_STEP_SIZE, nextSpeed, nextStepSize } from "../../../utils/movementSettings";
import { useEscapeToCancel, useStatusMessage } from "./dialogUtils";

/** Accepts a decimal comma as well, since many users type "0,5". */
const parseValue = (text) => {
  const normalized = String(text).trim().replace(",", ".");
  return normalized === "" ? NaN : Number(normalized);
};

/**
 * The two settings. `label` is the visible name and so also the accessible
 * name (WCAG 2.5.3 Label in Name). `next` steps the value with Arrow Up/Down,
 * in the same increments as the hotkeys.
 */
const FIELDS = {
  speed: { id: "speed-input", label: "Speed", min: MIN_SPEED, next: nextSpeed },
  stepSize: { id: "stepsize-input", label: "Step size", min: MIN_STEP_SIZE, next: nextStepSize },
};
const FIELD_KEYS = Object.keys(FIELDS);

const validateValue = (key, text) => {
  const { label, min } = FIELDS[key];
  if (String(text).trim() === "") return [`${label} cannot be empty`];
  const value = parseValue(text);
  if (!Number.isFinite(value)) return [`${label} must be a number`];
  if (value < min) return [`${label} must be at least ${min}`];
  return [];
};

/**
 * Close behaviour, the same as in the other settings dialogs:
 *   Save button, Enter in a field, click outside  -> keep the changes
 *   Cancel button, Escape                         -> restore the values from opening
 *
 * The fields edit a local draft. A valid value applies at once, so it can be
 * tried out; an invalid one never reaches the graph.
 */
const MovementAdjustmentsDialog = ({ isOpen, onClose }) => {
  const { PlayFunction, setPlayFunction, stepSize, setStepSize, focusChart } = useGraphContext();
  const { showInfoToast } = useInfoToast();
  const backup = useRef(null);
  const inputRefs = useRef({});
  const [draft, setDraft] = useState({ speed: "", stepSize: "" });
  // Errors show for a field once it was left or a save was tried, not while typing
  const [touched, setTouched] = useState({});
  const [statusMessage, announceStatus] = useStatusMessage();

  useEffect(() => {
    if (isOpen) {
      backup.current = { speed: PlayFunction.speed, stepSize };
      setDraft({ speed: String(PlayFunction.speed), stepSize: String(stepSize) });
      setTouched({});
    }
    // Only on opening: later changes are this dialog's own preview
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const errors = Object.fromEntries(FIELD_KEYS.map((key) => [key, validateValue(key, draft[key])]));

  const apply = (key, value) => {
    if (key === "speed") {
      setPlayFunction((prev) => ({ ...prev, speed: value }));
    } else {
      setStepSize(value);
    }
  };

  const closeDialog = () => {
    onClose();
    setTimeout(() => focusChart(), 100);
  };

  // Cancel button and Escape
  const handleCancel = () => {
    if (backup.current) {
      FIELD_KEYS.forEach((key) => apply(key, backup.current[key]));
    }
    showInfoToast("Changes discarded", 1500);
    closeDialog();
  };

  // Save button, Enter in a field and click outside
  const handleSave = () => {
    const invalid = FIELD_KEYS.filter((key) => errors[key].length > 0);
    if (invalid.length > 0) {
      // Stay open: show every error and put the user on the first one
      setTouched(Object.fromEntries(FIELD_KEYS.map((key) => [key, true])));
      const first = invalid[0];
      announceStatus(`Cannot save. Error in ${FIELDS[first].label}: ${errors[first].join(". ")}`);
      inputRefs.current[first]?.focus();
      return;
    }

    const changed = !backup.current
      || FIELD_KEYS.some((key) => parseValue(draft[key]) !== backup.current[key]);
    if (changed) showInfoToast("Movement settings updated", 1500);
    closeDialog();
  };

  const handleChange = (key, text) => {
    setDraft((prev) => ({ ...prev, [key]: text }));
    if (validateValue(key, text).length === 0) apply(key, parseValue(text));
  };

  // Arrow Up/Down step the value
  const handleKeyDown = (key, event) => {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    event.preventDefault();
    const current = parseValue(draft[key]);
    const value = FIELDS[key].next(Number.isFinite(current) ? current : FIELDS[key].min, event.key === "ArrowUp" ? 1 : -1);
    handleChange(key, String(value));
  };

  const handleBlur = (key) => {
    setTouched((prev) => ({ ...prev, [key]: true }));
    if (errors[key].length > 0) {
      announceStatus(`Error in ${FIELDS[key].label}: ${errors[key].join(". ")}`);
    }
  };

  const renderInput = (key) => {
    const { id, label } = FIELDS[key];
    const fieldErrors = touched[key] ? errors[key] : [];
    const hasError = fieldErrors.length > 0;

    return (
      <div key={key}>
        <div className={`text-input-outer ${hasError ? "error-border error-input" : ""}`}>
          <label htmlFor={id} className="text-input-label whitespace-nowrap shrink-0">
            {label}:
          </label>
          <input
            ref={(element) => { inputRefs.current[key] = element; }}
            id={id}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            value={draft[key]}
            onChange={(e) => handleChange(key, e.target.value)}
            onKeyDown={(e) => handleKeyDown(key, e)}
            onBlur={() => handleBlur(key)}
            aria-invalid={hasError ? "true" : "false"}
            aria-describedby={hasError ? `${id}-error` : undefined}
            className="text-input-inner min-w-0 flex-1"
          />
        </div>
        {hasError && (
          <div className="error-message mt-1 text-sm break-words">
            <span className="error-icon" aria-hidden="true">⚠️</span>
            <span id={`${id}-error`}>{fieldErrors.join(". ")}</span>
          </div>
        )}
      </div>
    );
  };

  useEscapeToCancel(isOpen, handleCancel);

  return (
    // Click outside saves (onClose), Escape cancels (useEscapeToCancel)
    <Dialog open={isOpen} onClose={handleSave}>
      <div className="fixed inset-0 bg-overlay" aria-hidden="true" />
      <div className="dialog-container">
        <DialogPanel className="dialog-panel w-full max-w-lg bg-background rounded-lg p-6 shadow-lg">
          <DialogTitle className="text-lg font-bold text-titles">
            Movement Adjustments
          </DialogTitle>
          <Description className="text-descriptions">
            Speed sets how fast the cursor moves while playing. Step size sets how far it moves with each step. Arrow Up and Down change a value. Press Enter to save, Escape to cancel.
          </Description>

          {/* Live region for status announcements */}
          <div aria-live="polite" aria-atomic="true" className="sr-only" role="status">
            {statusMessage}
          </div>

          {/* A form, so Enter in any field saves */}
          <form
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              handleSave();
            }}
          >
            <div className="space-y-4 mt-6">
              {FIELD_KEYS.map(renderInput)}
            </div>

            <div className="flex justify-end items-center mt-8 gap-2">
              <button type="button" onClick={handleCancel} className="btn-secondary">
                Cancel
              </button>
              <button type="submit" className="btn-primary">
                Save
              </button>
            </div>
          </form>
        </DialogPanel>
      </div>
    </Dialog>
  );
};

export default MovementAdjustmentsDialog;
