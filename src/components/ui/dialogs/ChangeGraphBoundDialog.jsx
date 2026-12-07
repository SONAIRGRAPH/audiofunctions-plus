import { useEffect, useRef, useState } from "react";
import { Description, Dialog, DialogPanel, DialogTitle } from "@headlessui/react";
import { useGraphContext } from "../../../context/GraphContext";
import { useInfoToast } from "../../../context/InfoToastContext";
import { useEscapeToCancel, useStatusMessage } from "./dialogUtils";

const FIELDS = ["xMin", "xMax", "yMin", "yMax"];
const AXIS_FIELDS = { x: ["xMin", "xMax"], y: ["yMin", "yMax"] };
const axisOf = (field) => field[0];

/** Accepts a decimal comma as well, since many users type "0,5". */
const parseBound = (text) => {
    const normalized = String(text).trim().replace(",", ".");
    return normalized === "" ? NaN : Number(normalized);
};

/** Drops float noise such as 0.30000000000000004 from a suggested limit. */
const formatLimit = (value) => String(Number(value.toPrecision(12)));

/**
 * Field names, on screen and for screen readers alike. With a space, so a
 * screen reader reads "y max" instead of one odd word "Ymax"; and since the
 * visible name is the accessible name, speech control ("click y max") works
 * too (WCAG 2.5.3 Label in Name).
 */
const LABELS = { xMin: "x min", xMax: "x max", yMin: "y min", yMax: "y max" };

/**
 * Where each field sits in the cross layout, and how its error message is
 * sized and aligned. The order in the DOM -- and so for Tab and screen
 * readers -- is always x min, x max, y min, y max: the pairs stay together.
 * Only the wide layout (@md) places them as a cross like the graph, through
 * explicit grid cells; narrower, they are one per row in that same order.
 *
 * The field box is as wide as its label and input need (fonts and text size
 * vary). In the cross, the message is wider than the box and aligned to it:
 * y min and y max have their row to themselves and center; x min's message
 * grows to the left, x max's to the right, so the two never collide. Its
 * wrapper has `contain: inline-size`, so the message never widens the cell --
 * the fields stay put when an error appears. Narrow, both simply take the full
 * width.
 */
const FIELD_PLACEMENT = {
    xMin: {
        cell: "@md:col-start-1 @md:row-start-2 @md:justify-self-end",
        align: "justify-end",
        width: "w-full @md:w-52",
    },
    xMax: {
        cell: "@md:col-start-3 @md:row-start-2 @md:justify-self-start",
        align: "justify-start",
        width: "w-full @md:w-52",
    },
    yMin: {
        cell: "@md:col-span-3 @md:row-start-3 @md:justify-self-center",
        align: "justify-center",
        width: "w-full @md:w-72",
    },
    yMax: {
        cell: "@md:col-span-3 @md:row-start-1 @md:justify-self-center",
        align: "justify-center",
        width: "w-full @md:w-72",
    },
};

const capitalize = (text) => text.charAt(0).toUpperCase() + text.slice(1);

const toDraft = (bounds) =>
    Object.fromEntries(FIELDS.map((field) => [field, String(bounds[field])]));

/**
 * Close behaviour, the same for every dialog:
 *   Save button, Enter in a field, click outside  -> keep the changes
 *   Cancel button, Escape                         -> restore the bounds from opening
 *
 * The fields edit a local draft. The graph previews it live, but only once all
 * four values are valid, so it never receives an empty or reversed range.
 */
