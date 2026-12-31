import React, { useEffect, useRef, useState } from "react";
import * as Tone from "tone";
import { useGraphContext } from "../../context/GraphContext";
import { useInstruments } from "../../context/InstrumentsContext";
import { useDialog } from "../../context/DialogContext";
import { useMixer, CLARINET_OCTAVE_SHIFT } from "../../context/MixerContext";
import { GLOBAL_FREQUENCY_RANGE, InstrumentFrequencyType } from "../../config/instruments";
import {
  getActiveFunctions,
  getFunctionById,
  isFunctionActiveN,
  getFunctionInstrumentN,
  getFunctionIndexById,
  getLandmarksN
} from "../../utils/graphObjectOperations";
import audioSampleManager from "../../utils/audioSamples";
import landmarkEarconManager from "../../utils/landmarkEarcons";
import { horizontalEdge, resolveBorderEvent } from "../../utils/boundaryGeometry";
import { resolveBoundaryEnter, resolveBoundaryExit } from "../../utils/verticalBoundary";
import { landmarkWindows, resolveLandmarkHit, LANDMARK_COOLDOWN_MS } from "../../utils/landmarkGeometry";
import mixerBus, { MIXER_GROUPS, MIXER_CHANNELS } from "../../audio/mixerBus";
import { builtInLevelDb } from "../../audio/mixerCatalog";

