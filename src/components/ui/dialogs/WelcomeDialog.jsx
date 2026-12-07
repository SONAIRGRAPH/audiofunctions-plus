import React, { useState, useEffect, useRef } from "react";
import { Description, Dialog, DialogPanel, DialogTitle } from "@headlessui/react";
import { ChevronLeft, ChevronRight, Check, BookOpen } from "lucide-react";
import { useGraphContext } from "../../../context/GraphContext";

/** Visible text plus a hint for screen readers that a new tab opens. */
const NewTabHint = () => <span className="sr-only">(opens in new tab)</span>;

const openGuide = (path = "") => {
  window.open(`https://sonairgraph.github.io/audiofunctions-plus/${path}`, '_blank');
};

// Tutorial pages
const PAGES = [
  {
    title: "Welcome to AudioFunctions+",
    content: (
      <div className="space-y-4">
        <p className="text-descriptions">
          Welcome to AudioFunctions+, an innovative tool for exploring mathematical functions through interactive sonification.
        </p>
        <p className="text-descriptions">
          This tutorial will guide you through the main features and help you get started with creating and exploring mathematical functions.
        </p>
        <div className="info-box" role="note">
          <p className="text-descriptions">
            <strong>Tip:</strong> You can always access this tutorial again through the Help section in the command palette (<kbd className="kbd">Ctrl+K</kbd> or <kbd className="kbd">Cmd+K</kbd>) or by pressing <kbd className="kbd">F1</kbd>
          </p>
        </div>

        {/* User Guide link section */}
        <div className="shortcut-reference-box">
          <h2 className="text-titles font-semibold mb-3">Complete Documentation</h2>
          <p className="text-descriptions text-sm mb-4">
            This tutorial provides a quick overview of the main features. For comprehensive documentation including all shortcuts, and advanced features, visit our detailed user guide.
          </p>
          <button
            type="button"
            onClick={() => openGuide()}
            className="btn-primary flex items-center gap-2 justify-center"
          >
            <BookOpen className="w-4 h-4" aria-hidden="true" />
            View Complete Guide
            <NewTabHint />
          </button>
        </div>
      </div>
    )
  },
  {
    title: "Navigation and Sonification",
    content: (
      <div className="space-y-4">
        <p className="text-descriptions">
          AudioFunctions+ offers multiple ways to explore your functions with both visual and audio feedback.
        </p>
        <div className="space-y-3">
          <div>
            <h2 className="text-titles font-semibold">Keyboard Navigation:</h2>
            <ul className="list-disc list-inside space-y-1 text-descriptions text-sm">
              <li><kbd className="kbd">←</kbd> / <kbd className="kbd">→</kbd> or <kbd className="kbd">J</kbd> / <kbd className="kbd">L</kbd> - Move cursor step by step</li>
              <li><kbd className="kbd">Shift</kbd> + (<kbd className="kbd">←</kbd> / <kbd className="kbd">→</kbd> or <kbd className="kbd">J</kbd> / <kbd className="kbd">L</kbd>) - Smooth continuous movement</li>
              <li><kbd className="kbd">W/A/S/D</kbd> - Pan the view</li>
              <li><kbd className="kbd">Z</kbd> - Zoom in</li>
              <li><kbd className="kbd">Shift</kbd> + <kbd className="kbd">Z</kbd> - Zoom out</li>
            </ul>
          </div>
          <div>
            <h2 className="text-titles font-semibold">Audio Features:</h2>
            <p className="text-descriptions">
              As you navigate, you'll hear the function values as musical tones, making it easier to understand the mathematical relationships. You can switch between two different sonification modes by pressing <kbd className="kbd">I</kbd>. Additionally, there are various earcons (audio cues) that provide helpful feedback.
            </p>
            <div className="mt-3">
              <button
                type="button"
                onClick={() => openGuide("earcons.html")}
                className="btn-secondary flex items-center gap-2"
              >
                <BookOpen className="w-4 h-4" aria-hidden="true" />
                Learn About Earcons
                <NewTabHint />
              </button>
            </div>
          </div>
        </div>
      </div>
    )
  },
  {
    title: "Other Actions",
    content: (
      <div className="space-y-4">
        <p className="text-descriptions">
          Beyond navigating functions, AudioFunctions+ offers many additional features through the <strong>Command Palette</strong>.
        </p>

        <div className="space-y-3">
          <div>
            <h2 className="text-titles font-semibold">Opening the Command Palette:</h2>
            <kbd className="kbd">Ctrl+K</kbd> / <kbd className="kbd">Cmd+K</kbd> - Opens the Command Palette
            <p className="text-descriptions text-sm mt-2">
              The Command Palette is your central hub for all actions like "show current coordinates" or "switch sonification instrument". Many actions also have direct keyboard shortcuts (hotkeys).
            </p>
          </div>

          <div className="info-box" role="note">
            <p className="text-descriptions">
              <strong>Tip:</strong> In the Command Palette, you can simply type part of a action name (e.g. "instrument", "coordinates") - you don't need to know the exact name!
            </p>
          </div>
        </div>

        {/* Additional Resources section */}
        <div className="shortcut-reference-box">
          <h2 className="text-titles font-semibold mb-3">Additional Resources</h2>

          <p className="text-descriptions text-sm mb-4">
            For comprehensive documentation, visit our detailed program guide which includes a complete list of all keyboard shortcuts and advanced features.
          </p>

          <div className="flex flex-col sm:flex-row gap-3">
            <button
              type="button"
              onClick={() => openGuide()}
              className="btn-primary flex items-center gap-2 justify-center"
            >
              <BookOpen className="w-4 h-4" aria-hidden="true" />
              View Complete Guide
              <NewTabHint />
            </button>

            <button
              type="button"
              onClick={() => openGuide("shortcuts.html")}
              className="btn-secondary flex items-center gap-2 justify-center"
            >
              <BookOpen className="w-4 h-4" aria-hidden="true" />
              Shortcuts Reference
              <NewTabHint />
            </button>
          </div>
        </div>
      </div>
    )
  }
];

