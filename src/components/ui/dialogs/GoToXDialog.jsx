import { useEffect, useRef, useState } from "react";
import { Description, Dialog, DialogPanel, DialogTitle } from "@headlessui/react";
import { useGraphContext } from "../../../context/GraphContext";
import { getActiveFunctions } from "../../../utils/graphObjectOperations";
import { useEscapeToCancel, useStatusMessage, useCloseFeedback } from "./dialogHooks";

/** Accepts a decimal comma as well, since many users type "0,5". */
const parseX = (text) => {
    const normalized = String(text).trim().replace(",", ".");
    return normalized === "" ? NaN : Number(normalized);
};

/** Drops float noise such as 0.30000000000000004. */
const formatX = (value) => String(Number(value.toPrecision(12)));

const validateX = (text) => {
    if (String(text).trim() === '' || String(text).trim() === '-') {
        return ["Value cannot be empty"];
    }
    const value = parseX(text);
    if (isNaN(value)) return ["Must be a valid number"];
    if (!isFinite(value)) return ["Value cannot be infinite"];
    return [];
};

const sameBounds = (a, b) =>
    a.xMin === b.xMin && a.xMax === b.xMax && a.yMin === b.yMin && a.yMax === b.yMax;

/**
 * Close behaviour, the same as in every settings dialog:
 *   Go button, Enter in the field, click outside    -> stay at the new position
 *   Cancel button, Escape                           -> back to cursor and view from opening
 *
 * Every valid value is previewed right away: the cursor moves there and the
 * view is shifted, at the same zoom, so the cursor is in its middle.
 */
