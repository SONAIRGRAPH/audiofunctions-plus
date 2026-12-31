import React, { useState, useEffect, useRef } from "react";
import { Description, Dialog, DialogPanel, DialogTitle } from "@headlessui/react";
import { ChevronLeft, ChevronRight, Check, BookOpen, GraduationCap, MoveHorizontal, AudioLines, Bell, Headphones, Command, Speech, Focus } from "lucide-react";
import { useGraphContext } from "../../../context/GraphContext";
import { hotkeyFor } from "../hotkeys";
import { shortcutGlyphs, shortcutSpeech } from "../command-palette/shortcuts";
import { THEME_MODES, themeFamilyOf, getTheme, getThemeMode, selectThemeFamily, selectThemeMode, setTheme } from "../../../utils/theme";
import { PalettePicker, SegmentedOptions } from "./SettingControls";
import { FONT_AXIS, TEXT_SIZE_AXIS, MODE_LABELS, optionsOf } from "./appearanceAxes";

// TODO: set the links
const LINKS = {
  functionsIntro: null,
  earcons: null,
  guide: null,
};

/** Visible text plus a hint for screen readers that a new tab opens. */
const NewTabHint = () => <span className="sr-only">(opens in new tab)</span>;

const LinkButton = ({ url, icon, children }) => (
  <button
    type="button"
    onClick={() => url && window.open(url, '_blank', 'noopener,noreferrer')}
    className="btn-secondary flex items-center gap-2"
  >
    {icon}
    {children}
    <NewTabHint />
  </button>
);

/**
 * Keys as the palette shows them: glyphs on screen, spelled out for screen
 * readers. `combos` are alternatives ("← or →"), each one a key combination.
 */
const Keys = ({ combos }) => (
  <>
    {combos.map((combo, index) => (
      <React.Fragment key={combo.join("+")}>
        {index > 0 && (
          <>
            <span aria-hidden="true"> / </span>
            <span className="sr-only"> or </span>
          </>
        )}
        <kbd className="kbd" aria-hidden="true">{shortcutGlyphs(combo)}</kbd>
        <span className="sr-only">{shortcutSpeech(combo)}</span>
      </React.Fragment>
    ))}
  </>
);

/** Keys of commands from the hotkey table, so the list follows it. */
const CommandKeys = ({ ids }) => <Keys combos={ids.map(hotkeyFor)} />;

/** Collapsible section, styled like the one in About. */
const Disclosure = ({ title, children }) => (
  <details className="group">
    <summary className="flex items-center gap-2 w-fit font-semibold text-titles cursor-pointer select-none list-none [&::-webkit-details-marker]:hidden">
      <ChevronRight className="w-4 h-4 transition-transform group-open:rotate-90" aria-hidden="true" />
      {title}
    </summary>
    <div className="mt-3">{children}</div>
  </details>
);

/**
 * Icon on a disc in the colors of the primary button (.icon-badge in
 * components.css), so it follows every theme.
 */
const IconBadge = ({ icon: IconComponent }) => (
  <span className="inline-flex items-center justify-center w-11 h-11 shrink-0 rounded-full icon-badge" aria-hidden="true">
    {React.createElement(IconComponent, { className: "w-6 h-6" })}
  </span>
);

/** One part of the sound, as a card: icon, name, what it tells you. */
const SoundCard = ({ icon, title, children }) => (
  <li className="shortcut-reference-box flex flex-col gap-2">
    <IconBadge icon={icon} />
    <h3 className="font-semibold text-titles">{title}</h3>
    <p className="text-sm text-descriptions">{children}</p>
  </li>
);

/** A card of keys, each right before what it does. */
const KeyGroup = ({ title, rows }) => (
  <div className="shortcut-reference-box">
    <h2 className="text-titles font-semibold mb-1">{title}</h2>
    <ul className="divide-y divide-border">
      {rows.map(([keys, text]) => (
        <li key={text} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-2 last:pb-0">
          <span className="whitespace-nowrap">{keys}</span>
          <span className="text-descriptions">{text}</span>
        </li>
      ))}
    </ul>
  </div>
);

