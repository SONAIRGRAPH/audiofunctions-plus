import React, { useEffect, useState } from "react";
import { ChevronRight } from "lucide-react";
import { useGraphContext } from "../../../context/GraphContext";
import { focusFirstInvalid } from "./dialogUtils";

/**
 * Settings that travel with an exported or shared graph: the restriction mode
 * and the zoom limits. Shared by the Export and the Share dialog, which only
 * differ in what they do with the result (a file or a link).
 */

const FIELDS = {
  minBoundDifference: { id: "min-bound-diff", label: "Min axis interval", fallback: 0.1 },
  maxBoundDifference: { id: "max-bound-diff", label: "Max axis interval", fallback: 100 },
};
const FIELD_KEYS = Object.keys(FIELDS);

/** Accepts a decimal comma as well, since many users type "0,5". */
const parseValue = (text) => {
  const normalized = String(text).trim().replace(",", ".");
  return normalized === "" ? NaN : Number(normalized);
};

const validateValue = (text) => {
  if (String(text).trim() === "") return ["Value cannot be empty"];
  const value = parseValue(text);
  if (Number.isNaN(value)) return ["Must be a number"];
  if (!Number.isFinite(value)) return ["Value cannot be infinite"];
  if (value <= 0) return ["Value must be greater than 0"];
  return [];
};

/**
 * State, validation and result of the export settings. `isOpen` resets them
 * from graphSettings each time the dialog opens.
 */
export function useExportSettings(isOpen) {
  const { graphBounds, graphSettings, setGraphSettings, functionDefinitions } = useGraphContext();
  const [draft, setDraft] = useState({ minBoundDifference: "", maxBoundDifference: "", restrictionMode: "none" });
  // Errors show for a field once it was left or an export was tried, not while typing
  const [touched, setTouched] = useState({});
  const [advancedOpen, setAdvancedOpen] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setDraft({
      minBoundDifference: String(graphSettings.minBoundDifference || FIELDS.minBoundDifference.fallback),
      maxBoundDifference: String(graphSettings.maxBoundDifference || FIELDS.maxBoundDifference.fallback),
      restrictionMode: graphSettings.restrictionMode || "none",
    });
    setTouched({});
    setAdvancedOpen(false);
    // Only on opening: the dialog edits its own copy
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const errors = Object.fromEntries(FIELD_KEYS.map((key) => [key, validateValue(draft[key])]));
  if (errors.minBoundDifference.length === 0 && errors.maxBoundDifference.length === 0) {
    const minDiff = parseValue(draft.minBoundDifference);
    const maxDiff = parseValue(draft.maxBoundDifference);
    if (minDiff >= maxDiff) {
      errors.minBoundDifference.push("Min axis interval must be less than max axis interval");
    }
    // The current view has to fit the new limits, or the graph opens in a view
    // it is not allowed to have
    if (graphBounds) {
      const xRange = Math.abs(graphBounds.xMax - graphBounds.xMin);
      const yRange = Math.abs(graphBounds.yMax - graphBounds.yMin);
      const view = `current view: x ${xRange.toFixed(2)}, y ${yRange.toFixed(2)}`;
      if (xRange < minDiff || yRange < minDiff) {
        errors.minBoundDifference.push(`The current view is smaller than this (${view})`);
      }
      if (xRange > maxDiff || yRange > maxDiff) {
        errors.maxBoundDifference.push(`The current view is larger than this (${view})`);
      }
    }
  }
  const hasErrors = FIELD_KEYS.some((key) => errors[key].length > 0);

  /**
   * True if the settings can be used. Otherwise shows every error, opens the
   * advanced options they live in, focuses the first invalid field inside
   * `container` and returns the message to announce.
   */
  const check = (container) => {
    if (!hasErrors) return { ok: true };
    setTouched(Object.fromEntries(FIELD_KEYS.map((key) => [key, true])));
    setAdvancedOpen(true);
    // After the advanced options and the error state have rendered
    setTimeout(() => focusFirstInvalid(container), 0);
    const first = FIELD_KEYS.find((key) => errors[key].length > 0);
    return { ok: false, message: `Error in ${FIELDS[first].label}: ${errors[first].join(". ")}` };
  };

  /** The graph as JSON data with these settings; also stores the view and limits in the app. */
  const buildData = () => {
    const defaultView = [graphBounds.xMin, graphBounds.xMax, graphBounds.yMax, graphBounds.yMin];
    const minBoundDifference = parseValue(draft.minBoundDifference);
    const maxBoundDifference = parseValue(draft.maxBoundDifference);

    setGraphSettings((prev) => ({ ...prev, defaultView, minBoundDifference, maxBoundDifference }));

    return {
      functions: functionDefinitions,
      graphSettings: {
        ...graphSettings,
        defaultView,
        minBoundDifference,
        maxBoundDifference,
        restrictionMode: draft.restrictionMode,
      },
    };
  };

  return { draft, setDraft, touched, setTouched, errors, advancedOpen, setAdvancedOpen, check, buildData };
}