const GoToXDialog = ({ isOpen, onClose }) => {
    const {
        graphBounds,
        setGraphBounds,
        cursorCoords,
        updateCursor,
        evaluateFunctionAt,
        functionDefinitions,
        focusChart,
    } = useGraphContext();
    const notify = useCloseFeedback();
    const backupRef = useRef(null);
    const inputRef = useRef(null);
    // Cursor target for after a view change; see the effect on updateCursor
    const pendingXRef = useRef(null);
    const [draft, setDraft] = useState("");
    // The error shows once the field was left or going there was tried, not while typing
    const [touched, setTouched] = useState(false);
    const [statusMessage, announceStatus] = useStatusMessage();

    const currentX = () => {
        const x = Number(cursorCoords?.[0]?.x);
        return Number.isFinite(x) ? x : (graphBounds.xMin + graphBounds.xMax) / 2;
    };

    useEffect(() => {
        if (isOpen) {
            const x = currentX();
            backupRef.current = { bounds: graphBounds, x };
            setDraft(formatX(x));
            setTouched(false);
        }
        // Only on opening: later changes are this dialog's own preview
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isOpen]);

    // A view change rebuilds the board, and updateCursor is replaced by one that
    // clamps to the new bounds. Only that one can place the cursor in the new view.
    useEffect(() => {
        if (pendingXRef.current === null || !updateCursor) return;
        const x = pendingXRef.current;
        pendingXRef.current = null;
        updateCursor(x);
    }, [updateCursor]);

    /** Moves cursor and view; the cursor is placed once the new view is drawn. */
    const moveTo = (x, bounds) => {
        if (sameBounds(bounds, graphBounds)) {
            updateCursor?.(x);
            return;
        }
        pendingXRef.current = x;
        setGraphBounds(bounds);
    };

    /** The current view, shifted so (x, f(x)) is its center. Without a y value, only x moves. */
    const centeredBounds = (x) => {
        const { xMin, xMax, yMin, yMax } = graphBounds;
        const halfWidth = (xMax - xMin) / 2;
        const bounds = { xMin: x - halfWidth, xMax: x + halfWidth, yMin, yMax };

        const [activeFunction] = getActiveFunctions(functionDefinitions);
        const y = activeFunction && evaluateFunctionAt?.(activeFunction.id, x);
        if (typeof y === "number" && Number.isFinite(y)) {
            const halfHeight = (yMax - yMin) / 2;
            bounds.yMin = y - halfHeight;
            bounds.yMax = y + halfHeight;
        }
        return bounds;
    };

    const errors = validateX(draft);
    const hasError = touched && errors.length > 0;

    const closeDialog = () => {
        onClose();
        setTimeout(() => focusChart(), 100);
    };

    // Cancel button and Escape
    const handleCancel = () => {
        const backup = backupRef.current;
        if (backup) moveTo(backup.x, backup.bounds);
        notify("Go to x canceled", 1500);
        closeDialog();
    };

    // Go button, Enter in the field and click outside
    const handleGo = () => {
        if (errors.length > 0) {
            // Stay open: show the error and put the user back into the field
            setTouched(true);
            announceStatus(`Cannot go there. ${errors.join('. ')}`);
            inputRef.current?.focus();
            return;
        }

        const x = parseX(draft);
        if (x !== backupRef.current?.x) notify(`Cursor at x = ${formatX(x)}`, 1500);
        closeDialog();
    };

    const handleChange = (text) => {
        setDraft(text);
        // Live preview, but only with a valid value
        if (validateX(text).length === 0) {
            const x = parseX(text);
            moveTo(x, centeredBounds(x));
        }
    };

    // Arrow Up/Down change the value by 1, as in Set View
    const handleKeyDown = (event) => {
        if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
        event.preventDefault();
        const value = parseX(draft);
        // Nothing to count from in an empty or invalid field
        if (!Number.isFinite(value)) return;
        handleChange(formatX(value + (event.key === 'ArrowUp' ? 1 : -1)));
    };

    const handleBlur = () => {
        setTouched(true);
        if (errors.length > 0) {
            announceStatus(`Error in x: ${errors.join('. ')}`);
        }
    };

    useEscapeToCancel(isOpen, handleCancel);

    return (
        // Click outside goes there (onClose), Escape cancels (useEscapeToCancel)
        <Dialog open={isOpen} onClose={handleGo}>
            <div className="fixed inset-0 bg-overlay" aria-hidden="true" />
            <div className="dialog-container">
                <DialogPanel className="dialog-panel w-full max-w-md bg-background rounded-lg p-6 shadow-lg">
                    <DialogTitle className="text-lg font-bold text-titles">
                        Go to x
                    </DialogTitle>
                    <Description className="text-descriptions">
                        Enter an x coordinate. The cursor moves there and the view follows, so the cursor is in its middle. Arrow Up and Down increase/decrease the value by 1. Press Enter to go there, Escape to cancel.
                    </Description>

                    {/* Live region for status announcements */}
                    <div
                        aria-live="polite"
                        aria-atomic="true"
                        className="sr-only"
                        role="status"
                    >
                        {statusMessage}
                    </div>

                    {/* A form, so Enter in the field goes there */}
                    <form
                        noValidate
                        onSubmit={(event) => {
                            event.preventDefault();
                            handleGo();
                        }}
                    >
                        <div className="flex flex-col mt-6">
                            <div className={`text-input-outer ${hasError ? 'error-border error-input' : ''}`}>
                                <label htmlFor="go-to-x" className="text-input-label whitespace-nowrap shrink-0">
                                    x:
                                </label>
                                <input
                                    ref={inputRef}
                                    id="go-to-x"
                                    type="text"
                                    inputMode="decimal"
                                    autoComplete="off"
                                    data-autofocus
                                    value={draft}
                                    onChange={(e) => handleChange(e.target.value)}
                                    onKeyDown={handleKeyDown}
                                    onFocus={(e) => e.target.select()}
                                    onBlur={handleBlur}
                                    aria-invalid={hasError ? 'true' : 'false'}
                                    aria-describedby={hasError ? "go-to-x-error" : undefined}
                                    className="text-input-inner min-w-0 flex-1"
                                />
                            </div>
                            {hasError && (
                                <div className="error-message mt-1 text-sm break-words">
                                    <span className="error-icon" aria-hidden="true">⚠️</span>
                                    <span id="go-to-x-error">{errors.join('. ')}</span>
                                </div>
                            )}
                        </div>

                        <div className="flex justify-end items-center mt-8 gap-2">
                            <button
                                type="button"
                                onClick={handleCancel}
                                className="btn-secondary"
                            >
                                Cancel
                            </button>

                            <button
                                type="submit"
                                className="btn-primary"
                            >
                                Go
                            </button>
                        </div>
                    </form>
                </DialogPanel>
            </div>
        </Dialog>
    );
};

export default GoToXDialog;
