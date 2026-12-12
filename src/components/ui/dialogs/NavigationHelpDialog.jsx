import React from "react";
import { Description, Dialog, DialogPanel, DialogTitle } from "@headlessui/react";
import { BookOpen } from "lucide-react";
import { useGraphContext } from "../../../context/GraphContext";

/**
 * Only what the command palette cannot show: movements without a palette
 * entry (cursor, panning, mouse) and the palette itself. Everything else is
 * listed there with its shortcut. Mirrors src/components/ui/hotkeys.js --
 * update both together. `keys` lists the alternatives, each one a combination.
 */
const SECTIONS = [
  {
    title: "Cursor",
    items: [
      { label: "Move step by step", keys: [["←"], ["→"]], note: "or J / L" },
      { label: "Move smoothly (hold)", keys: [["Shift", "←"], ["Shift", "→"]], note: "or Shift + J / L" },
      { label: "Explore with the mouse", note: "the loudness tells the distance between mouse pointer and graph" },
    ],
  },
  {
    title: "View",
    items: [
      { label: "Pan the view", keys: [["W"], ["A"], ["S"], ["D"]], note: "with Shift: bigger steps" },
    ],
  },
  {
    title: "Everything else",
    items: [
      { label: "Command palette, with all other commands and their shortcuts", keys: [["Ctrl", "K"]] },
    ],
  },
];

/** "N / Shift + N": the alternatives joined by "/", each one's keys by "+". */
const Keys = ({ keys }) =>
  keys.map((combo, index) => (
    <React.Fragment key={index}>
      {index > 0 && " / "}
      {combo.map((key, keyIndex) => (
        <React.Fragment key={keyIndex}>
          {keyIndex > 0 && " + "}
          {key === "…" ? "…" : <kbd className="kbd">{key}</kbd>}
        </React.Fragment>
      ))}
    </React.Fragment>
  ));

/** Info dialog: Escape, a click outside and Close all just close it. */
const NavigationHelpDialog = ({ isOpen, onClose }) => {
  const { focusChart } = useGraphContext();

  const closeDialog = () => {
    onClose();
    setTimeout(() => focusChart(), 100);
  };

  return (
    <Dialog open={isOpen} onClose={closeDialog} className="relative">
      <div className="fixed inset-0 bg-overlay" aria-hidden="true" />
      <div className="dialog-container">
        <DialogPanel className="dialog-panel w-full max-w-2xl bg-background border border-border rounded-lg shadow-lg">
          <div className="dialog-body">
            <div className="p-6 pb-4">
              <DialogTitle className="text-lg font-bold text-titles">
                Navigation Shortcuts
              </DialogTitle>
              <Description className="text-descriptions">
                Keys for moving the cursor and the view while the graph has focus. All other commands and their shortcuts are in the command palette. On a Mac, use ⌘ instead of Ctrl.
              </Description>
            </div>

            {/* Content area, focused on opening */}
            <div className="px-6 pb-4 focus:outline-none" tabIndex={-1} data-autofocus>
              <div className="space-y-6">
                {/* Hint for JAWS users */}
                <div className="info-box mt-3" role="note">
                  <p className="text-descriptions">
                    <strong>Note for JAWS users:</strong> Arrow keys may conflict with JAWS — use <kbd className="kbd">J</kbd> and <kbd className="kbd">L</kbd> instead.
                  </p>
                </div>

                {SECTIONS.map((section) => (
                  <div key={section.title}>
                    <h2 className="text-titles font-semibold mb-3">{section.title}</h2>
                    <ul className="list-disc list-inside space-y-2 text-descriptions text-sm">
                      {section.items.map((item) => (
                        <li key={item.label}>
                          {item.label}
                          {item.keys && <>: <Keys keys={item.keys} /></>}
                          {item.note && <> ({item.note})</>}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="px-6 py-4 border-t border-border flex flex-wrap justify-end items-center gap-3">
            <button
              type="button"
              onClick={() => {
                window.open('https://sonairgraph.github.io/audiofunctions-plus/', '_blank');
              }}
              className="btn-secondary flex items-center gap-2"
            >
              <BookOpen className="w-4 h-4" aria-hidden="true" />
              View Complete Guide
              <span className="sr-only">(opens in new tab)</span>
            </button>

            <button type="button" onClick={closeDialog} className="btn-primary">
              Close
            </button>
          </div>
        </DialogPanel>
      </div>
    </Dialog>
  );
};

export default NavigationHelpDialog;