/** Downloads `data` as audiofunctions-export.json. Throws if the browser refuses. */
export function downloadJson(data) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "audiofunctions-export.json";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/** Restriction mode and the collapsible zoom limits. */
export function ExportSettingsFields({ settings, describedAs, onFieldError }) {
  const { draft, setDraft, touched, setTouched, errors, advancedOpen, setAdvancedOpen } = settings;

  const handleBlur = (key) => {
    setTouched((prev) => ({ ...prev, [key]: true }));
    if (errors[key].length > 0) {
      onFieldError(`Error in ${FIELDS[key].label}: ${errors[key].join(". ")}`);
    }
  };

  return (
    <>
      {/* Restriction mode */}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex-1 min-w-48">
          <label htmlFor="restriction-mode" className="block text-base font-semibold text-titles mb-1">
            Restriction mode
          </label>
          <p id="restriction-mode-hint" className="text-sm text-descriptions">
            How people can interact with the {describedAs} graph.
          </p>
        </div>
        <div className="text-input-outer pr-1.5 min-w-40">
          <select
            id="restriction-mode"
            value={draft.restrictionMode}
            onChange={(e) => setDraft((prev) => ({ ...prev, restrictionMode: e.target.value }))}
            className="grow text-input-inner"
            aria-describedby="restriction-mode-hint"
          >
            <option value="none" className="bg-background text-txt">None</option>
            <option value="read-only" className="bg-background text-txt">Read Only</option>
            <option value="full-restriction" className="bg-background text-txt">Full Restriction</option>
          </select>
        </div>
      </div>

      {/* Advanced options; controlled, so a failed export can open it */}
      <details
        className="group"
        open={advancedOpen}
        onToggle={(e) => setAdvancedOpen(e.currentTarget.open)}
      >
        <summary className="flex items-center gap-2 w-fit text-base font-semibold text-titles cursor-pointer select-none list-none [&::-webkit-details-marker]:hidden">
          <ChevronRight className="w-4 h-4 transition-transform group-open:rotate-90" aria-hidden="true" />
          Advanced options
        </summary>

        {advancedOpen && (
          <div className="mt-4 pb-2">
            <h4 className="text-sm font-semibold text-titles mb-3">Zoom limits</h4>
            <div className="@container">
              <div className="grid grid-cols-1 gap-4 @md:grid-cols-2">
                {FIELD_KEYS.map((key) => {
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
                          id={id}
                          type="text"
                          inputMode="decimal"
                          autoComplete="off"
                          value={draft[key]}
                          onChange={(e) => setDraft((prev) => ({ ...prev, [key]: e.target.value }))}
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
                })}
              </div>
            </div>
          </div>
        )}
      </details>
    </>
  );
}
