import React from "react";
import { Description, Dialog, DialogPanel, DialogTitle } from "@headlessui/react";
import { ChevronRight, ExternalLink, Globe, Github } from "lucide-react";
import { useGraphContext } from "../../../context/GraphContext";
import { useStatusMessage } from "./dialogHooks";
import packageJson from '../../../../package.json';

const LIBRARIES = [
  { name: "React", purpose: "User Interface Framework", url: "https://reactjs.org", host: "reactjs.org" },
  { name: "Tone.js", purpose: "Web Audio Synthesis", url: "https://tonejs.github.io", host: "tonejs.github.io" },
  { name: "JSXGraph", purpose: "Interactive Geometry & Graphing", url: "https://jsxgraph.uni-bayreuth.de", host: "jsxgraph.uni-bayreuth.de" },
  { name: "Math.js", purpose: "Mathematical Expression Parser", url: "https://mathjs.org", host: "mathjs.org" },
  { name: "Headless UI", purpose: "Accessible UI Components", url: "https://headlessui.com", host: "headlessui.com" },
  { name: "Lucide React", purpose: "Icon Library", url: "https://lucide.dev", host: "lucide.dev" },
  { name: "Tailwind CSS", purpose: "Utility-First CSS Framework", url: "https://tailwindcss.com", host: "tailwindcss.com" },
  { name: "Vite", purpose: "Build Tool & Dev Server", url: "https://vitejs.dev", host: "vitejs.dev" },
];

/** Screen reader hint on buttons that open a new tab. */
const NewTabHint = () => <span className="sr-only">(opens in new tab)</span>;

/** Collapsible section, styled like the advanced options in Export and Share. */
const Disclosure = ({ title, children }) => (
  <details className="group">
    <summary className="flex items-center gap-2 w-fit text-base font-semibold text-titles cursor-pointer select-none list-none [&::-webkit-details-marker]:hidden">
      <ChevronRight className="w-4 h-4 transition-transform group-open:rotate-90" aria-hidden="true" />
      {title}
    </summary>
    <div className="mt-4">{children}</div>
  </details>
);