const ChangeGraphBoundDialog = ({ isOpen, onClose }) => {
    const { graphBounds, setGraphBounds, focusChart, graphSettings } = useGraphContext();
    const { showInfoToast } = useInfoToast();
    const graphBoundsBackup = useRef(null);
    const inputRefs = useRef({});
    const [draft, setDraft] = useState(() => toDraft(graphBounds));
    // Errors show for a field once it was left or a save was tried, not while typing
    const [touched, setTouched] = useState({});
    // A range error belongs to the whole axis, so it is shown once: at the field
    // of that axis the user is working in. It follows focus between min and max.
    const [axisField, setAxisField] = useState({ x: "xMax", y: "yMax" });
    const [statusMessage, announceStatus] = useStatusMessage();

    const minDiff = graphSettings?.minBoundDifference || 0.1;
    const maxDiff = graphSettings?.maxBoundDifference || 100;

    useEffect(() => {
        if (isOpen) {
            graphBoundsBackup.current = graphBounds;
            setDraft(toDraft(graphBounds));
            setTouched({});
            setAxisField({ x: "xMax", y: "yMax" });
        }
        // Only on opening: later graphBounds changes are this dialog's own preview
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isOpen]);

    const validateBoundValue = (text) => {
        if (String(text).trim() === '' || String(text).trim() === '-') {
            return ["Value cannot be empty"];
        }
        const value = parseBound(text);
        if (isNaN(value)) return ["Must be a valid number"];
        if (!isFinite(value)) return ["Value cannot be infinite"];
        return [];
    };

    /**
     * `fields`: problems of a single value (empty, not a number), shown at that field.
     * `axes`: problems of a range (order, too small, too large), shown once per axis.
     * A range is only checked when both of its values are numbers.
     */
    const validateBounds = (values) => {
        const fields = {};
        FIELDS.forEach((field) => {
            const fieldErrors = validateBoundValue(values[field]);
            if (fieldErrors.length > 0) fields[field] = fieldErrors;
        });

        const axes = {};
        Object.entries(AXIS_FIELDS).forEach(([axis, [min, max]]) => {
            if (fields[min] || fields[max]) return;
            const lo = parseBound(values[min]);
            const hi = parseBound(values[max]);
            if (lo >= hi) {
                axes[axis] = { kind: "order", lo, hi };
            } else if (hi - lo < minDiff) {
                axes[axis] = { kind: "small", lo, hi };
            } else if (hi - lo > maxDiff) {
                axes[axis] = { kind: "large", lo, hi };
            }
        });

        return { fields, axes };
    };

    const isValid = ({ fields, axes }) =>
        Object.keys(fields).length === 0 && Object.keys(axes).length === 0;

    const validation = validateBounds(draft);

    /**
     * The range error, worded for the field that shows it: what is wrong, and
     * which value this field needs, given the other field of the axis.
     */
    const rangeMessage = (axis, field, { kind, lo, hi }) => {
        const names = LABELS;
        const [min, max] = AXIS_FIELDS[axis];
        const label = axis.toUpperCase();
        const problem = {
            order: `${capitalize(names[min])} must be less than ${names[max]}`,
            small: `${label} range is too small (minimum ${minDiff})`,
            large: `${label} range is too large (maximum ${maxDiff})`,
        }[kind];

        // Reversed or too small: max has to go up / min down; too large: the opposite
        const hint = field === max
            ? (kind === "large"
                ? `Set ${names[max]} to ${formatLimit(lo + maxDiff)} or lower`
                : `Set ${names[max]} to ${formatLimit(lo + minDiff)} or higher`)
            : (kind === "large"
                ? `Set ${names[min]} to ${formatLimit(hi - maxDiff)} or higher`
                : `Set ${names[min]} to ${formatLimit(hi - minDiff)} or lower`);

        return `${problem}. ${hint}`;
    };

    /** Every error of a field: its own, plus its axis's range error if it carries it. */
    const errorsFor = (field) => {
        const axis = axisOf(field);
        const axisError = validation.axes[axis] && axisField[axis] === field
            ? [rangeMessage(axis, field, validation.axes[axis])]
            : [];
        return [...(validation.fields[field] || []), ...axisError];
    };

    // A range error shows as soon as either field of its axis was touched
    const isShown = (field) =>
        touched[field] || AXIS_FIELDS[axisOf(field)].some((f) => touched[f] && validation.axes[axisOf(field)]);

    const closeDialog = () => {
        onClose();
        setTimeout(() => focusChart(), 100);
    };

    // Cancel button and Escape
    const handleCancel = () => {
        if (graphBoundsBackup.current !== null) {
            setGraphBounds(graphBoundsBackup.current);
        }
        showInfoToast("Changes discarded", 1500);
        closeDialog();
    };

    // Save button, Enter in a field and click outside
    const handleSave = () => {
        const invalid = FIELDS.filter((field) => errorsFor(field).length > 0);
        if (invalid.length > 0) {
            // Stay open: show every error and put the user on the first one
            setTouched(Object.fromEntries(FIELDS.map((field) => [field, true])));
            const first = invalid[0];
            announceStatus(`Cannot save. Error in ${LABELS[first]}: ${errorsFor(first).join('. ')}`);
            inputRefs.current[first]?.focus();
            return;
        }

        const backup = graphBoundsBackup.current;
        const changed = !backup || FIELDS.some((field) => parseBound(draft[field]) !== backup[field]);
        if (changed) showInfoToast("Graph bounds updated", 1500);
        closeDialog();
    };

    const handleFocus = (field) => {
        // The axis's range error moves to the field the user is now in
        setAxisField((prev) => ({ ...prev, [axisOf(field)]: field }));
    };

    const handleChange = (field, text) => {
        const next = { ...draft, [field]: text };
        setDraft(next);

        // Live preview, but only with a complete, valid set of bounds
        if (isValid(validateBounds(next))) {
            setGraphBounds(Object.fromEntries(FIELDS.map((f) => [f, parseBound(next[f])])));
        }
    };

    // Arrow Up/Down change the value by 1
    const handleKeyDown = (field, event) => {
        if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
        event.preventDefault();
        const value = parseBound(draft[field]);
        // Nothing to count from in an empty or invalid field
        if (!Number.isFinite(value)) return;
        handleChange(field, formatLimit(value + (event.key === 'ArrowUp' ? 1 : -1)));
    };

    const handleBlur = (field, event) => {
        setTouched((prev) => ({ ...prev, [field]: true }));

        // Moving to the other field of the same axis takes the range error along;
        // the screen reader reads it there via aria-describedby, so announce only
        // the field's own errors in that case.
        const next = event.relatedTarget;
        const staysOnAxis = AXIS_FIELDS[axisOf(field)].some(
            (f) => f !== field && inputRefs.current[f] === next
        );
        const messages = staysOnAxis ? (validation.fields[field] || []) : errorsFor(field);
        if (messages.length > 0) {
            announceStatus(`Error in ${LABELS[field]}: ${messages.join('. ')}`);
        }
    };

    const renderBoundInput = (field, id) => {
        const fieldErrors = isShown(field) ? errorsFor(field) : [];
        const hasError = fieldErrors.length > 0;

        return (
            <div className={`flex flex-col ${FIELD_PLACEMENT[field].cell}`}>
                <div className={`text-input-outer ${hasError ? 'error-border error-input' : ''}`}>
                    <label htmlFor={id} className="text-input-label whitespace-nowrap shrink-0">
                        {LABELS[field]}:
                    </label>
                    <input
                        ref={(element) => { inputRefs.current[field] = element; }}
                        id={id}
                        type="text"
                        inputMode="decimal"
                        autoComplete="off"
                        value={draft[field]}
                        onChange={(e) => handleChange(field, e.target.value)}
                        onKeyDown={(e) => handleKeyDown(field, e)}
                        onFocus={() => handleFocus(field)}
                        onBlur={(e) => handleBlur(field, e)}
                        aria-invalid={hasError ? 'true' : 'false'}
                        aria-describedby={hasError ? `${id}-error` : undefined}
                        className="text-input-inner min-w-0 flex-1 @md:flex-none"
                    />
                </div>
                {hasError && (
                    <div className={`flex ${FIELD_PLACEMENT[field].align} [contain:inline-size]`}>
                        <div className={`error-message mt-1 text-sm break-words shrink-0 ${FIELD_PLACEMENT[field].width}`}>
                            <span className="error-icon" aria-hidden="true">⚠️</span>
                            <span id={`${id}-error`}>{fieldErrors.join('. ')}</span>
                        </div>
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
                        Set View
                    </DialogTitle>
                    <Description className="text-descriptions">
                        Here you can edit the displayed graph bounds. Each range must be between {minDiff} and {maxDiff} wide. Arrow Up and Down change a value by 1. Press Enter to save, Escape to cancel.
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

                    {/* A form, so Enter in any field saves */}
                    <form
                        noValidate
                        onSubmit={(event) => {
                            event.preventDefault();
                            handleSave();
                        }}
                    >
                        <br />

                        {/*
                          Wide enough (@md, 28rem of dialog content): a cross like the
                          graph -- y max on top, x min and x max beside each other,
                          y min below (cells in FIELD_PLACEMENT). Narrower (small
                          windows, high zoom, large text): one field per row at full
                          width, so nothing has to scroll sideways (WCAG 1.4.10
                          Reflow). A container query, so it follows the dialog's
                          real width. Either way the DOM order is x min, x max,
                          y min, y max.
                        */}
                        <div className="@container" role="group" aria-label="Graph bounds inputs">
                            <div className="flex flex-col gap-4 @md:grid @md:grid-cols-[1fr_4rem_1fr] @md:gap-x-0">
                                {renderBoundInput('xMin', 'minX')}
                                {renderBoundInput('xMax', 'maxX')}
                                {renderBoundInput('yMin', 'minY')}
                                {renderBoundInput('yMax', 'maxY')}
                            </div>
                        </div>

                        <br />

                        <div className="flex justify-end items-center mt-4 gap-2">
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
                                Save
                            </button>
                        </div>
                    </form>
                </DialogPanel>
            </div>
        </Dialog>
    );
}

export default ChangeGraphBoundDialog;
