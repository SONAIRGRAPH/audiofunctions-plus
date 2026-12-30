import { useCallback, useEffect, useRef, useState } from "react";
import { useInfoToast } from "../../../context/InfoToastContext";
import { useAnnouncement } from "../../../context/AnnouncementContext";

/**
 * Escape cancels a settings dialog while it is open.
 *
 * Headless UI reports Escape and a click outside through the same onClose.
 * Its Escape listener sits on window (bubble phase) and skips events that
 * were already defaultPrevented. This listener sits on window as well, but in
 * the capture phase, so it runs first -- and onClose is left to mean only
 * "clicked outside", which settings dialogs treat as Save.
 *
 * On window rather than on the dialog: when the focused control disappears
 * (a removed part, a deleted function), focus falls back to <body>, outside
 * the dialog, and a handler on the dialog would never see the key.
 */
export function useEscapeToCancel(isOpen, onCancel) {
  const onCancelRef = useRef(onCancel);
  useEffect(() => {
    onCancelRef.current = onCancel;
  });

  useEffect(() => {
    if (!isOpen) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === "Escape" && !event.defaultPrevented) {
        event.preventDefault();
        onCancelRef.current();
      }
    };
    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [isOpen]);
}

/**
 * Text for a dialog's sr-only live region. The message clears itself after
 * a few seconds, so the same message can be announced again; the timer is
 * cleared on unmount.
 */
export function useStatusMessage(clearAfterMs = 3000) {
  const [message, setMessage] = useState("");
  const timerRef = useRef(null);

  const announce = useCallback(
    (text) => {
      setMessage(text);
      clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setMessage(""), clearAfterMs);
    },
    [clearAfterMs]
  );

  useEffect(() => () => clearTimeout(timerRef.current), []);

  return [message, announce];
}

/**
 * Feedback after a dialog closes: an info toast plus the same text through
 * the global live region (the toast is aria-hidden). The announcement waits
 * until focus is back on the chart (focusChart runs after 100 ms); the focus
 * change would cut it off otherwise.
 */
export function useCloseFeedback() {
  const { showInfoToast } = useInfoToast();
  const { announce } = useAnnouncement();

  return useCallback(
    (message, timeout) => {
      showInfoToast(message, timeout);
      setTimeout(() => announce(message), 300);
    },
    [showInfoToast, announce]
  );
}

/** Focuses the first field marked aria-invalid inside `container`. */
export function focusFirstInvalid(container) {
  const field = container?.querySelector('[aria-invalid="true"]');
  field?.focus();
  return Boolean(field);
}