/** Info dialog: Escape, a click outside and Close all just close it. */
const AboutDialog = ({ isOpen, onClose }) => {
  const { focusChart } = useGraphContext();
  const [statusMessage, announceStatus] = useStatusMessage();

  const closeDialog = () => {
    onClose();
    setTimeout(() => focusChart(), 100);
  };

  const handleExternalLink = (url, description) => {
    window.open(url, '_blank', 'noopener,noreferrer');
    announceStatus(`Opening ${description} in new tab`);
  };

  return (
    <Dialog open={isOpen} onClose={closeDialog} className="relative">
      <div className="fixed inset-0 bg-overlay" aria-hidden="true" />
      <div className="dialog-container">
        <DialogPanel className="dialog-panel w-full max-w-2xl bg-background border border-border rounded-lg shadow-lg">
          <div className="dialog-body">
            <div className="p-6 pb-4">
              <DialogTitle className="text-lg font-bold text-titles">
                About AudioFunctions+
              </DialogTitle>
              <Description className="text-descriptions">
                Information about the project, developers, and licensing
              </Description>
            </div>

            {/* Live region for status announcements */}
            <div aria-live="polite" aria-atomic="true" className="sr-only" role="status">
              {statusMessage}
            </div>

            <div className="px-6 pt-1 pb-4 space-y-6">
              {/* EU Funding Info */}
              <div
                className="border rounded-lg p-4"
                style={{
                  backgroundColor: 'color-mix(in srgb, var(--af-primary), transparent 95%)',
                  borderColor: 'color-mix(in srgb, var(--af-primary), transparent 85%)'
                }}
              >
                <div className="flex items-start gap-3">
                  {/* Project Logo */}
                  <div className="w-12 h-12 flex-shrink-0 mt-0.5">
                    <img
                      src="/logo.svg"
                      alt="SONAIRGRAPH Project Logo"
                      className="w-full h-full object-contain"
                      onError={(e) => {
                        // Fallback to Globe icon if logo fails to load
                        e.target.style.display = 'none';
                        e.target.nextElementSibling.style.display = 'block';
                      }}
                    />
                    <Globe
                      className="w-12 h-12 hidden"
                      style={{ color: 'var(--af-primary)' }}
                      aria-hidden="true"
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <h2 className="text-base font-semibold text-titles mb-2">
                      SONAIRGRAPH
                    </h2>
                    <p className="text-sm text-descriptions mb-3">
                      Audiofunctions+ is part of the SONAIRGRAPH project, which is co-funded by the European Union.
                    </p>
                    <div className="flex flex-wrap gap-3">
                      <button
                        type="button"
                        onClick={() => handleExternalLink('https://www.sonairgraph.unito.it/', 'project information site')}
                        className="inline-flex items-center gap-2 text-sm text-primary hover:opacity-80 underline transition-opacity"
                      >
                        <ExternalLink className="w-3 h-3" aria-hidden="true" />
                        Project Information
                        <NewTabHint />
                      </button>

                      <button
                        type="button"
                        onClick={() => handleExternalLink('https://github.com/SONAIRGRAPH/audiofunctions-plus', 'GitHub repository')}
                        className="btn-secondary inline-flex items-center gap-2"
                      >
                        <Github className="w-4 h-4" aria-hidden="true" />
                        View on GitHub
                        <NewTabHint />
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Universities */}
              <div>
                <h2 className="font-semibold text-titles mb-3">Participating Universities in Development</h2>
                <div className="space-y-2 text-descriptions text-sm">
                  <div className="ml-2">
                    <span><strong>Lead of Development and Testing:</strong> Karlsruhe Institute of Technology (KIT)</span>
                  </div>
                  <div className="ml-2">
                    <span><strong>Partner:</strong> University of Torino (UniTo)</span>
                  </div>
                  <div className="ml-2">
                    <span><strong>Partner:</strong> University of Granada (UGR)</span>
                  </div>
                  <div className="ml-2">
                    <span><strong>Partner:</strong> Masaryk University</span>
                  </div>
                </div>

                <br />

                {/* Development Team */}
                <h3 className="font-semibold text-titles mb-3">Developers</h3>
                <div className="space-y-2 text-descriptions text-sm">
                  <div className="ml-2">
                    <span><strong>Lukas Schölch</strong> (KIT)</span>
                  </div>
                  <div className="ml-2">
                    <span><strong>Mattia Ducci</strong> (UniTo)</span>
                  </div>
                  <div className="ml-2">
                    <span><strong>Pedro A García Sánchez</strong> (UGR)</span>
                  </div>
                  <div className="ml-2">
                    <span><strong>Ondřej Nečas</strong> (Masaryk University)</span>
                  </div>
                </div>

                <br />
                <p>
                  <span className="font-semibold">Copyright:</span> © 2025 AudioFunctions+ Development Team
                </p>
              </div>

              {/* License */}
              <div className="border-t border-border pt-4">
                <Disclosure title="License">
                  <div className="space-y-2 text-descriptions text-sm">
                    <p>
                      <strong>AGPL-3.0 license</strong>
                    </p>

                    <div className="bg-elem-background border border-border rounded p-3 mt-3">
                      <p className="text-xs text-descriptions mb-2">
                        <strong>Key provisions:</strong>
                      </p>
                      <ul className="text-xs text-descriptions list-disc list-inside space-y-1 mb-3">
                        <li><strong>Freedom to use</strong> — You can run the program for any purpose</li>
                        <li><strong>Freedom to study and modify</strong> — You can study how the program works and change it</li>
                        <li><strong>Freedom to redistribute</strong> — You can redistribute copies of the original program</li>
                        <li><strong>Freedom to distribute modifications</strong> — You can distribute copies of your modified versions</li>
                        <li><strong>Network copyleft</strong> — If you run a modified version on a server, you must provide source code to users</li>
                      </ul>
                      <p className="text-xs text-descriptions mb-2">
                        <strong>Requirements when redistributing or modifying:</strong>
                      </p>
                      <ul className="text-xs text-descriptions list-disc list-inside space-y-1 mb-3">
                        <li>Preserve copyright notices and license information</li>
                        <li>Provide source code (including any modifications)</li>
                        <li>Use the same AGPL v3 license for derivative works</li>
                        <li>Provide source code to users of network services based on this software</li>
                      </ul>

                      {/* License Requirements */}
                      <div className="mt-4 p-3 bg-background border border-border rounded">
                        <p className="text-xs text-descriptions font-semibold mb-2">License Compliance:</p>
                        <p className="text-xs text-descriptions mb-2">
                          When using, modifying, or redistributing this software, you must:
                        </p>
                        <ul className="text-xs text-descriptions list-disc list-inside space-y-1 mb-3">
                          <li>Include the original copyright notice and license text</li>
                          <li>Make source code available under AGPL v3</li>
                          <li>Indicate any changes made to the original</li>
                          <li>Provide source code to network service users</li>
                        </ul>
                        <div className="bg-elem-background border border-border rounded p-2 font-mono text-xs text-descriptions break-words">
                          "AudioFunctions+ - Copyright © 2025 AudioFunctions+ Development Team. Licensed under AGPL-3.0."
                        </div>
                        <p className="text-xs text-descriptions mt-2">
                          <strong>Important:</strong> The AGPL v3 ensures that all derivative works and network services remain free and open source.
                        </p>
                      </div>

                      <div className="mt-3 pt-2 border-t border-border">
                        <button
                          type="button"
                          onClick={() => handleExternalLink('https://www.gnu.org/licenses/agpl-3.0.html', 'AGPL-3.0 license details')}
                          className="inline-flex items-center gap-1 text-xs text-primary hover:opacity-80 underline transition-opacity"
                        >
                          <ExternalLink className="w-3 h-3" aria-hidden="true" />
                          View Full License
                          <NewTabHint />
                        </button>
                      </div>
                    </div>
                  </div>
                </Disclosure>
              </div>

              {/* Third-party Libraries */}
              <Disclosure title="Third-party Libraries">
                <div className="text-sm text-descriptions">
                  <p className="mb-2">AudioFunctions+ is built with the following open-source libraries:</p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {LIBRARIES.map(({ name, purpose, url, host }) => (
                      <div key={name} className="bg-elem-background border border-border rounded p-3">
                        <strong className="text-titles">{name}</strong><br />
                        <span className="text-xs text-descriptions">{purpose}</span><br />
                        <button
                          type="button"
                          onClick={() => handleExternalLink(url, `${name} website`)}
                          className="text-xs text-primary hover:opacity-80 underline transition-opacity"
                        >
                          {host}
                          <NewTabHint />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </Disclosure>

              {/* Version Info */}
              <div>
                <h2 className="font-semibold text-titles mb-3">Version Information</h2>
                <div className="text-sm text-descriptions space-y-1">
                  <p><strong>Version:</strong> {packageJson.version}</p>
                  <p><strong>Build Date:</strong> {new Date().toLocaleDateString()}</p>
                </div>
              </div>
            </div>
          </div>

          {/* Footer */}
          <div className="px-6 py-4 border-t border-border flex justify-end">
            <button type="button" onClick={closeDialog} className="btn-primary">
              Close
            </button>
          </div>
        </DialogPanel>
      </div>
    </Dialog>
  );
};

export default AboutDialog;
