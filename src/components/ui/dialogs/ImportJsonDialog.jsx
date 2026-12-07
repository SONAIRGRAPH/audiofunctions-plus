import React, { useState, useEffect, useRef } from "react";
import { Description, Dialog, DialogPanel, DialogTitle } from "@headlessui/react";
import { Upload, FileJson } from "lucide-react";
import { useGraphContext } from "../../../context/GraphContext";
import { useInfoToast } from "../../../context/InfoToastContext";
import { validateJsonData } from "../../../utils/validateGraphObject";
import { useStatusMessage } from "./dialogUtils";

/**
 * Close behaviour of an action dialog: Escape and a click outside only close,
 * so nothing is imported by accident. Import replaces the graph with the
 * chosen file. Ctrl+O opens the file picker.
 */
const ImportJsonDialog = ({ isOpen, onClose }) => {
  const { setFunctionDefinitions, setGraphSettings, setGraphBounds, focusChart } = useGraphContext();
  const { showInfoToast } = useInfoToast();
  const [statusMessage, announceStatus] = useStatusMessage();
  const [isDragOver, setIsDragOver] = useState(false);
  const [selectedFile, setSelectedFile] = useState(null);
  const [jsonContent, setJsonContent] = useState('');
  const [validationError, setValidationError] = useState('');
  const fileInputRef = useRef(null);
  const dropZoneRef = useRef(null);

  // Start empty each time the dialog opens
  useEffect(() => {
    if (isOpen) {
      setSelectedFile(null);
      setJsonContent('');
      setValidationError('');
    }
  }, [isOpen]);

  const closeDialog = () => {
    onClose();
    setTimeout(() => focusChart(), 100);
  };

  const handleFileSelect = () => {
    fileInputRef.current?.click();
  };

  const showError = (message) => {
    setValidationError(message);
    announceStatus(message);
  };

  const processFile = (file) => {
    if (!file.name.toLowerCase().endsWith('.json')) {
      setSelectedFile(file);
      setJsonContent('');
      showError('Please select a JSON file.');
      return;
    }

    setSelectedFile(file);
    setJsonContent('');
    setValidationError('');

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const content = e.target.result;
        const [isValid, errorMessage] = validateJsonData(JSON.parse(content));
        if (!isValid) {
          showError(`The file cannot be imported: ${errorMessage}`);
          return;
        }
        setJsonContent(content);
        announceStatus(`${file.name} loaded and checked. Ready to import.`);
      } catch {
        showError('Invalid JSON format. Please check your file.');
      }
    };
    reader.onerror = () => showError('Error reading file. Please try again.');
    reader.readAsText(file);
  };

  const handleFileInputChange = (e) => {
    const file = e.target.files[0];
    if (file) processFile(file);
    // Choosing the same file again should load it again
    e.target.value = '';
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    setIsDragOver(true);
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    setIsDragOver(false);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragOver(false);
    const files = e.dataTransfer.files;
    if (files.length > 0) processFile(files[0]);
  };

  const handleImport = () => {
    if (!jsonContent || validationError) {
      if (validationError) {
        announceStatus(validationError);
      } else if (selectedFile) {
        // Chosen, but the reader has not finished checking it yet
        announceStatus('The file is still being checked. Try again in a moment.');
      } else {
        showError('Choose a JSON file first.');
      }
      dropZoneRef.current?.focus();
      return;
    }

    try {
      const importData = JSON.parse(jsonContent);

      if (importData.functions) {
        setFunctionDefinitions(importData.functions);
      }

      if (importData.graphSettings) {
        setGraphSettings(importData.graphSettings);
        if (importData.graphSettings.defaultView) {
          const [xMin, xMax, yMax, yMin] = importData.graphSettings.defaultView;
          setGraphBounds({ xMin, xMax, yMin, yMax });
        }
      }
    } catch {
      showError('Error importing data. Please try again.');
      return;
    }

    showInfoToast('Data imported', 2000);
    closeDialog();
  };

  // Ctrl+O / Cmd+O opens the file picker
  const handleKeyDown = (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'o') {
      event.preventDefault();
      handleFileSelect();
    }
  };

  const dropZoneState = isDragOver || (selectedFile && !validationError)
    ? 'border-primary bg-primary/10'
    : validationError
      ? 'error-border'
      : 'border-border hover:opacity-80';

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
                Import JSON
              </DialogTitle>
              <Description className="text-descriptions">
                Import functions and graph settings from a JSON file. This replaces the current graph. Drop a file or press Enter on the drop zone to choose one.
              </Description>
            </div>

            {/* Live region for status announcements */}
            <div aria-live="polite" aria-atomic="true" className="sr-only" role="status">
              {statusMessage}
            </div>

            <div className="px-6 pt-1 pb-4">
              {/* Accessible name = visible text (WCAG 2.5.3) */}
              <div
                ref={dropZoneRef}
                className={`relative border-(length:--af-border-width) border-dashed rounded-lg p-8 text-center transition-colors cursor-pointer ${dropZoneState}`}
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                onClick={handleFileSelect}
                role="button"
                tabIndex={0}
                aria-describedby={validationError ? 'import-error' : undefined}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleFileSelect();
                  }
                }}
              >
                {selectedFile ? (
                  <div className="space-y-2">
                    <FileJson className="mx-auto h-12 w-12 text-primary" aria-hidden="true" />
                    <div className="text-sm font-medium text-titles break-all">
                      {selectedFile.name}
                    </div>
                    <p className="text-xs text-descriptions">
                      File size: {(selectedFile.size / 1024).toFixed(1)} KB. Click to choose another file.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <Upload className="mx-auto h-12 w-12 text-txt-subtitle" aria-hidden="true" />
                    <div className="text-sm font-medium text-titles">
                      Drop your JSON file here
                    </div>
                    <p className="text-xs text-descriptions">
                      or click to select from your device
                    </p>
                  </div>
                )}
              </div>

              {validationError && (
                <div className="error-message mt-4 text-sm break-words">
                  <span className="error-icon" aria-hidden="true">⚠️</span>
                  <span id="import-error">{validationError}</span>
                </div>
              )}

              {/* Hidden file input, opened by the drop zone */}
              <input
                ref={fileInputRef}
                type="file"
                accept=".json"
                onChange={handleFileInputChange}
                className="hidden"
                tabIndex={-1}
                aria-hidden="true"
              />
            </div>
          </div>

          <div className="px-6 py-4 flex justify-end items-center gap-2">
            <button type="button" onClick={closeDialog} className="btn-secondary sm:w-auto">
              Cancel
            </button>
            <button type="button" onClick={handleImport} className="btn-primary sm:w-auto">
              Import
            </button>
          </div>
        </DialogPanel>
      </div>
    </Dialog>
  );
};

export default ImportJsonDialog;
