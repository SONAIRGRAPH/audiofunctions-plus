import { useEffect, useRef, useState } from "react";
import { Description, Dialog, DialogPanel, DialogTitle } from "@headlessui/react";
import { useGraphContext } from "../../../context/GraphContext";
import { addFunction, nextFunctionName } from "../../../utils/graphObjectOperations";
import { withAssignment } from "../../../utils/parse.js";
import { useEscapeToCancel, useStatusMessage, useCloseFeedback } from "./dialogHooks";

const uniqueId = (functionDefinitions) => {
    const taken = new Set((functionDefinitions || []).map((func) => func.id));
    let counter = 1;
    while (taken.has(`f${counter}`)) counter++;
    return `f${counter}`;
};

/**
 * Close behaviour, the same as in every settings dialog:
 *   Add button, Enter in the field, click outside  -> keep the new function
 *   Cancel button, Escape                          -> remove it again
 *
 * Opening adds an empty regular function and makes it the only active one, so
 * the graph shows and plays it while typing. GraphView checks it like every
 * other function and reports problems through inputErrors, the same checks
 * as in Edit Functions.
 */
const QuickAddFunctionDialog = ({ isOpen, onClose }) => {
    const { functionDefinitions, setFunctionDefinitions, inputErrors, setInputErrors, focusChart } = useGraphContext();
    const notify = useCloseFeedback();
    const backupRef = useRef(null);
    const inputRef = useRef(null);
    const [added, setAdded] = useState(null);
    // The error shows once the field was left or adding was tried, not while typing
    const [touched, setTouched] = useState(false);
    const [statusMessage, announceStatus] = useStatusMessage();

    useEffect(() => {
        if (!isOpen) return;
        backupRef.current = functionDefinitions;
        const newFunction = {
            id: uniqueId(functionDefinitions),
            functionName: nextFunctionName(functionDefinitions),
            type: "function",
            functionDef: "",
            isActive: true,
            instrument: "clarinet",
            pointOfInterests: [],
            landmarks: [],
        };
        const deactivated = (functionDefinitions || []).map((func) => ({ ...func, isActive: false }));
        setFunctionDefinitions(addFunction(deactivated, newFunction));
        setAdded({ id: newFunction.id, name: newFunction.functionName });
        setTouched(false);
        // Only on opening: later changes are the user's typing
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isOpen]);

    const definition = functionDefinitions?.find((func) => func.id === added?.id)?.functionDef ?? "";
    const error = added ? inputErrors[added.id]?.generalError || null : null;
    const hasError = touched && Boolean(error);

    const closeDialog = () => {
        onClose();
        setTimeout(() => focusChart(), 100);
    };

    // Cancel button and Escape
    const handleCancel = () => {
        if (backupRef.current !== null) setFunctionDefinitions(backupRef.current);
        if (added) {
            setInputErrors((prev) => {
                const next = { ...prev };
                delete next[added.id];
                return next;
            });
        }
        notify("Function not added", 1500);
        closeDialog();
    };

    // Add button, Enter in the field and click outside
    const handleAdd = () => {
        if (!added) return;
        if (error) {
            // Stay open: show the error and put the user back into the field
            setTouched(true);
            announceStatus(`Cannot add. ${error}`);
            inputRef.current?.focus();
            return;
        }

        setFunctionDefinitions((prev) => prev.map((func) =>
            func.id === added.id ? { ...func, functionDef: withAssignment(func.functionDef) } : func
        ));
        notify(`${added.name} added`, 1500);
        closeDialog();
    };

    const handleChange = (text) => {
        if (!added) return;
        setFunctionDefinitions((prev) => prev.map((func) =>
            func.id === added.id ? { ...func, functionDef: text } : func
        ));
    };

    const handleBlur = () => {
        setTouched(true);
        if (error) announceStatus(`Error in ${added?.name}: ${error}`);
    };

    useEscapeToCancel(isOpen, handleCancel);

    return (
        // Click outside adds (onClose), Escape cancels (useEscapeToCancel)
        <Dialog open={isOpen} onClose={handleAdd}>
            <div className="fixed inset-0 bg-overlay" aria-hidden="true" />
            <div className="dialog-container">
                <DialogPanel className="dialog-panel w-full max-w-lg bg-background rounded-lg p-6 shadow-lg">
                    <DialogTitle className="text-lg font-bold text-titles">
                        Quick add: regular function
                    </DialogTitle>
                    <Description className="text-descriptions">
                        Enter a function of x. The graph shows it while you type. Press Enter to add it, Escape to cancel.
                    </Description>

                    {/* A form, so Enter in the field adds */}
                    <form
                        noValidate
                        onSubmit={(event) => {
                            event.preventDefault();
                            handleAdd();
                        }}
                    >
                        <div className="flex flex-col mt-6">
                            <label htmlFor="quick-add-function" className="block text-sm font-medium text-descriptions mb-2">
                                {added?.name}
                            </label>
                            <div className={`text-input-outer ${hasError ? 'error-border error-input' : ''}`}>
                                <input
                                    ref={inputRef}
                                    id="quick-add-function"
                                    type="text"
                                    autoComplete="off"
                                    data-autofocus
                                    placeholder="e.g., x^2 + 2*x - 1"
                                    value={definition}
                                    onChange={(e) => handleChange(e.target.value)}
                                    onBlur={handleBlur}
                                    aria-invalid={hasError ? 'true' : 'false'}
                                    aria-describedby={hasError ? "quick-add-function-error" : undefined}
                                    className="text-input-inner min-w-0 flex-1"
                                />
                            </div>
                            {hasError && (
                                <div className="error-message mt-1 text-sm break-words">
                                    <span className="error-icon" aria-hidden="true">⚠️</span>
                                    <span id="quick-add-function-error">{error}</span>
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
                                Add
                            </button>
                        </div>
                    </form>

                    {/* Live region for status announcements. Last in the panel: text
                        changing above the field shifts NVDA's browse mode cursor */}
                    <div aria-live="polite" aria-atomic="true" className="sr-only" role="status">
                        {statusMessage}
                    </div>
                </DialogPanel>
            </div>
        </Dialog>
    );
};

export default QuickAddFunctionDialog;