/** A labelled dropdown for one appearance axis, without its description. */
const CompactSelect = ({ axis, onChange }) => {
  const id = `welcome-${axis.pref.key}`;
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="customize-legend">{axis.label}</label>
      <div className="text-input-outer pr-1.5">
        <select
          id={id}
          value={axis.pref.get()}
          onChange={(e) => onChange(e.target.value)}
          className="grow text-input-inner"
        >
          {optionsOf(axis).map((option) => (
            <option key={option.value} value={option.value} className="bg-background text-txt">
              {option.label}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
};

/**
 * First page: the display settings people may need before they can read the
 * rest. They apply right away and are stored, as in Customize Appearance.
 */
const SetupPage = () => {
  // Preferences live outside React; bumped after every change to re-read them
  const [, setRevision] = useState(0);
  const apply = (change) => {
    change();
    setRevision((revision) => revision + 1);
  };

  const palette = getTheme();
  // Standalone themes have no light or dark variant
  const hasModes = Boolean(themeFamilyOf(palette));

  return (
    <div className="@container space-y-6">
      <p className="text-titles text-lg">
        First, set up the display the way you read best.
      </p>

      <SegmentedOptions
        name="welcome-mode"
        legend="Light or dark"
        options={THEME_MODES.map((value) => ({ value, label: MODE_LABELS[value] }))}
        value={getThemeMode()}
        onChange={(value) => apply(() => selectThemeMode(value))}
        disabled={!hasModes}
      />

      <fieldset>
        <legend className="customize-legend">Color palette</legend>
        <PalettePicker
          name="welcome-palette"
          palette={palette}
          mode={getThemeMode()}
          onFamily={(family) => apply(() => selectThemeFamily(family.id))}
          onStandalone={(theme) => apply(() => setTheme(theme.id))}
          compact
        />
      </fieldset>

      <div className="grid gap-4 @md:grid-cols-2">
        <CompactSelect axis={FONT_AXIS} onChange={(value) => apply(() => FONT_AXIS.pref.set(value))} />
        <CompactSelect axis={TEXT_SIZE_AXIS} onChange={(value) => apply(() => TEXT_SIZE_AXIS.pref.set(value))} />
      </div>

      <p className="text-descriptions">
        More options, such as spacing and line width, are in Customize Appearance. Open it any time from the command palette.
      </p>
    </div>
  );
};

const PAGES = [
  {
    title: "Welcome to AudioFunctions+",
    content: <SetupPage />,
  },
  {
    title: "Hear the graph",
    content: (
      <div className="@container space-y-6">
        <p className="text-titles text-lg">
          AudioFunctions+ lets you hear the graph of a function. A cursor sits on the graph and sounds its value at that point.
          Move it with the arrow keys or the mouse, or press <CommandKeys ids={["play-function-space"]} /> to start playback from the cursor.
        </p>

        <div>
          <h2 className="text-titles font-semibold mb-3">What you hear</h2>
          <ul className="grid gap-3 @xl:grid-cols-3">
            <SoundCard icon={AudioLines} title="Pitch is the y value">
              Higher values sound higher, lower values lower.
            </SoundCard>
            <SoundCard icon={MoveHorizontal} title="Stereo is the x position">
              Left in the chart is left in your ears, right is right.
            </SoundCard>
            <SoundCard icon={Bell} title="Earcons and noise">
              Short sounds mark events like edges or landmarks. Noise means y is below zero.
            </SoundCard>
          </ul>
        </div>

        <div className="info-box flex gap-3 items-center" role="note">
          <IconBadge icon={Headphones} />
          <p className="text-descriptions">
            <strong>Use headphones</strong>, ideally wired ones. Stereo only works with two ears, and Bluetooth can delay the sound. If some sounds are too loud or too quiet, adjust them in the audio mixer.
          </p>
        </div>

        <Disclosure title="How the view changes the sound">
          <ul className="list-disc pl-5 space-y-2 text-descriptions">
            <li>You hear what you see: only the part of the graph that is in view. Press <CommandKeys ids={["show-view-bounds"]} /> to hear which x and y ranges are visible.</li>
            <li>Pitch follows the view: the bottom edge is the lowest tone, the top edge the highest. After zooming or panning, the same value can sound different.</li>
            <li>Where no graph is drawn at the cursor, there is no tone either, but a short earcon. This happens where the graph runs out of view or the function is not defined. Leaving or returning to the visible graph through the top or bottom edge has its own cue.</li>
            <li>Zoom with <CommandKeys ids={["zoom-in", "zoom-out"]} />, pan with <CommandKeys ids={["pan-up", "pan-left", "pan-down", "pan-right"]} />, and reset the view with <CommandKeys ids={["reset-view"]} />.</li>
          </ul>
        </Disclosure>

        <div className="flex flex-wrap gap-3">
          <LinkButton url={LINKS.functionsIntro} icon={<GraduationCap className="w-4 h-4" aria-hidden="true" />}>Introduction to functions</LinkButton>
          <LinkButton url={LINKS.earcons} icon={<BookOpen className="w-4 h-4" aria-hidden="true" />}>All earcons</LinkButton>
        </div>
      </div>
    )
  },
  {
    title: "Keys to get started",
    content: (
      <div className="@container space-y-4">
        <div className="info-box flex flex-col @sm:flex-row gap-3 @sm:gap-4 @sm:items-start" role="note">
          <IconBadge icon={Command} />
          <div className="space-y-2">
            <h2 className="text-titles font-semibold">Everything is in the command palette</h2>
            <p className="text-descriptions">
              Press <Keys combos={[["Mod", "K"]]} /> to find every feature, including this introduction and the navigation help. Each command shows its key, and <Keys combos={[["F1"]]} /> explains it. Have a look around!
            </p>
          </div>
        </div>

        <KeyGroup
          title="Moving around the graph"
          rows={[
            [<CommandKeys ids={["cursor-left", "cursor-right"]} />, "Move the cursor step by step"],
            [<Keys combos={[["Shift", "ArrowLeft"], ["Shift", "ArrowRight"]]} />, "Glide along the graph"],
            [<CommandKeys ids={["play-function-space"]} />, "Play or pause from the cursor"],
            [<CommandKeys ids={["pan-up", "pan-left", "pan-down", "pan-right"]} />, "Move the view"],
          ]}
        />

        <LinkButton url={LINKS.guide} icon={<BookOpen className="w-4 h-4" aria-hidden="true" />}>Full user guide</LinkButton>
      </div>
    )
  },
  {
    title: "One last thing: focus on the graph",
    content: (
      <div className="@container space-y-4">
        <p className="text-titles text-lg">
          The keys for moving around only work while the graph has focus.
        </p>

        <div className="info-box flex flex-col @sm:flex-row gap-3 @sm:gap-4 @sm:items-start" role="note">
          <IconBadge icon={Focus} />
          <div className="space-y-2">
            <h2 className="text-titles font-semibold">How to tell</h2>
            <ul className="list-disc pl-5 space-y-1 text-descriptions">
              <li>On screen, the graph has a highlighted frame.</li>
              <li>Screen readers announce “Interactive graph”.</li>
              <li>Get there with Tab or a click. After a dialog or the command palette closes, focus goes back to the graph.</li>
            </ul>
          </div>
        </div>

        <div className="info-box flex flex-col @sm:flex-row gap-3 @sm:gap-4 @sm:items-start" role="note">
          <IconBadge icon={Speech} />
          <div className="space-y-2">
            <h2 className="text-titles font-semibold">For screen reader users</h2>
            <p className="text-descriptions">
              On the graph, your screen reader should switch to focus mode by itself. If the keys do not reach the graph, for example because of your settings, switch it yourself:
            </p>
            <ul className="list-disc pl-5 space-y-1 text-descriptions">
              <li>NVDA: <kbd className="kbd">NVDA+Space</kbd> turns on focus mode</li>
              <li>JAWS: <kbd className="kbd">Insert+Z</kbd> turns off the virtual cursor, like forms mode</li>
            </ul>
            <p className="text-descriptions">
              In JAWS, use <Keys combos={[["J"], ["L"]]} /> if the arrow keys do not move the cursor.
            </p>
          </div>
        </div>
      </div>
    )
  }
];

/**
 * The tutorial. Opened by hand (F1, palette), Escape, a click outside, Skip
 * and Finish close it. Opened automatically on the first visit, only Finish
 * and Skip do, and Skip asks first.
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

  // On the first visit, skipping should be a decision: say how to get back
  const handleSkip = () => {
    if (isAutoOpened && !window.confirm(
      "Skip the introduction?\n\n" +
      "It can be important to unsderstand this application. " +
      `To open it again, press F1 on the graph or search for "Help" in the command palette (${shortcutGlyphs(["Mod", "K"])}).`
    )) return;
    handleClose();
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

              <button type="button" onClick={handleSkip} className="btn-secondary">
                Skip
              </button>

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
