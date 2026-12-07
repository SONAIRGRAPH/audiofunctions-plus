import React, { useState, useEffect, useRef } from "react";
import { Description, Dialog, DialogPanel, DialogTitle } from "@headlessui/react";
import { Delete } from "lucide-react";
import { useGraphContext } from "../../../context/GraphContext";
import { useInfoToast } from "../../../context/InfoToastContext";
import { useAnnouncement } from "../../../context/AnnouncementContext";
import {
  getFunctionCount,
  nextFunctionName,
  getFunctionDefN,
  getFunctionTypeN,
  addFunction,
  removeFunctionN,
  updateFunctionN,
  isFunctionActiveN,
} from "../../../utils/graphObjectOperations";
import { isAssignment } from "../../../utils/parse.js";
import { useEscapeToCancel, focusFirstInvalid, useStatusMessage } from "./dialogUtils";

/** "x^2" -> "f(x) = x^2"; a definition that already assigns stays as it is. */
const withAssignment = (expression) =>
  isAssignment(expression) ? expression : "f(x) = " + expression;

/**
 * Every function in assignment form, without touching the objects passed in:
 * they may be the backup that Cancel restores.
 */
const withAssignments = (definitions) =>
  definitions.map((func) => {
    if (typeof func.functionDef === "string") {
      return { ...func, functionDef: withAssignment(func.functionDef) };
    }
    if (Array.isArray(func.functionDef)) {
      return {
        ...func,
        functionDef: func.functionDef.map(([expression, condition]) => [withAssignment(expression), condition]),
      };
    }
    return func;
  });

/** A definition without any whitespace, so "x+1" and "x + 1" count as the same. */
const normalizeDefinition = (def) => {
  if (typeof def === "string") return def.replace(/\s/g, "");
  if (Array.isArray(def)) {
    return def.map(([func, condition]) => [(func || "").replace(/\s/g, ""), (condition || "").replace(/\s/g, "")]);
  }
  return def;
};

const sameDefinition = (a, b) =>
  JSON.stringify(normalizeDefinition(a)) === JSON.stringify(normalizeDefinition(b));

/**
 * Close behaviour, the same as in the other settings dialogs:
 *   Save button, Enter in a field, click outside  -> keep the changes
 *   Cancel button, Escape                         -> restore the functions from opening
 * In read-only mode there is nothing to keep: every way out just closes.
 *
 * The fields edit the functions directly, so the graph shows them while
 * typing; GraphView checks them and reports problems through inputErrors.
 */