const GraphSonification = () => {
  const {
    cursorCoords,
    graphBounds,
    verticalBoundaryXs,
    functionDefinitions,
    stepSize, // <-- get stepSize from context
    PlayFunction, // <-- get PlayFunction to detect exploration mode
    explorationMode, // <-- get exploration mode for robust detection
    isShiftPressed, // <-- get Shift key state
    discreteBatchValidStartX // <-- get valid start X position for discrete batch sonification
  } = useGraphContext();
  const { isOutputOpen, isIdleFading, isPreviewing, AUDIO_IDLE_FADE_DURATION_MS, clarinetOctave } = useMixer();

  // Refs to track previous states for event detection
  const prevCursorCoordsRef = useRef(new Map()); // Previous x/y of each function, for boundary-exit steps
  const prevXSignRef = useRef(new Map()); // Track previous x coordinate signs for y-axis intersection
  const boundaryTriggeredRef = useRef(new Map()); // Track if boundary event was recently triggered to avoid spam
  const yAxisTriggeredRef = useRef(new Map()); // Track if y-axis intersection was recently triggered
  const prevLandmarkPositionsRef = useRef(new Map()); // Track previous cursor positions for landmark crossing detection
  const lastTickIndexRef = useRef(null); // Track last ticked index
  const tickSynthRef = useRef(null); // Reference to tick synth
  const tickChannelRef = useRef(null); // Reference to tick channel for panning
  const masterGainRef = useRef(null); // Gain 1/0 from the mixer master gate, feeds the limiter
  const limiterRef = useRef(null); // Last node before Destination; catches clipping from mixer boosts
  const chartBorderLastPlayedRef = useRef(0); // When the chart border earcon last sounded
  const borderEdgeRef = useRef(null); // Horizontal border the cursor currently occupies: "left" | "right" | null
  const openingEdgeSeededRef = useRef(false); // Opening placement on the left edge is not a navigation into it

  const { getInstrumentByName } = useInstruments();
  const { isEditFunctionDialogOpen } = useDialog();
  const instrumentsRef = useRef(new Map()); // Map to store instrument references
  const channelsRef = useRef(new Map()); // Map to store channel references
  const knownFunctionIdsRef = useRef(new Set()); // Function ids of the last channel setup, to detect deletions
  const lastScheduledTimeRef = useRef(new Map()); // functionId -> last time scheduled on that instrument's Tone timeline
  const lastPitchClassesRef = useRef(new Map()); // Map to store last pitch class for discrete instruments
  const pinkNoiseRef = useRef(null); // Reference to pink noise synthesizer
  const [forceRecreate, setForceRecreate] = useState(false); // State to force recreation of sonification pipeline
  const batchResetDoneRef = useRef(false); // Track if batch reset has been done
  const prevActiveFunctionIdsRef = useRef(new Set()); // Track previously active function IDs to detect function switches
  const batchStartEarconPlayedRef = useRef(false); // Track if chart_border_start earcon has been played for current batch
  const wasAtBatchStartEdgeRef = useRef(false); // Track if cursor was at the batch start edge on the previous tick
  const prevOutputOpenRef = useRef(isOutputOpen);
  const PINK_NOISE_PREVIEW_S = 1;
  const FUNCTION_TONE_PREVIEW_S = 0.8;
  const PREVIEW_TAIL_MS = 3000;
  // Latest version of previewFunctionTone; the preview registered with the
  // mixer outlives renders, so it calls through this ref.
  const previewFunctionToneRef = useRef(null);

  // Connect a Tone.Channel through its dedicated mixer gain into the instruments group
  const connectInstrumentChannelToMixer = (functionId, channel, label) => {
    const mixerGain = mixerBus.ensureChannel(
      MIXER_CHANNELS.instrument(functionId),
      MIXER_GROUPS.instruments,
      label || `Instrument ${functionId}`
    );
    channel.disconnect();
    channel.connect(mixerGain);
  };

  // Mixer groups feed the master gain. SonificationMuteController
  // (P, AUTO idle, command palette / dialogs) drives the target; the graph keeps running.
  // The limiter is the last node before the audio device: the mixer can boost
  // quiet sounds, and several loud ones at once must not clip.
  useEffect(() => {
    if (!masterGainRef.current) {
      limiterRef.current = new Tone.Limiter(-1).toDestination();
      masterGainRef.current = new Tone.Gain(0).connect(limiterRef.current);
      mixerBus.initialize(masterGainRef.current);
      audioSampleManager.reconnectAllToMixer();
    }

    return () => {
      if (masterGainRef.current) {
        masterGainRef.current.dispose();
        masterGainRef.current = null;
      }
      if (limiterRef.current) {
        limiterRef.current.dispose();
        limiterRef.current = null;
      }
    };
  }, []);

  // Apply master gate: immediate open/close, or a linear idle fade-out
  // over AUDIO_IDLE_FADE_DURATION_MS at the end of the AUTO idle window.
  // cancelScheduledValues() snaps back to the last setValueAtTime (full volume),
  // which caused a brief blip after the fade; hold the current automated value.
  useEffect(() => {
    const masterGain = masterGainRef.current;
    if (!masterGain) return;

    const param = masterGain.gain;
    const now = Tone.now();
    if (typeof param.cancelAndHoldAtTime === "function") {
      param.cancelAndHoldAtTime(now);
    } else {
      const held = param.value;
      param.cancelScheduledValues(now);
      param.setValueAtTime(held, now);
    }

    if (!isOutputOpen) {
      param.setValueAtTime(0, now);
      return;
    }

    if (isIdleFading) {
      param.linearRampToValueAtTime(0, now + AUDIO_IDLE_FADE_DURATION_MS / 1000);
      return;
    }

    param.setValueAtTime(1, now);
  }, [isOutputOpen, isIdleFading, AUDIO_IDLE_FADE_DURATION_MS]);

  // Initialize tick synth
  useEffect(() => {
    if (!tickSynthRef.current) {
      tickSynthRef.current = new Tone.MembraneSynth({
        pitchDecay: 0.001,
        octaves: 1,
        envelope: {
          attack: 0,
          decay: 0.05,
          sustain: 0,
          release: 0
        },
        volume: builtInLevelDb(MIXER_CHANNELS.tick) // Built-in level, set in mixerCatalog.js
      });

      // Create a channel for the tick synth to handle panning
      tickChannelRef.current = new Tone.Channel({
        pan: 0,
        volume: 0
      });

      const tickMixerGain = mixerBus.ensureChannel(
        MIXER_CHANNELS.tick,
        MIXER_GROUPS.earcons,
        "Tick"
      );
      tickChannelRef.current.connect(tickMixerGain);

      // Connect tick synth to its channel
      tickSynthRef.current.connect(tickChannelRef.current);
    }

    // Mixer dialog preview: one centered tick, same note as while moving
    const unregisterPreview = mixerBus.registerPreview(MIXER_CHANNELS.tick, () => {
      if (tickChannelRef.current) tickChannelRef.current.pan.value = 0;
      tickSynthRef.current?.triggerAttackRelease("C6", "16n");
    });

    return () => {
      unregisterPreview();
      if (tickSynthRef.current) {
        tickSynthRef.current.dispose();
        tickSynthRef.current = null;
      }
      if (tickChannelRef.current) {
        tickChannelRef.current.disconnect();
        tickChannelRef.current.dispose();
        tickChannelRef.current = null;
      }
      mixerBus.disposeChannelAudio(MIXER_CHANNELS.tick);
    };
  }, []);

  // Initialize pink noise synthesizer
  useEffect(() => {
    if (!pinkNoiseRef.current) {
      pinkNoiseRef.current = new Tone.Noise("pink");
      // Low background level, set in mixerCatalog.js
      pinkNoiseRef.current.volume.value = builtInLevelDb(MIXER_CHANNELS.pinkNoise);
      const noiseMixerGain = mixerBus.ensureChannel(
        MIXER_CHANNELS.pinkNoise,
        MIXER_GROUPS.noise,
        "Pink noise"
      );
      pinkNoiseRef.current.connect(noiseMixerGain);
    }

    // Mixer dialog preview: one second of noise, unless it is already running
    const unregisterPreview = mixerBus.registerPreview(MIXER_CHANNELS.pinkNoise, () => {
      const noise = pinkNoiseRef.current;
      if (!noise || noise.state === "started") return;
      noise.start();
      noise.stop(Tone.now() + PINK_NOISE_PREVIEW_S);
    });

    return () => {
      unregisterPreview();
      if (pinkNoiseRef.current) {
        pinkNoiseRef.current.dispose();
        pinkNoiseRef.current = null;
      }
      mixerBus.disposeChannelAudio(MIXER_CHANNELS.pinkNoise);
    };
  }, []);

  // Prepare sample and landmark playback. The Web Audio context is started later
  // from a user gesture (ensureToneStarted), not on mount.
  useEffect(() => {
    const initializeAudioSystems = async () => {
      try {
        await audioSampleManager.initialize();
        await landmarkEarconManager.initialize();
      } catch (error) {
        console.error("Failed to initialize audio systems:", error);
      }
    };

    initializeAudioSystems();

    return () => {
      // Cleanup audio systems
      audioSampleManager.dispose();
      landmarkEarconManager.dispose();
    };
  }, []);

  // Initialize channels for all functions
  useEffect(() => {
    // Check if we need to force recreation of the entire pipeline
    if (forceRecreate) {
      // console.log("Forcing recreation of channels");

      // Dispose all existing channels (keep mixer mute/volume state)
      channelsRef.current.forEach((channel, functionId) => {
        channel.dispose();
        mixerBus.disposeChannelAudio(MIXER_CHANNELS.instrument(functionId));
      });
      channelsRef.current.clear();
    }

    // Create or update channels for each function
    functionDefinitions.forEach((func, index) => {
      const functionId = func.id;
      if (!channelsRef.current.has(functionId)) {
        const channel = new Tone.Channel({
          pan: 0,
          mute: !isFunctionActiveN(functionDefinitions, index),
          volume: 0
        });

        // Route through dedicated mixer gain → instruments group → master
        const label = func.functionName || `Function ${index + 1}`;
        connectInstrumentChannelToMixer(functionId, channel, label);

        channelsRef.current.set(functionId, channel);
      } else {
        // Update existing channel's mute state (function visibility, not mixer mute)
        const channel = channelsRef.current.get(functionId);
        if (channel) {
          channel.mute = !isFunctionActiveN(functionDefinitions, index);
        }
      }
    });

    // Clean up deleted functions. The cleanup below empties channelsRef before
    // every run, so deletions are detected against the ids of the previous run
    // instead. A deleted function also loses its mixer level: new functions
    // reuse the lowest free id (f1, f2, …) and must not inherit it. Editing a
    // function keeps its id and therefore its level.
    knownFunctionIdsRef.current.forEach(functionId => {
      if (getFunctionById(functionDefinitions, functionId)) return;
      const channel = channelsRef.current.get(functionId);
      if (channel) {
        channel.disconnect();
        channel.dispose();
      }
      channelsRef.current.delete(functionId);
      mixerBus.removeChannel(MIXER_CHANNELS.instrument(functionId));
    });
    knownFunctionIdsRef.current = new Set(functionDefinitions.map(func => func.id));

    return () => {
      channelsRef.current.forEach((channel, functionId) => {
        channel.disconnect();
        channel.dispose();
        // Keep mixer state across React effect re-runs; drop only Tone nodes
        mixerBus.disposeChannelAudio(MIXER_CHANNELS.instrument(functionId));
      });
      channelsRef.current.clear();
    };
  }, [functionDefinitions, forceRecreate]);

  // Manage instruments and their connections
  useEffect(() => {
    // Check if we need to force recreation of the entire pipeline
    if (forceRecreate) {
      // console.log("Forcing recreation of sonification pipeline");

      // Dispose all existing instruments
      instrumentsRef.current.forEach(instrument => {
        if (instrument.dispose) {
          instrument.dispose();
        }
      });
      instrumentsRef.current.clear();
      lastScheduledTimeRef.current.clear();

      // Clear last pitch classes
      lastPitchClassesRef.current.clear();

      // Reset batch exploration tracking
      batchResetDoneRef.current = false;

      // Reset the flag
      setForceRecreate(false);
    }

    const activeFunctions = getActiveFunctions(functionDefinitions);

    // Clean up unused instruments
    Array.from(instrumentsRef.current.keys()).forEach(functionId => {
      if (!getFunctionById(functionDefinitions, functionId)) {
        if (instrumentsRef.current.get(functionId)) {
          instrumentsRef.current.get(functionId).dispose();
        }
        instrumentsRef.current.delete(functionId);
        lastScheduledTimeRef.current.delete(functionId);
      }
    });

    // Set up instruments for active functions
    const unregisterPreviews = [];
    activeFunctions.forEach(func => {
      if (!instrumentsRef.current.has(func.id)) {
        const functionIndex = getFunctionIndexById(functionDefinitions, func.id);
        const instrumentConfig = getInstrumentByName(getFunctionInstrumentN(functionDefinitions, functionIndex));
        if (instrumentConfig && instrumentConfig.createInstrument) {
          const instrument = instrumentConfig.createInstrument();
          instrumentsRef.current.set(func.id, instrument);

          // Connect to channel
          const channel = channelsRef.current.get(func.id);
          if (channel) {
            instrument.connect(channel);

            // Special case for organ
            if (getFunctionInstrumentN(functionDefinitions, functionIndex) === 'organ') {
              instrument.start();
            }
          }
        }
      }
    });

    // Every function gets a preview; inactive ones use a temporary instrument
    functionDefinitions.forEach((func) => {
      unregisterPreviews.push(
        mixerBus.registerPreview(MIXER_CHANNELS.instrument(func.id), () =>
          previewFunctionToneRef.current?.(func.id)
        )
      );
    });

    return () => {
      unregisterPreviews.forEach((unregister) => unregister());
      instrumentsRef.current.forEach(instrument => {
        if (instrument.dispose) {
          instrument.dispose();
        }
      });
      instrumentsRef.current.clear();
      lastScheduledTimeRef.current.clear();
    };
  }, [functionDefinitions, getInstrumentByName, forceRecreate]);

  // Reset lastPitchClass for functions that just became active (for discrete sonification)
  useEffect(() => {
    if (isEditFunctionDialogOpen) return;

    // Get currently active function IDs
    const activeFunctionIds = new Set(
      functionDefinitions
        .filter(func => func.isActive)
        .map(func => func.id)
    );

    // Find functions that just became active (were not active before but are now)
    const newlyActiveFunctionIds = Array.from(activeFunctionIds).filter(
      functionId => !prevActiveFunctionIdsRef.current.has(functionId)
    );

    // Reset lastPitchClass for newly active functions to ensure note plays on function switch
    newlyActiveFunctionIds.forEach(functionId => {
      lastPitchClassesRef.current.delete(functionId);
      // console.log(`Function ${functionId} just became active - resetting lastPitchClass for discrete sonification`);
    });

    // Update the previous active function IDs (create a new Set to avoid mutation issues)
    prevActiveFunctionIdsRef.current = new Set(activeFunctionIds);
  }, [functionDefinitions, isEditFunctionDialogOpen]);

  // Clean up tracking refs when functions change
  useEffect(() => {
    // Clean up tracking refs for functions that no longer exist
    const currentFunctionIds = new Set(functionDefinitions.map(func => func.id));

    Array.from(prevCursorCoordsRef.current.keys()).forEach(functionId => {
      if (!currentFunctionIds.has(functionId)) {
        prevCursorCoordsRef.current.delete(functionId);
      }
    });

    // Clean up prevXSignRef
    Array.from(prevXSignRef.current.keys()).forEach(functionId => {
      if (!currentFunctionIds.has(functionId)) {
        prevXSignRef.current.delete(functionId);
      }
    });

    // Clean up boundaryTriggeredRef (now handles boundary-specific keys)
    Array.from(boundaryTriggeredRef.current.keys()).forEach(key => {
      const functionId = key.split('_')[0]; // Extract functionId from boundary key
      if (!currentFunctionIds.has(functionId)) {
        boundaryTriggeredRef.current.delete(key);
      }
    });

    // Clean up yAxisTriggeredRef
    Array.from(yAxisTriggeredRef.current.keys()).forEach(functionId => {
      if (!currentFunctionIds.has(functionId)) {
        yAxisTriggeredRef.current.delete(functionId);
      }
    });

    // Clean up prevActiveFunctionIdsRef
    Array.from(prevActiveFunctionIdsRef.current).forEach(functionId => {
      if (!currentFunctionIds.has(functionId)) {
        prevActiveFunctionIdsRef.current.delete(functionId);
      }
    });
  }, [functionDefinitions]);

  const calculateFrequency = (y) => {
    if (y === null || y === undefined) return null;

    const normalizedY = (y - graphBounds.yMin)/(graphBounds.yMax-graphBounds.yMin);
    const baseHz =
      GLOBAL_FREQUENCY_RANGE.min +
      normalizedY * (GLOBAL_FREQUENCY_RANGE.max - GLOBAL_FREQUENCY_RANGE.min);
    // Each octave down halves Hz (one up would double). Guitar pitch classes are unchanged.
    const shift = CLARINET_OCTAVE_SHIFT[clarinetOctave] ?? 0;
    return baseHz * 2 ** shift;
  };

  const calculatePan = (x) => {
    if (x === null || x === undefined) return 0;
    const pan = -1 + 2*(x - graphBounds.xMin)/(graphBounds.xMax-graphBounds.xMin);
    if (pan > 1) return 1;
    if (pan < -1) return -1;
    return pan;
  };

  const calculateVolume = (functionY, mouseY, graphBounds) => {
    if (mouseY === null || mouseY === undefined) {
      return 0; // Default volume when no mouse Y is available
    }

    // Calculate distance between function value and mouse Y
    const distance = Math.abs(functionY - mouseY);
    const maxDistance = graphBounds.yMax - graphBounds.yMin;

    // Normalize distance (0 = on the function, 1 = maximum distance)
    const normalizedDistance = Math.min(distance / maxDistance, 1);

    // Convert to volume: closer = louder, farther = quieter
    // Use a less steep curve for discrete sonification - linear instead of exponential
    const volume = 1 - normalizedDistance;

    // Convert to dB: volume of 1 = 0 dB (full volume), volume of 0 = -30 dB (quieter but not silent)
    const volumeDB = (volume - 1) * 30;

    return volumeDB;
  };

  const handleDiscreteSonification = (functionId, y, pan, instrumentConfig, mouseY) => {
    try {
      if (!instrumentConfig.availablePitchClasses || instrumentConfig.availablePitchClasses.length === 0) {
        return;
      }

      // Map y value to pitch class index
      const normalizedY = (y - graphBounds.yMin) / (graphBounds.yMax - graphBounds.yMin);
      const pitchClassIndex = Math.floor(normalizedY * instrumentConfig.availablePitchClasses.length);
      const clampedIndex = Math.max(0, Math.min(pitchClassIndex, instrumentConfig.availablePitchClasses.length - 1));
      const currentPitchClass = instrumentConfig.availablePitchClasses[clampedIndex];

      // Get the last pitch class for this function
      const lastPitchClass = lastPitchClassesRef.current.get(functionId);

      // Only trigger sound if pitch class has changed
      if (currentPitchClass !== lastPitchClass) {
        // Convert pitch class to frequency
        const frequency = Tone.Frequency(currentPitchClass).toFrequency();

        // Stop any current sound
        stopTone(functionId);

        // Start new sound with the actual function Y value for volume calculation
        startTone(functionId, frequency, pan, mouseY, y);

        // Update the last pitch class
        lastPitchClassesRef.current.set(functionId, currentPitchClass);
      }
    } catch (error) {
      console.warn(`Error in discrete sonification for function ${functionId}:`, error);
      // Stop the tone for this function to prevent further errors
      stopTone(functionId);
    }
  };

  // Tone's synths reject a scheduled time that is <= the last time already scheduled
  // on their internal timeline. Attack and release calls for the same instrument share
  // this one clock so repeated attacks (no release in between, continuous sonification)
  // and releases (boundary/out-of-bounds stops) never go out of order.
  const nextScheduledTime = (functionId) => {
    const now = Tone.now();
    const last = lastScheduledTimeRef.current.get(functionId) ?? 0;
    const time = Math.max(now, last + 0.001);
    lastScheduledTimeRef.current.set(functionId, time);
    return time;
  };

  const startTone = (functionId, frequency, pan, mouseY = null, functionY = null) => {
    const instrument = instrumentsRef.current.get(functionId);
    const channel = channelsRef.current.get(functionId);

    if (instrument && channel) {
      try {
        instrument.triggerAttack(frequency, nextScheduledTime(functionId));
        channel.pan.value = pan;

        // Apply volume control based on mouse distance (only when mouseY is available)
        if (mouseY !== null && mouseY !== undefined) {
          // Use provided functionY if available (for discrete sonification), otherwise calculate from frequency
          const actualFunctionY = functionY !== null ? functionY : (frequency - GLOBAL_FREQUENCY_RANGE.min) / (GLOBAL_FREQUENCY_RANGE.max - GLOBAL_FREQUENCY_RANGE.min) * (graphBounds.yMax - graphBounds.yMin) + graphBounds.yMin;
          const volumeDB = calculateVolume(actualFunctionY, parseFloat(mouseY), graphBounds);
          channel.volume.value = volumeDB;
        } else {
          // Reset to default volume when no mouse Y is available
          channel.volume.value = 0;
        }
      } catch (error) {
        console.warn(`Error starting tone for function ${functionId}:`, error);
      }
    }
  };

  const stopTone = (functionId) => {
    const instrument = instrumentsRef.current.get(functionId);
    if (instrument) {
      instrument.triggerRelease(nextScheduledTime(functionId));
    }
  };

  /**
   * Mixer dialog preview: one short tone of a function with its instrument,
   * centered, at full channel level. Pitch is the middle of the range -- the
   * middle pitch class for discrete instruments, the y center (with the
   * clarinet octave) for continuous ones.
   *
   * Usually only one function is active and has an instrument. Inactive ones
   * get a temporary instrument for the preview, wired straight into their
   * mixer channel (their Tone.Channel is muted while inactive).
   *
   * Release goes through a timer, not a scheduled time: the organ ignores
   * the time argument and would cut the tone right away.
   */
  previewFunctionToneRef.current = (functionId) => {
    const functionIndex = getFunctionIndexById(functionDefinitions, functionId);
    if (functionIndex < 0) return;
    const instrumentConfig = getInstrumentByName(getFunctionInstrumentN(functionDefinitions, functionIndex));
    if (!instrumentConfig) return;

    const pitchClasses = instrumentConfig.availablePitchClasses ?? [];
    const frequency =
      instrumentConfig.instrumentType === InstrumentFrequencyType.discretePitchClassBased && pitchClasses.length > 0
        ? Tone.Frequency(pitchClasses[Math.floor(pitchClasses.length / 2)]).toFrequency()
        : calculateFrequency((graphBounds.yMin + graphBounds.yMax) / 2);
    if (!frequency) return;

    const releaseMs = FUNCTION_TONE_PREVIEW_S * 1000;
    const instrument = instrumentsRef.current.get(functionId);
    const channel = channelsRef.current.get(functionId);

    try {
      if (instrument && channel) {
        // Active function: its own instrument, like during exploration
        channel.pan.value = 0;
        channel.volume.value = 0;
        instrument.triggerAttack(frequency, nextScheduledTime(functionId));
        setTimeout(() => stopTone(functionId), releaseMs);
        // The cursor pitch has to sound again once the preview is over
        lastPitchClassesRef.current.delete(functionId);
        return;
      }

      const output = mixerBus.getChannelInput(MIXER_CHANNELS.instrument(functionId));
      if (!output || !instrumentConfig.createInstrument) return;
      const temporary = instrumentConfig.createInstrument();
      temporary.connect(output);
      temporary.triggerAttack(frequency, Tone.now());
      setTimeout(() => {
        try {
          temporary.triggerRelease(Tone.now());
        } catch {
          // already disposed
        }
      }, releaseMs);
      // Dispose after the release tail (organ reverb rings for ~2 s)
      setTimeout(() => {
        try {
          temporary.disconnect();
          temporary.dispose();
        } catch {
          // ignore disposal races
        }
      }, releaseMs + PREVIEW_TAIL_MS);
    } catch (error) {
      console.warn(`Error previewing tone for function ${functionId}:`, error);
    }
  };

  const stopAllTones = () => {
    instrumentsRef.current.forEach((instrument, functionId) => {
      stopTone(functionId);
    });
  };

  const startPinkNoise = () => {
    if (pinkNoiseRef.current && pinkNoiseRef.current.state === "stopped") {
      pinkNoiseRef.current.start();
    }
  };

  const stopPinkNoise = () => {
    if (pinkNoiseRef.current && pinkNoiseRef.current.state === "started") {
      pinkNoiseRef.current.stop();
    }
  };

  // Main effect for processing cursor coordinates and triggering sonification
  useEffect(() => {
    // A mixer preview opens the output while the user is in the mixer dialog,
    // not exploring. Replaying the cursor position now would sound the
    // function's cursor pitch on top of the preview tone.
    if (isPreviewing) return;

    if (!cursorCoords) {
      stopAllTones();
      stopPinkNoise();
      prevCursorCoordsRef.current.clear();
      return;
    }

    // Unmute (P, overlay close, AUTO idle lift) should replay the current pitch;
    // discrete mode otherwise skips an unchanged pitch class and would stay silent.
    if (isOutputOpen && !prevOutputOpenRef.current) {
      lastPitchClassesRef.current.clear();
    }
    prevOutputOpenRef.current = isOutputOpen;

    const isBatchPlayback =
      PlayFunction.active && PlayFunction.source === "play";

    // Reset pitch classes when batch exploration starts
    if (isBatchPlayback) {
      // Reset last pitch classes every time batch exploration starts
      // This ensures that even if the same pitch would be played, it gets played again in a new batch
      if (!batchResetDoneRef.current) {
        // console.log("Batch exploration started - resetting last pitch classes for discrete sonification");
        lastPitchClassesRef.current.clear();
        // Reset y-axis intersection tracking for batch mode
        prevXSignRef.current.clear();
        yAxisTriggeredRef.current.clear();
        batchResetDoneRef.current = true;
        // Reset batch start earcon tracking
        batchStartEarconPlayedRef.current = false;
        // Playback starts parked on one edge; pre-seed it so the border earcon is not
        // fired for a position the user did not navigate to. Leaving that edge is
        // announced by chart_border_start instead.
        borderEdgeRef.current = PlayFunction.speed > 0 ? "left" : "right";
        wasAtBatchStartEdgeRef.current = true;
        chartBorderLastPlayedRef.current = Date.now();
      }
    } else {
      // Reset flags when not in batch mode or when batch stops
      batchResetDoneRef.current = false;
      batchStartEarconPlayedRef.current = false;
      wasAtBatchStartEdgeRef.current = false;
    }

    // Discrete batch: silence instruments only until the valid start X.
    // Earcons / ticks / noise stay audible (they used to share masterGain and
    // were incorrectly muted for the whole lead-in).
    if (
      discreteBatchValidStartX !== null &&
      cursorCoords &&
      cursorCoords.length > 0 &&
      explorationMode === "batch" &&
      PlayFunction.active &&
      PlayFunction.source === "play"
    ) {
      const currentX = parseFloat(cursorCoords[0].x);

      if (typeof currentX === "number" && !isNaN(currentX) && isFinite(currentX)) {
        const direction = PlayFunction.speed >= 0 ? 1 : -1;
        let gateOpen = true;
        if (direction > 0) {
          gateOpen = currentX >= discreteBatchValidStartX;
        } else {
          gateOpen = currentX <= discreteBatchValidStartX;
        }
        mixerBus.setInstrumentsGate(gateOpen ? 1 : 0);
      } else {
        mixerBus.setInstrumentsGate(1);
      }
    } else {
      mixerBus.setInstrumentsGate(1);
    }

    // Check if any active function has a y-value below zero
    const hasNegativeY = cursorCoords.some(coord => {
      const y = parseFloat(coord.y);
      return !isNaN(y) && isFinite(y) && y < 0;
    });

    // Horizontal borders depend only on x, which every cursor shares, so they are
    // resolved once per frame rather than once per function.
    // At batch start, suppress chart_border until the cursor has left the parked
    // start edge (announced by chart_border_start); then chart_border works again
    // for the rest of the run, including the opposite end.
    const suppressStartBorderEarcon =
      isBatchPlayback && !batchStartEarconPlayedRef.current;

    // The chart opens with the cursor already parked on the left edge, where B
    // playback starts. That is a resting position, so it must not sound like the
    // user just navigated into the border. Later arrivals still announce.
    if (!openingEdgeSeededRef.current && cursorCoords.length > 0 && borderEdgeRef.current === null) {
      openingEdgeSeededRef.current = true;
      const sample = cursorCoords.find(coord => Number.isFinite(parseFloat(coord.x)));
      if (sample && (sample.blockedEdge ?? null) === null) {
        const edge = horizontalEdge(parseFloat(sample.x), graphBounds, null);
        if (edge) borderEdgeRef.current = edge;
      }
    }

    const borderEdge = processHorizontalBorder(cursorCoords, {
      suppressEarcon: suppressStartBorderEarcon
    });
    const isAtBorder = borderEdge !== null;

    // Check if batch sonification is leaving the start edge (for chart_border_start earcon)
    if (isBatchPlayback && cursorCoords && cursorCoords.length > 0) {
      const startEdge = PlayFunction.speed > 0 ? "left" : "right";
      const isAtStartEdgeNow = borderEdge === startEdge;
      // If we were at the start edge before and now we're not, play the start earcon once
      if (wasAtBatchStartEdgeRef.current && !isAtStartEdgeNow && !batchStartEarconPlayedRef.current) {
        playAudioSample("chart_border_start", {
          pan: calculatePan(parseFloat(cursorCoords[0].x))
        });
        batchStartEarconPlayedRef.current = true;
      }
      wasAtBatchStartEdgeRef.current = isAtStartEdgeNow;
    }

    // Check for landmark intersections
    checkLandmarkIntersections(cursorCoords);

    checkVerticalBoundaryExits(cursorCoords);

    // Only start pink noise if there's a negative y value AND not at a boundary
    if (hasNegativeY && !isAtBorder) {
      startPinkNoise();
    } else {
      stopPinkNoise();
    }

    // Check if any functions are visible in the current interval
    const hasVisibleFunctions = cursorCoords.some(coord => {
      const y = parseFloat(coord.y);
      return !isNaN(y) && isFinite(y) && y >= graphBounds.yMin && y <= graphBounds.yMax;
    });

    // Check if any functions are out of bounds (invalid y values or outside visible bounds)
    const hasOutOfBoundsFunctions = cursorCoords.some(coord => {
      const y = parseFloat(coord.y);
      return isNaN(y) || y === undefined || y === null || !isFinite(y) ||
             y < graphBounds.yMin || y > graphBounds.yMax;
    });

    // If no functions are visible in the current interval, play no_y.mp3 and stop all tones
    if (!hasVisibleFunctions && cursorCoords.length > 0) {
      // Check if we haven't recently triggered this event to avoid spam
      const lastTriggered = boundaryTriggeredRef.current.get('no_visible_functions');
      const now = Date.now();

      if (!lastTriggered || (now - lastTriggered) > 200) { // 200ms cooldown
        // Stop all tones before playing the earcon
        stopAllTones();

        playAudioSample("no_y", {
          pan: calculatePan(parseFloat(cursorCoords[0].x))
        });
        boundaryTriggeredRef.current.set('no_visible_functions', now);
        // console.log(`No visible functions in current interval, playing no_y.mp3. cursorCoords:`, cursorCoords);
      }
    } else if (hasVisibleFunctions) {
      // Clear the no_visible_functions trigger when functions become visible again
      boundaryTriggeredRef.current.delete('no_visible_functions');

      // If some functions are out of bounds but others are visible, play no_y.mp3
      if (hasOutOfBoundsFunctions) {
        const lastTriggered = boundaryTriggeredRef.current.get('some_out_of_bounds');
        const now = Date.now();

        if (!lastTriggered || (now - lastTriggered) > 200) { // 200ms cooldown
          playAudioSample("no_y", {
            pan: calculatePan(parseFloat(cursorCoords[0].x))
          });
          boundaryTriggeredRef.current.set('some_out_of_bounds', now);
          // console.log(`Some functions out of bounds, playing no_y.mp3 while continuing sonification of visible functions. cursorCoords:`, cursorCoords);
        }
      } else {
        // Clear the some_out_of_bounds trigger when all functions are visible
        boundaryTriggeredRef.current.delete('some_out_of_bounds');
      }
    }

    // Process each cursor coordinate
    cursorCoords.forEach((coord) => {
      const functionId = coord.functionId;
      const x = parseFloat(coord.x);
      const y = parseFloat(coord.y);
      const mouseY = coord.mouseY === null || coord.mouseY === undefined ? null : parseFloat(coord.mouseY);
      const pan = calculatePan(x);

      // Handle tick sound with panning - only when Shift is pressed, regardless of exploration mode
      if (stepSize && stepSize > 0 && typeof x === 'number' && !isNaN(x) && isShiftPressed &&
          (explorationMode === "keyboard_smooth" || explorationMode === "mouse" || explorationMode === "batch")) {
        let n = Math.floor(x / stepSize);
        if (n !== lastTickIndexRef.current) {
          // Update tick synth panning based on x position
          if (tickChannelRef.current) {
            tickChannelRef.current.pan.value = pan;
          }
          tickSynthRef.current?.triggerAttackRelease("C6", "16n");
          lastTickIndexRef.current = n;
        }
      }

      checkYAxisIntersectionEvents(functionId, coord);
      checkDiscontinuityEvents(functionId, coord);

      // The cursor cannot advance past a horizontal border, so hold the tone silent
      // there rather than sustaining a pitch the user can no longer change
      if (isAtBorder) {
        stopTone(functionId);
        return;
      }

      // Get the function's instrument configuration
      const functionIndex = getFunctionIndexById(functionDefinitions, functionId);
      const instrumentConfig = getInstrumentByName(getFunctionInstrumentN(functionDefinitions, functionIndex));

      if (!instrumentConfig) return;

      // Check if the function value is valid before proceeding with sonification
      const isValidY = typeof y === 'number' && !isNaN(y) && isFinite(y);
      const isWithinBounds = isValidY && y >= graphBounds.yMin && y <= graphBounds.yMax;

      if (isWithinBounds) {
        // Handle discrete vs continuous instruments differently
        if (instrumentConfig.instrumentType === InstrumentFrequencyType.discretePitchClassBased) {
          handleDiscreteSonification(functionId, y, pan, instrumentConfig, mouseY);
        } else {
          // Continuous sonification
          const frequency = calculateFrequency(y);
          if (frequency !== null) {
            startTone(functionId, frequency, pan, mouseY, y);
          } else {
            stopTone(functionId);
          }
        }
      } else {
        // Stop the tone for this function when it's not valid or outside bounds
        stopTone(functionId);
      }
    });
  }, [cursorCoords, functionDefinitions, graphBounds, verticalBoundaryXs, stepSize, explorationMode, isOutputOpen, isPreviewing, clarinetOctave]);

  /**
   * Resolve the left/right chart border once per frame and sound the earcon when it
   * is reached, or repeatedly while the user keeps trying to move past it. All
   * cursors share the same x, so a single shared state is enough.
   *
   * Left/right edges are hard cursor borders. Top/bottom exits are different: the
   * cursor keeps moving in x, no_y reports that y is no longer visible, and a
   * dedicated earcon can mark a step that crossed the top or bottom edge.
   *
   * During batch playback, suppressEarcon skips chart_border only while the cursor
   * is still on the parked start edge. After chart_border_start has played (cursor
   * left that edge), chart_border is allowed again — including at the opposite end.
   *
   * Returns the border currently occupied, or null.
   */
  const processHorizontalBorder = (coords, { suppressEarcon = false } = {}) => {
    const sample = coords.find(coord => Number.isFinite(parseFloat(coord.x)));

    if (!sample) {
      borderEdgeRef.current = null;
      return null;
    }

    const x = parseFloat(sample.x);
    // Whether the navigation actually tried to leave the chart. This is reported by
    // the clamp, so it needs no tolerance and holds at every zoom level. A clamped
    // cursor always lands inside the enter window, so a blocked attempt that does not
    // agree with the position below is stale (the view moved, not the cursor) and is
    // ignored by resolveBorderEvent.
    const blocked = sample.blockedEdge ?? null;
    const previousEdge = borderEdgeRef.current;
    const edge = horizontalEdge(x, graphBounds, previousEdge);
    const now = Date.now();

    const { play } = resolveBorderEvent({
      previousEdge,
      edge,
      blocked,
      now,
      lastPlayedAt: chartBorderLastPlayedRef.current
    });

    borderEdgeRef.current = edge;

    if (play && !suppressEarcon) {
      playAudioSample("chart_border", { pan: calculatePan(x) });
      chartBorderLastPlayedRef.current = now;
    } else if (play && suppressEarcon) {
      // Still advance the cooldown clock so a later non-batch border does not burst
      chartBorderLastPlayedRef.current = now;
    }

    return edge;
  };

  /**
   * Play the top or bottom earcon when a step leaves or re-enters the visible
   * graph through an x where the function meets that edge of the current view.
   * Exit and re-entry use different samples. no_y is still handled separately.
   */
  const checkVerticalBoundaryExits = (coords) => {
    if (!coords || coords.length === 0) return;

    let playExitTop = false;
    let playExitBottom = false;
    let playEnterTop = false;
    let playEnterBottom = false;
    const panX = parseFloat(coords[0].x);

    coords.forEach((coord) => {
      const functionId = coord.functionId;
      const x = parseFloat(coord.x);
      const y = parseFloat(coord.y);
      const previous = prevCursorCoordsRef.current.get(functionId);
      const crossings = verticalBoundaryXs?.[functionId] ?? { topXs: [], bottomXs: [] };

      if (previous) {
        const step = {
          prevX: previous.x,
          currX: x,
          prevY: previous.y,
          currY: y,
          bounds: graphBounds,
          topXs: crossings.topXs,
          bottomXs: crossings.bottomXs,
        };
        const exit = resolveBoundaryExit(step);
        const enter = resolveBoundaryEnter(step);
        if (exit.top) playExitTop = true;
        if (exit.bottom) playExitBottom = true;
        if (enter.top) playEnterTop = true;
        if (enter.bottom) playEnterBottom = true;
      }

      prevCursorCoordsRef.current.set(functionId, { x, y });
    });

    const pan = calculatePan(panX);
    if (playExitTop) playAudioSample("y_exit_top", { pan });
    if (playExitBottom) playAudioSample("y_exit_bottom", { pan });
    if (playEnterTop) playAudioSample("y_enter_top", { pan });
    if (playEnterBottom) playAudioSample("y_enter_bottom", { pan });
  };

  const checkYAxisIntersectionEvents = (functionId, coords) => {
    const x = parseFloat(coords.x);
    const prevXSign = prevXSignRef.current.get(functionId);
    const currentXSign = Math.sign(x);

    let shouldTriggerEarcon = false;

    // Case 1: Reached x=0 (y-axis) - play earcon regardless of previous position
    if (currentXSign === 0) {
      shouldTriggerEarcon = true;
    }
    // Case 2: Crossed the y-axis (x coordinate sign changed) - but not if we're leaving x=0
    else if (prevXSign !== null && prevXSign !== undefined && prevXSign !== currentXSign && prevXSign !== 0) {
      shouldTriggerEarcon = true;
    }
    // Case 3: Special case for batch mode - if we start very close to y-axis and cross it
    else if (explorationMode === "batch" && prevXSign === null && Math.abs(x) < 0.1) {
      // If this is the first tick in batch mode and we're very close to y-axis,
      // treat it as a potential y-axis intersection
      shouldTriggerEarcon = true;
    }

    if (shouldTriggerEarcon) {
      const lastTriggered = yAxisTriggeredRef.current.get(functionId);
      const now = Date.now();

      if (!lastTriggered || (now - lastTriggered) > 300) { // 300ms cooldown
        playAudioSample("y_axis_intersection", { pan: calculatePan(x) });
        yAxisTriggeredRef.current.set(functionId, now);
        // console.log(`Y-axis intersection event triggered for function ${functionId} at x=${x} (batch mode: ${explorationMode === "batch"})`);
      }
    }

    // Update the previous x sign
    prevXSignRef.current.set(functionId, currentXSign);
  };

  const checkDiscontinuityEvents = (functionId, coords) => {
    // Handle both numeric and string representations of y
    let y;
    if (typeof coords.y === 'string') {
      // If y is a string, try to parse it, but also check for special string values
      if (coords.y === 'NaN' || coords.y === 'undefined' || coords.y === 'null' || coords.y === 'Infinity' || coords.y === '-Infinity') {
        y = NaN; // Force NaN for these special cases
      } else {
        y = parseFloat(coords.y);
      }
    } else {
      y = parseFloat(coords.y);
    }

    // Check if the function value is NaN, undefined, null, infinite, or outside visible bounds
    const isInvalid = isNaN(y) || y === undefined || y === null || !isFinite(y);
    const isOutsideBounds = typeof y === 'number' && (y < graphBounds.yMin || y > graphBounds.yMax);

    if (isInvalid || isOutsideBounds) {
      // Stop the tone; the shared no_y earcon is played once by the aggregate
      // visible/out-of-bounds handlers above (same volume every time).
      stopTone(functionId);
    } else {
      // Clear the discontinuity trigger when function becomes valid again
      boundaryTriggeredRef.current.delete(`${functionId}_discontinuity`);
    }
  };

  // Check for landmark intersections and play appropriate earcons
  const checkLandmarkIntersections = (cursorCoords) => {
    if (!cursorCoords || cursorCoords.length === 0) return;

    // X-crossing is zoom-proof; the match window is only used on the first
    // observation of a function (no previous x yet).
    const { matchX } = landmarkWindows(graphBounds, stepSize);
    const activeFunctions = getActiveFunctions(functionDefinitions);

    activeFunctions.forEach(func => {
      const functionId = func.id;
      const functionIndex = functionDefinitions.findIndex(f => f.id === functionId);

      if (functionIndex === -1) return;

      const landmarks = getLandmarksN(functionDefinitions, functionIndex);
      if (!landmarks || landmarks.length === 0) return;

      const cursorCoord = cursorCoords.find(coord => coord.functionId === functionId);
      if (!cursorCoord) return;

      const cursorX = parseFloat(cursorCoord.x);
      const cursorY = parseFloat(cursorCoord.y);
      if (!Number.isFinite(cursorX)) return;

      const prevPosition = prevLandmarkPositionsRef.current.get(functionId);
      const prevX = prevPosition ? prevPosition.x : null;

      landmarks.forEach((landmark, landmarkIndex) => {
        const landmarkX = parseFloat(landmark.x);
        const landmarkKey = `${functionId}_landmark_${landmarkIndex}`;
        const { hit } = resolveLandmarkHit({ prevX, cursorX, landmarkX, matchX });

        if (!hit) return;

        const lastTriggered = boundaryTriggeredRef.current.get(landmarkKey);
        const now = Date.now();

        if (!lastTriggered || (now - lastTriggered) > LANDMARK_COOLDOWN_MS) {
          landmarkEarconManager.playLandmarkEarcon(landmark, {
            pan: calculatePan(cursorX)
          });
          boundaryTriggeredRef.current.set(landmarkKey, now);
        }
      });

      prevLandmarkPositionsRef.current.set(functionId, { x: cursorX, y: cursorY });
    });
  };

  // Helper function to play audio samples
  const playAudioSample = async (sampleName, options = {}) => {
    try {
      await audioSampleManager.playSample(sampleName, options);
    } catch (error) {
      console.warn(`Failed to play audio sample ${sampleName}:`, error);
    }
  };

  // Example function to demonstrate how to play samples during sonification
  // You can call this function when specific events occur
  const triggerSampleEvent = async (eventType) => {
    try {
      switch (eventType) {
        case 'chart_border':
          await playAudioSample('chart_border');
          break;
        case 'no_y':
          await playAudioSample('no_y');
          break;
        case 'y_axis_intersection':
          await playAudioSample('y_axis_intersection');
          break;
        default:
          console.warn(`Unknown event type: ${eventType}`);
      }
    } catch (error) {
      console.warn(`Failed to trigger sample event ${eventType}:`, error);
    }
  };

  return null;
};

export default GraphSonification;
