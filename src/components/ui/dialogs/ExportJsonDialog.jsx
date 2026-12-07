import React, { useRef } from "react";
import { Description, Dialog, DialogPanel, DialogTitle } from "@headlessui/react";
import { useGraphContext } from "../../../context/GraphContext";
import { useInfoToast } from "../../../context/InfoToastContext";
import { useStatusMessage } from "./dialogUtils";
import { ExportSettingsFields, downloadJson, useExportSettings } from "./ExportSettingsFields";

/**
 * Close behaviour of an action dialog: Escape and a click outside only close,
 * so nothing is downloaded by accident. Export and Enter in a field download
 * the file.
 */
const ExportJsonDialog = ({ isOpen, onClose }) => {
  const { focusChart } = useGraphContext();
  const { showInfoToast } = useInfoToast();
  const [statusMessage, announceStatus] = useStatusMessage();
  const panelRef = useRef(null);
  const settings = useExportSettings(isOpen);

  const closeDialog = () => {
    onClose();
    setTimeout(() => focusChart(), 100);
  };

  const handleExport = () => {
    const result = settings.check(panelRef.current);
    if (!result.ok) {
      announceStatus(`Cannot export. ${result.message}`);
      return;
    }

    try {
      downloadJson(settings.buildData());
    } catch (err) {
      announceStatus("Error downloading the JSON file.");
      console.error("Download error:", err);
      return;
    }
    showInfoToast("JSON file downloaded", 2000);
    closeDialog();
  };

  return (
    <Dialog open={isOpen} onClose={closeDialog} className="relative">
      <div className="fixed inset-0 bg-overlay" aria-hidden="true" />
      <div className="dialog-container">
        {/* The panel is the form, so Enter in a field exports */}
        <DialogPanel
          as="form"
          ref={panelRef}
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            handleExport();
          }}
          className="dialog-panel w-full max-w-2xl bg-background rounded-lg shadow-lg"
        >
          <div className="dialog-body">
            <div className="p-6 pb-4">
              <DialogTitle className="text-lg font-bold text-titles">
                Export as file (.json)
              </DialogTitle>
              <Description className="text-descriptions">
                Export the current state as a file: all functions with their sonification, movement settings, the current view and the active function.
              </Description>
            </div>

            {/* Live region for status announcements */}
            <div aria-live="polite" aria-atomic="true" className="sr-only" role="status">
              {statusMessage}
            </div>

            <div className="px-6 pt-1 pb-4 space-y-6">
              <ExportSettingsFields settings={settings} describedAs="exported" onFieldError={announceStatus} />
            </div>
          </div>

          <div className="px-6 py-4 flex flex-wrap justify-end items-center gap-2">
            <button type="button" onClick={closeDialog} className="btn-secondary sm:w-auto">
              Cancel
            </button>
            <button type="submit" className="btn-primary sm:w-auto">
              Export
            </button>
          </div>
        </DialogPanel>
      </div>
    </Dialog>
  );
};

export default ExportJsonDialog;
