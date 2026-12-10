import React, { useEffect, useRef, useState } from "react";
import { Description, Dialog, DialogPanel, DialogTitle } from "@headlessui/react";
import { Copy, Check } from "lucide-react";
import { useGraphContext } from "../../../context/GraphContext";
import { useStatusMessage } from "./dialogHooks";

/**
 * Shows the link made by the Share dialog. Escape, a click outside and Done
 * close it; Ctrl+C anywhere in the dialog copies the link.
 */
const ShareLinkDialog = ({ isOpen, onClose, shareLink }) => {
  const { focusChart } = useGraphContext();
  const [statusMessage, announceStatus] = useStatusMessage();
  const [copySuccess, setCopySuccess] = useState(false);
  const inputRef = useRef(null);
  const copyTimerRef = useRef(null);

  // The link starts selected, ready for Ctrl+C
  useEffect(() => {
    if (isOpen) inputRef.current?.select();
  }, [isOpen]);

  useEffect(() => () => clearTimeout(copyTimerRef.current), []);

  const closeDialog = () => {
    onClose();
    setTimeout(() => focusChart(), 100);
  };

  const showCopied = () => {
    setCopySuccess(true);
    announceStatus("Link copied to clipboard.");
    clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopySuccess(false), 2000);
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareLink);
    } catch {
      // Fallback for browsers without the clipboard API
      inputRef.current?.select();
      document.execCommand('copy');
    }
    showCopied();
  };

  const handleKeyDown = (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "c") {
      event.preventDefault();
      handleCopy();
    }
  };

  return (
    <Dialog open={isOpen} onClose={closeDialog} className="relative">
      <div className="fixed inset-0 bg-overlay" aria-hidden="true" />
      <div className="dialog-container">
        <DialogPanel
          onKeyDown={handleKeyDown}
          className="dialog-panel w-full max-w-2xl bg-background rounded-lg shadow-lg"
        >
          <div className="dialog-body">
            <div className="p-6 pb-4">
              <DialogTitle className="text-lg font-bold text-titles">
                Share Link
              </DialogTitle>
              <Description className="text-descriptions">
                Copy this link to share your functions and graph settings. Ctrl+C copies it.
              </Description>
            </div>

            {/* Live region for status announcements */}
            <div aria-live="polite" aria-atomic="true" className="sr-only" role="status">
              {statusMessage}
            </div>

            <div className="px-6 pb-2">
              <div className="mt-2 flex flex-wrap items-center gap-3">
                <div className="text-input-outer grow min-w-0">
                  <label htmlFor="share-link" className="text-input-label whitespace-nowrap shrink-0">
                    Share link:
                  </label>
                  <input
                    ref={inputRef}
                    id="share-link"
                    type="text"
                    value={shareLink}
                    readOnly
                    data-autofocus
                    className="text-input-inner min-w-0 flex-1"
                  />
                </div>

                <button
                  type="button"
                  onClick={handleCopy}
                  className="btn-neutral h-10"
                  aria-label="Copy link"
                  title="Copy to clipboard"
                >
                  {copySuccess ? (
                    <Check className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Copy className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>
          </div>

          <div className="px-6 py-4 flex justify-end items-center gap-2">
            <button type="button" onClick={closeDialog} className="btn-primary sm:w-auto">
              Done
            </button>
          </div>
        </DialogPanel>
      </div>
    </Dialog>
  );
};

export default ShareLinkDialog;
