import React, { useRef, useState } from "react";
import { Description, Dialog, DialogPanel, DialogTitle } from "@headlessui/react";
import { useGraphContext } from "../../../context/GraphContext";
import { useInfoToast } from "../../../context/InfoToastContext";
import ShareLinkDialog from "./ShareLinkDialog";
import { encodeToImportLink } from '../../../utils/urlUtils';
import { useStatusMessage } from "./dialogUtils";
import { ExportSettingsFields, downloadJson, useExportSettings } from "./ExportSettingsFields";

/**
 * Close behaviour of an action dialog: Escape and a click outside only close,
 * so nothing is shared by accident. "Share via link" (also Enter in a field)
 * opens the link dialog; "Save as file" downloads the JSON.
 */
const ShareDialog = ({ isOpen, onClose }) => {
  const { focusChart } = useGraphContext();
  const { showInfoToast } = useInfoToast();
  const [statusMessage, announceStatus] = useStatusMessage();
  const [showLinkDialog, setShowLinkDialog] = useState(false);
  const [generatedLink, setGeneratedLink] = useState('');
  const panelRef = useRef(null);
  const settings = useExportSettings(isOpen);

  const closeDialog = () => {
    onClose();
    setTimeout(() => focusChart(), 100);
  };

  /** The data to share, or null after announcing why not. */
  const checkedData = (action) => {
    const result = settings.check(panelRef.current);
    if (!result.ok) {
      announceStatus(`Cannot ${action}. ${result.message}`);
      return null;
    }
    return settings.buildData();
  };

  const handleShare = () => {
    const data = checkedData("share");
    if (!data) return;

    const baseUrl = window.location.origin + window.location.pathname;
    setGeneratedLink(`${baseUrl}#import=${encodeToImportLink(data)}`);
    setShowLinkDialog(true);
    // Not closeDialog(): focus goes to the link dialog, not to the chart
    onClose();
  };

  const handleSaveAsFile = () => {
    const data = checkedData("save");
    if (!data) return;

    try {
      downloadJson(data);
    } catch (err) {
      announceStatus("Error downloading the JSON file.");
      console.error("Download error:", err);
      return;
    }
    showInfoToast("JSON file downloaded", 2000);
    closeDialog();
  };

  return (
    <>
      <Dialog open={isOpen} onClose={closeDialog} className="relative">
        <div className="fixed inset-0 bg-overlay" aria-hidden="true" />
        <div className="dialog-container">
          {/* The panel is the form, so Enter in a field shares via link */}
          <DialogPanel
            as="form"
            ref={panelRef}
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              handleShare();
            }}
            className="dialog-panel w-full max-w-2xl bg-background rounded-lg shadow-lg"
          >
            <div className="dialog-body">
              <div className="p-6 pb-4">
                <DialogTitle className="text-lg font-bold text-titles">
                  Share
                </DialogTitle>
                <Description className="text-descriptions">
                  Share the current state: all functions with their sonification, speed and step size, the current view and the active function. Share it as a link or save it as a file.
                </Description>
              </div>

              {/* Live region for status announcements */}
              <div aria-live="polite" aria-atomic="true" className="sr-only" role="status">
                {statusMessage}
              </div>

              <div className="px-6 pt-1 pb-4 space-y-6">
                <ExportSettingsFields settings={settings} describedAs="shared" onFieldError={announceStatus} />
              </div>
            </div>

            <div className="px-6 py-4 flex flex-wrap justify-end items-center gap-2">
              <button type="button" onClick={closeDialog} className="btn-secondary sm:w-auto">
                Cancel
              </button>
              <button type="button" onClick={handleSaveAsFile} className="btn-secondary sm:w-auto">
                Save as file
              </button>
              <button type="submit" className="btn-primary sm:w-auto">
                Share via link
              </button>
            </div>
          </DialogPanel>
        </div>
      </Dialog>

      <ShareLinkDialog
        isOpen={showLinkDialog}
        onClose={() => setShowLinkDialog(false)}
        shareLink={generatedLink}
      />
    </>
  );
};

export default ShareDialog;