/**
 * The tutorial. Opened by hand (F1, palette), Escape, a click outside, Skip
 * and Finish close it. Opened automatically on the first visit, only Finish
 * does.
 *
 * Focus goes to the page content (named by title and page number) on opening
 * and on every page change.
 */
const WelcomeDialog = ({ isOpen, onClose, isAutoOpened = false }) => {
  const { focusChart } = useGraphContext();
  const [currentPage, setCurrentPage] = useState(0);
  const contentRef = useRef(null);
  const pageChangedRef = useRef(false);

  const isLastPage = currentPage === PAGES.length - 1;
  const isFirstPage = currentPage === 0;

  // Always start on the first page
  useEffect(() => {
    if (isOpen) setCurrentPage(0);
  }, [isOpen]);

  // A page change moves focus to the new content; on opening Headless UI
  // does that through data-autofocus
  useEffect(() => {
    if (pageChangedRef.current) {
      contentRef.current?.focus();
      pageChangedRef.current = false;
    }
  }, [currentPage]);

  const goToPage = (page) => {
    pageChangedRef.current = true;
    setCurrentPage(page);
  };

  const handleClose = () => {
    // Mark as seen in localStorage so it doesn't show again on startup
    try {
      localStorage.setItem('audiofunctions-welcome-seen', 'true');
    } catch (error) {
      // The dialog shows again on the next visit if localStorage is disabled
      console.warn('Unable to save welcome dialog state to localStorage:', error);
    }
    onClose();
    setTimeout(() => focusChart(), 100);
  };

  const page = PAGES[currentPage];

  return (
    <Dialog
      open={isOpen}
      onClose={isAutoOpened ? () => {} : handleClose} // auto-opened: no Escape, no click outside
      className="relative"
    >
      <div className="fixed inset-0 bg-overlay" aria-hidden="true" />
      <div className="dialog-container">
        <DialogPanel className="dialog-panel w-full max-w-2xl bg-background border border-border rounded-lg shadow-lg">
          <div className="dialog-body">
            <div className="p-6 pb-4">
              <DialogTitle id="welcome-title" className="text-lg font-bold text-titles">
                {page.title}
              </DialogTitle>
              <Description id="welcome-page" className="text-descriptions">
                Page {currentPage + 1} of {PAGES.length}
              </Description>
            </div>

            {/* Page content, focused on opening and on every page change */}
            <div
              ref={contentRef}
              className="px-6 pb-4 focus:outline-none"
              role="region"
              aria-labelledby="welcome-title welcome-page"
              tabIndex={-1}
              data-autofocus
            >
              {page.content}
            </div>
          </div>

          <div className="px-6 py-4 border-t border-border">
            {/* Page dots, decorative: the description names the page */}
            <div className="flex justify-center mb-4" aria-hidden="true">
              {PAGES.map((_, index) => (
                <div
                  key={index}
                  className={`w-2 h-2 rounded-full mx-1 transition-colors duration-200 page-indicator ${
                    index === currentPage ? "page-indicator-active" : "page-indicator-inactive"
                  }`}
                />
              ))}
            </div>

            <div className="flex flex-wrap justify-between items-center gap-2">
              <button
                type="button"
                onClick={() => goToPage(currentPage - 1)}
                disabled={isFirstPage}
                className="btn-secondary flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                Previous
              </button>

              {/* Only show Skip button if not auto-opened */}
              {!isAutoOpened && (
                <button type="button" onClick={handleClose} className="btn-secondary">
                  Skip
                </button>
              )}

              <button
                type="button"
                onClick={isLastPage ? handleClose : () => goToPage(currentPage + 1)}
                className="btn-primary flex items-center gap-2"
              >
                {isLastPage ? (
                  <>
                    <Check className="w-4 h-4" aria-hidden="true" />
                    Finish
                  </>
                ) : (
                  <>
                    Next
                    <ChevronRight className="w-4 h-4" aria-hidden="true" />
                  </>
                )}
              </button>
            </div>
          </div>
        </DialogPanel>
      </div>
    </Dialog>
  );
};

export default WelcomeDialog;