const EditFunctionDialog = ({ isOpen, onClose }) => {
  const { functionDefinitions, setFunctionDefinitions, graphSettings, focusChart, inputErrors, setInputErrors } = useGraphContext();
  const { showInfoToast } = useInfoToast();
  const { announce } = useAnnouncement();
  const functionDefinitionsBackup = useRef(null);
  const panelRef = useRef(null);
  const [statusMessage, announceStatus] = useStatusMessage();
  const [focusAfterAction, setFocusAfterAction] = useState(null);

  const isReadOnly = graphSettings?.restrictionMode === "read-only";
  // Only functions that still exist: a deleted one may leave its entry behind
  const functionsWithErrors = (functionDefinitions || []).filter((func) => inputErrors[func.id]);
  const hasErrors = functionsWithErrors.length > 0;

  // Generate unique ID for new functions
  const generateUniqueId = () => {
    const existingIds = (functionDefinitions || []).map(f => f.id);
    let counter = 1;
    while (existingIds.includes(`f${counter}`)) {
      counter++;
    }
    return `f${counter}`;
  };

  const addFunctionContainer = () => {
    if (isReadOnly) return;

    const newFunction = {
      id: generateUniqueId(),
      functionName: nextFunctionName(functionDefinitions),
      type: "function",
      functionDef: "",  // a string for regular functions
      isActive: true,
      instrument: "clarinet",
      pointOfInterests: [],
      landmarks: []
    };

    // Deactivate all existing functions and add the new active function
    const updatedDefinitions = (functionDefinitions || []).map(func => ({ ...func, isActive: false }));
    setFunctionDefinitions(addFunction(updatedDefinitions, newFunction));

    announceStatus(`New function added. Total functions: ${getFunctionCount(functionDefinitions) + 1}`);
    setFocusAfterAction(`function-${getFunctionCount(functionDefinitions)}`);
  };

  const addPiecewiseFunctionContainer = () => {
    if (isReadOnly) return;

    const newFunction = {
      id: generateUniqueId(),
      functionName: nextFunctionName(functionDefinitions),
      type: "piecewise_function",
      functionDef: [["", ""]],  // an array of [expression, condition] for piecewise functions
      isActive: true,
      instrument: "clarinet",
      pointOfInterests: [],
      landmarks: []
    };

    // Deactivate all existing functions and add the new active function
    const updatedDefinitions = (functionDefinitions || []).map(func => ({ ...func, isActive: false }));
    setFunctionDefinitions(addFunction(updatedDefinitions, newFunction));

    announceStatus(`New piecewise function added. Total functions: ${getFunctionCount(functionDefinitions) + 1}`);
    setFocusAfterAction(`piecewise-function-${getFunctionCount(functionDefinitions)}-part-0-function`);
  };

  const removeContainer = (index) => {
    if (isReadOnly) return;

    const functionType = getFunctionTypeN(functionDefinitions, index) === 'piecewise_function' ? 'piecewise function' : 'function';
    const wasActive = isFunctionActiveN(functionDefinitions, index);

    let updatedDefinitions = removeFunctionN(functionDefinitions, index);

    // If the removed function was active and there are still functions left, activate another one
    if (wasActive && updatedDefinitions.length > 0) {
      // Prefer the function before the deleted one, or the first one if index 0 was deleted
      const targetIndex = Math.min(index > 0 ? index - 1 : 0, updatedDefinitions.length - 1);
      updatedDefinitions = updatedDefinitions.map((func, i) => ({
        ...func,
        isActive: i === targetIndex
      }));
    }

    setFunctionDefinitions(updatedDefinitions);

    announceStatus(`${functionType} ${index + 1} deleted. Remaining functions: ${updatedDefinitions.length}`);

    // Focus the label of the function now in this place, else the one before,
    // else "Add regular function". Not a text field: the screen reader stays in browse mode
    if (updatedDefinitions.length === 0) {
      setFocusAfterAction("add-regular-function");
    } else {
      const target = Math.min(index, updatedDefinitions.length - 1);
      setFocusAfterAction(
        getFunctionTypeN(updatedDefinitions, target) === 'piecewise_function'
          ? `piecewise-function-${target}-label`
          : `function-${target}-label`
      );
    }
  };

  const updateFunctionDef = (index, newFunctionDef) => {
    if (isReadOnly) return;
    // An updater, so it builds on the latest functions (see useActivateOnFocus)
    setFunctionDefinitions((prev) => updateFunctionN(prev, index, { functionDef: newFunctionDef }));
  };

  // Focus management after adding or deleting a function
  useEffect(() => {
    if (focusAfterAction) {
      document.getElementById(focusAfterAction)?.focus();
      setFocusAfterAction(null);
    }
  }, [focusAfterAction, functionDefinitions]);

  useEffect(() => {
    if (!isOpen) return;
    functionDefinitionsBackup.current = functionDefinitions;
    // Show every function in assignment form ("f(x) = ...")
    setFunctionDefinitions(withAssignments(functionDefinitions));
    // Only on opening: later changes are the user's edits
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const closeDialog = () => {
    onClose();
    setTimeout(() => focusChart(), 100);
  };

  // Cancel button and Escape
  const handleCancel = () => {
    if (isReadOnly) {
      closeDialog();
      return;
    }
    if (functionDefinitionsBackup.current !== null) {
      setFunctionDefinitions(functionDefinitionsBackup.current);
    }
    setInputErrors({});
    showInfoToast("Changes discarded", 1500);
    closeDialog();
  };

  // Save button, Enter in a field and click outside
  const handleSave = () => {
    if (isReadOnly) {
      closeDialog();
      return;
    }

    if (hasErrors) {
      // Stay open and focus the first field with an error
      const count = functionsWithErrors.length;
      announceStatus(`Cannot save. ${count === 1 ? "One function has an error" : `${count} functions have errors`}. Fix or cancel.`);
      focusFirstInvalid(panelRef.current);
      return;
    }

    // A function whose definition changed loses its landmarks: they sat on the old curve
    const backup = functionDefinitionsBackup.current || [];
    const clearedFunctions = [];
    const updatedDefinitions = functionDefinitions.map((currentFunc, index) => {
      const backupFunc = backup.find(f => f.id === currentFunc.id);
      if (!backupFunc || sameDefinition(currentFunc.functionDef, backupFunc.functionDef)) {
        return currentFunc;
      }
      if (currentFunc.landmarks?.length > 0) {
        clearedFunctions.push(currentFunc.functionName || `Function ${index + 1}`);
      }
      return { ...currentFunc, landmarks: [] };
    });

    setFunctionDefinitions(withAssignments(updatedDefinitions));

    const changed = updatedDefinitions.length !== backup.length
      || updatedDefinitions.some((func) => {
        const backupFunc = backup.find(f => f.id === func.id);
        return !backupFunc || !sameDefinition(func.functionDef, backupFunc.functionDef);
      });

    // Global live region and toast: the dialog's own region disappears as it closes
    if (clearedFunctions.length > 0) {
      const message = `Landmarks from ${clearedFunctions.join(', ')} removed because the function changed.`;
      announce(message);
      showInfoToast(message, 3000);
    } else if (changed) {
      showInfoToast("Functions saved", 1500);
    }

    closeDialog();
  };

  useEscapeToCancel(isOpen, handleCancel);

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
          className="dialog-panel w-full max-w-lg bg-background rounded-lg shadow-lg"
        >
          <div className="dialog-body">
            <div className="p-6 pb-4">
              <DialogTitle className="text-lg font-bold text-titles">
                {isReadOnly ? "View functions" : "Edit functions"}
              </DialogTitle>
              <Description className="text-descriptions">
                {isReadOnly
                  ? "View the functions in read-only mode. Press Enter or Escape to close."
                  : "Edit active and inactive functions. Press Enter to save, Escape to cancel."}
              </Description>
            </div>

            <div className="px-6">
              {(functionDefinitions || []).length === 0 && (
                <div className="text-center py-8 text-descriptions">
                  {isReadOnly ? "No functions defined." : "No functions defined. Click \"Add regular function\" or \"Add piecewise function\" to create your first function."}
                </div>
              )}
              {(functionDefinitions || []).map((functionDef, index) => {
                const Container = getFunctionTypeN(functionDefinitions, index) === 'piecewise_function'
                  ? PiecewiseFunctionContainer
                  : FunctionContainer;
                return (
                  <Container
                    key={functionDef.id}
                    index={index}
                    value={getFunctionDefN(functionDefinitions, index)}
                    onChange={(newValue) => updateFunctionDef(index, newValue)}
                    onDelete={() => removeContainer(index)}
                    onFieldError={announceStatus}
                    onAnnounce={announceStatus}
                    isReadOnly={isReadOnly}
                  />
                );
              })}
            </div>
          </div>

          <div className="px-6 py-4">
            {!isReadOnly && (
              <div className="flex flex-wrap gap-2 mb-4" role="group" aria-label="Add new functions">
                <button id="add-regular-function" type="button" onClick={addFunctionContainer} className="btn-neutral flex-1">
                  Add regular function
                </button>
                <button type="button" onClick={addPiecewiseFunctionContainer} className="btn-neutral flex-1">
                  Add piecewise function
                </button>
              </div>
            )}
            <div className="flex justify-end items-center gap-2">
              {isReadOnly ? (
                <button type="submit" className="btn-primary sm:w-auto">
                  Close
                </button>
              ) : (
                <>
                  <button type="button" onClick={handleCancel} className="btn-secondary sm:w-auto">
                    Cancel
                  </button>
                  <button type="submit" className="btn-primary sm:w-auto">
                    Save
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Live region for status announcements. Last in the panel: text
              changing above the fields shifts NVDA's browse mode cursor */}
          <div aria-live="polite" aria-atomic="true" className="sr-only" role="status">
            {statusMessage}
          </div>
        </DialogPanel>
      </div>
    </Dialog>
  );
};

// Problems of a piecewise function, per part
const getPartErrors = (inputErrors, functionId) => {
  const errorInfo = inputErrors[functionId];
  if (!errorInfo) return { functionErrors: [], conditionErrors: [] };

  return {
    functionErrors: errorInfo.functionErrors || [],
    conditionErrors: errorInfo.conditionErrors || []
  };
};

// A problem of the whole function
const getGeneralError = (inputErrors, functionId) => inputErrors[functionId]?.generalError || null;

/** Visible error text below a field; the field points to it through aria-describedby. */
const FieldError = ({ id, label, children }) => (
  <div className="error-message mt-1 text-sm break-words">
    <span className="error-icon" aria-hidden="true">⚠️</span>
    <span id={id}>
      {label && <strong>{label}: </strong>}
      {children}
    </span>
  </div>
);

/**
 * Makes this function the active one, so the graph plays what is being edited.
 *
 * An updater, not a value: focus can move in the same commit as an edit (the
 * dialog focuses the next part after removing one), and a value computed
 * from this render's functions would undo that edit.
 */
const useActivateOnFocus = (index, isReadOnly) => {
  const { setFunctionDefinitions } = useGraphContext();
  return () => {
    if (isReadOnly) return;
    setFunctionDefinitions((prev) =>
      prev.every((func, i) => func.isActive === (i === index))
        ? prev
        : prev.map((func, i) => ({ ...func, isActive: i === index }))
    );
  };
};

const FunctionContainer = ({ index, value, onChange, onDelete, onFieldError, isReadOnly }) => {
  const { functionDefinitions, inputErrors } = useGraphContext();
  const handleFocus = useActivateOnFocus(index, isReadOnly);

  const functionId = functionDefinitions[index]?.id;
  const errorMessage = functionId ? getGeneralError(inputErrors, functionId) : null;
  const inputId = `function-${index}`;
  const errorId = `${inputId}-error`;

  return (
    <div
      className={`mb-4 ${isReadOnly ? 'opacity-60' : ''}`}
      role="group"
      aria-labelledby={`${inputId}-label`}
    >
      <label
        id={`${inputId}-label`}
        htmlFor={inputId}
        tabIndex={-1}
        className="block text-sm font-medium text-descriptions outline-none"
      >
        Function {index + 1}
      </label>

      <div className="mt-2 flex items-start gap-2">
        <div className="flex-1 min-w-0">
          <div className={`text-input-outer ${errorMessage ? 'error-border error-input' : ''}`}>
            <input
              id={inputId}
              type="text"
              autoComplete="off"
              placeholder="e.g., x^2 + 2*x - 1"
              value={value}
              onChange={(e) => onChange(e.target.value)}
              onFocus={handleFocus}
              onBlur={() => errorMessage && onFieldError(`Error in Function ${index + 1}: ${errorMessage}`)}
              className="text-input-inner flex-1"
              readOnly={isReadOnly}
              aria-invalid={errorMessage ? 'true' : 'false'}
              aria-describedby={errorMessage ? errorId : undefined}
            />
          </div>
          {errorMessage && <FieldError id={errorId}>{errorMessage}</FieldError>}
        </div>

        {!isReadOnly && (
          <button
            type="button"
            className="btn-neutral flex-shrink-0"
            aria-label={`Delete function ${index + 1}`}
            onClick={onDelete}
          >
            <Delete className="w-4 h-4 text-icon" aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
};

/** The parts as edited in the dialog; a definition is an array of [expression, condition]. */
const toParts = (definition) =>
  definition && Array.isArray(definition)
    ? definition.map(([func, condition]) => ({ function: func || '', condition: condition || '' }))
    : [{ function: '', condition: '' }];

const PiecewiseFunctionContainer = ({ index, value, onChange, onDelete, onFieldError, onAnnounce, isReadOnly }) => {
  const { functionDefinitions, inputErrors } = useGraphContext();
  const handleFocus = useActivateOnFocus(index, isReadOnly);
  const needsUpdateRef = useRef(false);
  const focusPartRef = useRef(null);

  const functionId = functionDefinitions[index]?.id;
  const { functionErrors, conditionErrors } = getPartErrors(inputErrors, functionId);
  const generalError = getGeneralError(inputErrors, functionId);
  const generalErrorId = `piecewise-${index}-general-error`;

  const [parts, setParts] = useState(() => toParts(value));

  // Sync parts with parent value changes
  useEffect(() => {
    if (value && Array.isArray(value)) setParts(toParts(value));
  }, [value]);

  // Update parent when parts change
  useEffect(() => {
    if (needsUpdateRef.current) {
      onChange(parts.map(part => [part.function, part.condition]));
      needsUpdateRef.current = false;
    }
  }, [parts, onChange]);

  const updatePart = (partIndex, field, newValue) => {
    if (isReadOnly) return;
    setParts(prevParts => {
      const newParts = [...prevParts];
      newParts[partIndex] = { ...newParts[partIndex], [field]: newValue };
      needsUpdateRef.current = true;
      return newParts;
    });
  };

  const addPart = () => {
    if (isReadOnly) return;
    setParts(prevParts => {
      needsUpdateRef.current = true;
      return [...prevParts, { function: '', condition: '' }];
    });
    // Into the new expression field, ready to type
    focusPartRef.current = `piecewise-function-${index}-part-${parts.length}-function`;
    onAnnounce(`Part ${parts.length + 1} added to Function ${index + 1}`);
  };

  const removePart = (partIndex) => {
    if (isReadOnly || parts.length <= 1) return;
    setParts(prevParts => {
      needsUpdateRef.current = true;
      return prevParts.filter((_, i) => i !== partIndex);
    });
    // The part now in this place (or the last one) as a whole, not a text field:
    // the screen reader stays in browse mode
    focusPartRef.current = `piecewise-function-${index}-part-${Math.min(partIndex, parts.length - 2)}`;
  };

  // Element id to focus once the parts have rendered
  useEffect(() => {
    if (focusPartRef.current === null) return;
    document.getElementById(focusPartRef.current)?.focus();
    focusPartRef.current = null;
  }, [parts]);

  const renderPart = (part, partIndex) => {
    const partFunctionErrors = functionErrors[partIndex]?.length > 0 ? functionErrors[partIndex].join('. ') : null;
    const partConditionErrors = conditionErrors[partIndex]?.length > 0 ? conditionErrors[partIndex].join('. ') : null;
    const functionInputId = `piecewise-function-${index}-part-${partIndex}-function`;
    const conditionInputId = `piecewise-function-${index}-part-${partIndex}-condition`;
    const functionErrorId = `${functionInputId}-error`;
    const conditionErrorId = `${conditionInputId}-error`;
    // The general error belongs to the whole function; the first part carries it
    const functionDescribedBy = [
      partFunctionErrors && functionErrorId,
      partIndex === 0 && generalError && generalErrorId,
    ].filter(Boolean).join(' ') || undefined;
    const functionInvalid = Boolean(partFunctionErrors || (partIndex === 0 && generalError));
    const announceErrors = (messages) => {
      if (messages) onFieldError(`Error in part ${partIndex + 1} of Function ${index + 1}: ${messages}`);
    };

    return (
      <div
        key={partIndex}
        id={`piecewise-function-${index}-part-${partIndex}`}
        tabIndex={-1}
        className="mb-4 last:mb-0 outline-none"
        role="group"
        aria-label={`Part ${partIndex + 1} of ${parts.length}`}
      >
        {/* Side by side where there is room, else the condition wraps below, indented */}
        <div className="@container">
          <div className="flex flex-col gap-2 @sm:flex-row @sm:items-center @sm:gap-3">
            <div className={`text-input-outer flex-1 min-w-0 ${partFunctionErrors ? 'error-border error-input' : ''}`}>
              <input
                id={functionInputId}
                type="text"
                autoComplete="off"
                value={part.function}
                onChange={(e) => updatePart(partIndex, 'function', e.target.value)}
                onFocus={handleFocus}
                onBlur={() => announceErrors([partFunctionErrors, partIndex === 0 && generalError].filter(Boolean).join('. '))}
                className="text-input-inner w-full grow"
                placeholder="e.g., x^2 + 1"
                aria-label={`Function expression for part ${partIndex + 1}`}
                aria-invalid={functionInvalid ? 'true' : 'false'}
                aria-describedby={functionDescribedBy}
                readOnly={isReadOnly}
              />
            </div>

            <div className="flex items-center gap-3 flex-1 min-w-0 pl-6 @sm:pl-0">
              <div className={`text-input-outer flex-1 min-w-0 ${partConditionErrors ? 'error-border error-input' : ''}`}>
                <div className="text-input-label" aria-hidden="true">
                  if
                </div>
                <input
                  id={conditionInputId}
                  type="text"
                  autoComplete="off"
                  value={part.condition}
                  onChange={(e) => updatePart(partIndex, 'condition', e.target.value)}
                  onFocus={handleFocus}
                  onBlur={() => announceErrors(partConditionErrors)}
                  className="text-input-inner w-full grow"
                  placeholder="e.g., x < 0 or x >= 1"
                  aria-label={`Condition for part ${partIndex + 1}`}
                  aria-invalid={partConditionErrors ? 'true' : 'false'}
                  aria-describedby={partConditionErrors ? conditionErrorId : undefined}
                  readOnly={isReadOnly}
                />
              </div>

              {!isReadOnly && parts.length > 1 && (
                <button
                  type="button"
                  className="btn-neutral"
                  aria-label={`Remove part ${partIndex + 1} of piecewise function ${index + 1}`}
                  onClick={() => removePart(partIndex)}
                >
                  <Delete className="w-4 h-4 text-icon" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        </div>

        {partFunctionErrors && <FieldError id={functionErrorId} label="Function">{partFunctionErrors}</FieldError>}
        {partConditionErrors && <FieldError id={conditionErrorId} label="Condition">{partConditionErrors}</FieldError>}
      </div>
    );
  };

  const hasAnyError = generalError
    || functionErrors.some(e => e && e.length > 0)
    || conditionErrors.some(e => e && e.length > 0);

  return (
    <div
      className={`mb-4 ${isReadOnly ? 'opacity-60' : ''}`}
      role="group"
      aria-labelledby={`piecewise-function-${index}-label`}
    >
      <label
        id={`piecewise-function-${index}-label`}
        htmlFor={`piecewise-function-${index}-part-0-function`}
        tabIndex={-1}
        className="block text-sm font-medium text-descriptions outline-none"
      >
        Function {index + 1} (piecewise)
      </label>

      {/* Bordered container for the parts */}
      <div className={`mt-2 piecewise-box ${hasAnyError ? 'piecewise-box--error' : ''}`}>
        {parts.map((part, partIndex) => renderPart(part, partIndex))}

        {!isReadOnly && (
          <div
            className="flex gap-2 mt-2 pt-3 items-center"
            role="group"
            aria-label={`Piecewise function ${index + 1} controls`}
          >
            <button type="button" onClick={addPart} className="btn-neutral flex-1">
              Add part
            </button>
            <button
              type="button"
              className="btn-neutral"
              aria-label={`Delete piecewise function ${index + 1}`}
              onClick={onDelete}
            >
              <Delete className="w-4 h-4 text-icon" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>

      {generalError && <FieldError id={generalErrorId} label="General error">{generalError}</FieldError>}
    </div>
  );
};

export default EditFunctionDialog;
