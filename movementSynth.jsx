import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Camera,
  CameraOff,
  Volume2,
  VolumeX,
  Maximize,
  Minimize,
  Lock,
  Unlock,
  RotateCcw,
  Sliders,
  Sparkles,
  Activity,
  Eye,
  EyeOff,
  MousePointer2,
  Play,
  Info,
  Clock
} from 'lucide-react';

// ============================================================================
// MUSICAL SCALES & SYNTHESIS CONSTANTS
// ============================================================================

const SCALES = {
  pentatonic: {
    name: 'Major Pentatonic',
    description: 'Bright, consonant, welcoming intervals',
    // 8 zones mapped across 2+ octaves (C3 to G5)
    frequencies: [130.81, 164.81, 196.00, 261.63, 329.63, 392.00, 523.25, 659.25],
    notes: ['C3', 'E3', 'G3', 'C4', 'E4', 'G4', 'C5', 'E5'],
    hue: 190 // Cyan/Teal
  },
  lydian: {
    name: 'Lydian Dream',
    description: 'Ethereal, floating, cinematic atmosphere',
    // F Lydian (F3, A3, C4, E4, G4, B4, D5, F#5)
    frequencies: [174.61, 220.00, 261.63, 329.63, 392.00, 493.88, 587.33, 739.99],
    notes: ['F3', 'A3', 'C4', 'E4', 'G4', 'B4', 'D5', 'F#5'],
    hue: 265 // Violet/Indigo
  },
  dorian: {
    name: 'Dorian Pulse',
    description: 'Reflective, deep, mysterious harmonic color',
    // D Dorian (D3, F3, A3, C4, E4, G4, B4, D5)
    frequencies: [146.83, 174.61, 220.00, 261.63, 329.63, 392.00, 493.88, 587.33],
    notes: ['D3', 'F3', 'A3', 'C4', 'E4', 'G4', 'B4', 'D5'],
    hue: 155 // Emerald
  },
  harmonicMinor: {
    name: 'Harmonic Minor',
    description: 'Dramatic, expressive, Eastern-tinged tension',
    // A Harmonic Minor (A2, E3, A3, C4, E4, F4, G#4, B4)
    frequencies: [110.00, 164.81, 220.00, 261.63, 329.63, 349.23, 415.30, 493.88],
    notes: ['A2', 'E3', 'A3', 'C4', 'E4', 'F4', 'G#4', 'B4'],
    hue: 340 // Crimson/Rose
  },
  phrygian: {
    name: 'Phrygian',
    description: 'Like minor, but with a more exotic, darker edge',
    // E Phrygian (E3 F3 G3 A3 B3 C4 D4 E4)
    frequencies: [164.81, 174.61, 207.65, 220.00, 246.94, 261.63, 293.66, 329.63],
    notes: ['E3', 'F3', 'G3', 'A3', 'B3', 'C4', 'D4', 'E4'],
    hue: 86 // Olive
  },
  ambientDrone: {
    name: 'Fifths & Octaves Drone',
    description: 'Meditative, pure harmonic overtone series',
    // C2, G2, C3, G3, C4, D4, G4, C5
    frequencies: [65.41, 98.00, 130.81, 196.00, 261.63, 293.66, 392.00, 523.25],
    notes: ['C2', 'G2', 'C3', 'G3', 'C4', 'D4', 'G4', 'C5'],
    hue: 38 // Warm Amber
  }
};

const TIMBRES = {
  glassSine: {
    name: 'Glass Sine',
    description: 'Pure sine waves with delicate octave shimmer',
    type: 'sine',
    subType: 'triangle',
    subRatio: 2.0,
    subGain: 0.18,
    filterBase: 1400,
    filterRange: 2800,
    attackTime: 0.08,
    releaseTime: 0.35
  },
  warmPad: {
    name: 'Warm Analog Pad',
    description: 'Detuned saw/triangle chorus with lush low-pass sweep',
    type: 'sawtooth',
    subType: 'triangle',
    subRatio: 0.5,
    subGain: 0.45,
    filterBase: 380,
    filterRange: 2400,
    attackTime: 0.18,
    releaseTime: 0.55
  },
  marimbaPluck: {
    name: 'Harmonic Marimba',
    description: 'Percussive wooden transients triggered by sudden gestures',
    type: 'triangle',
    subType: 'sine',
    subRatio: 4.0,
    subGain: 0.25,
    filterBase: 900,
    filterRange: 3600,
    attackTime: 0.02,
    releaseTime: 0.22
  },
  subShimmer: {
    name: 'Sub Bass + Shimmer',
    description: 'Deep foundational low-end paired with airy upper harmonics',
    type: 'sine',
    subType: 'sawtooth',
    subRatio: 3.0,
    subGain: 0.12,
    filterBase: 500,
    filterRange: 3000,
    attackTime: 0.12,
    releaseTime: 0.45
  }
};

const NUM_ZONES = 8;
const PROC_WIDTH = 80;
const PROC_HEIGHT = 60;

// Default exhibition settings for Kiosk Reset
const DEFAULT_CONFIG = {
  scale: 'pentatonic',
  timbre: 'glassSine',
  threshold: 28, // Pixel delta threshold (5 - 80)
  reverbMix: 0.48, // Wet mix (0 - 1)
  masterVolume: 0.75,
  inactivityTimeout: 60, // Seconds (0 = off)
  showCameraGhost: true,
  kioskLocked: false
};

// ============================================================================
// WEB AUDIO API ENGINE (Self-Contained Class)
// ============================================================================

class MovementSynthAudioEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.dryGain = null;
    this.wetGain = null;
    this.convolver = null;
    this.delayNode = null;
    this.delayFeedback = null;
    this.compressor = null;
    this.voices = [];
    this.isInitialized = false;
    this.isMuted = false;
    this.currentScale = 'pentatonic';
    this.currentTimbre = 'glassSine';
    this.lastPluckTimes = new Array(NUM_ZONES).fill(0);
  }

  /**
   * Generates a synthetic stereo impulse response buffer for algorithmic reverb
   */
  createImpulseResponse(duration = 3.2, decay = 2.6) {
    const sampleRate = this.ctx.sampleRate;
    const length = sampleRate * duration;
    const impulse = this.ctx.createBuffer(2, length, sampleRate);

    for (let channel = 0; channel < 2; channel++) {
      const channelData = impulse.getChannelData(channel);
      for (let i = 0; i < length; i++) {
        // Exponential decay with subtle early reflection modulation
        const env = Math.pow(1 - i / length, decay);
        const noise = Math.random() * 2 - 1;
        channelData[i] = noise * env;
      }
    }
    return impulse;
  }

  /**
   * Initializes the Web Audio context and constructs the 8-voice polyphonic graph
   */
  async init(config) {
    if (this.isInitialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        await this.ctx.resume();
      }
      return;
    }

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AudioCtx();

    // Master dynamics compressor to protect exhibition speakers
    this.compressor = this.ctx.createDynamicsCompressor();
    this.compressor.threshold.value = -16;
    this.compressor.knee.value = 18;
    this.compressor.ratio.value = 6;
    this.compressor.attack.value = 0.01;
    this.compressor.release.value = 0.25;

    // Master output gain
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = config.masterVolume;

    // Dry / Wet routing for Reverb & Stereo Ping-Pong Style Delay
    this.dryGain = this.ctx.createGain();
    this.wetGain = this.ctx.createGain();
    this.dryGain.gain.value = 1 - config.reverbMix * 0.4;
    this.wetGain.gain.value = config.reverbMix;

    // Algorithmic Convolver Reverb
    this.convolver = this.ctx.createConvolver();
    this.convolver.buffer = this.createImpulseResponse(3.4, 2.5);

    // Atmospheric Stereo Delay
    this.delayNode = this.ctx.createDelay(1.0);
    this.delayNode.delayTime.value = 0.375; // Dotted eighth feel at 120bpm
    this.delayFeedback = this.ctx.createGain();
    this.delayFeedback.gain.value = 0.36;

    const delayFilter = this.ctx.createBiquadFilter();
    delayFilter.type = 'lowpass';
    delayFilter.frequency.value = 1800;

    // Connect FX loop
    this.delayNode.connect(delayFilter);
    delayFilter.connect(this.delayFeedback);
    this.delayFeedback.connect(this.delayNode);
    delayFilter.connect(this.convolver);

    this.convolver.connect(this.wetGain);
    this.dryGain.connect(this.compressor);
    this.wetGain.connect(this.compressor);
    this.compressor.connect(this.masterGain);
    this.masterGain.connect(this.ctx.destination);

    // Create 8 spatial voices (one per horizontal zone)
    const scaleData = SCALES[config.scale];
    const timbreData = TIMBRES[config.timbre];

    this.voices = [];
    for (let i = 0; i < NUM_ZONES; i++) {
      const freq = scaleData.frequencies[i];

      // Primary Oscillator
      const osc1 = this.ctx.createOscillator();
      osc1.type = timbreData.type;
      osc1.frequency.value = freq;

      // Secondary Harmonic / Sub Oscillator
      const osc2 = this.ctx.createOscillator();
      osc2.type = timbreData.subType;
      osc2.frequency.value = freq * timbreData.subRatio;
      osc2.detune.value = (i % 2 === 0 ? 1 : -1) * 4; // Subtle chorus warmth

      const osc2Gain = this.ctx.createGain();
      osc2Gain.gain.value = timbreData.subGain;

      // Per-voice resonant Low-Pass Filter
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = timbreData.filterBase;
      filter.Q.value = 2.4;

      // Per-voice VCA (Gain)
      const vca = this.ctx.createGain();
      vca.gain.value = 0.0;

      // Stereo Panner mapped across the installation field (-0.85 to +0.85)
      const panner = this.ctx.createStereoPanner();
      panner.pan.value = ((i / (NUM_ZONES - 1)) * 2 - 1) * 0.85;

      // Connect Voice Graph
      osc1.connect(filter);
      osc2.connect(osc2Gain);
      osc2Gain.connect(filter);
      filter.connect(vca);
      vca.connect(panner);

      panner.connect(this.dryGain);
      panner.connect(this.delayNode);
      panner.connect(this.convolver);

      osc1.start();
      osc2.start();

      this.voices.push({
        osc1,
        osc2,
        osc2Gain,
        filter,
        vca,
        panner,
        currentEnergy: 0
      });
    }

    this.currentScale = config.scale;
    this.currentTimbre = config.timbre;
    this.isInitialized = true;
  }

  /**
   * Updates musical scale smoothly without clicks
   */
  setScale(scaleKey) {
    if (!this.isInitialized || !SCALES[scaleKey]) return;
    this.currentScale = scaleKey;
    const now = this.ctx.currentTime;
    const scaleData = SCALES[scaleKey];
    const timbreData = TIMBRES[this.currentTimbre];

    this.voices.forEach((voice, i) => {
      const freq = scaleData.frequencies[i];
      voice.osc1.frequency.setTargetAtTime(freq, now, 0.06);
      voice.osc2.frequency.setTargetAtTime(freq * timbreData.subRatio, now, 0.06);
    });
  }

  /**
   * Updates synthesizer oscillator waveform and harmonic balance
   */
  setTimbre(timbreKey) {
    if (!this.isInitialized || !TIMBRES[timbreKey]) return;
    this.currentTimbre = timbreKey;
    const now = this.ctx.currentTime;
    const timbreData = TIMBRES[timbreKey];
    const scaleData = SCALES[this.currentScale];

    this.voices.forEach((voice, i) => {
      const freq = scaleData.frequencies[i];
      voice.osc1.type = timbreData.type;
      voice.osc2.type = timbreData.subType;
      voice.osc2.frequency.setTargetAtTime(freq * timbreData.subRatio, now, 0.05);
      voice.osc2Gain.gain.setTargetAtTime(timbreData.subGain, now, 0.05);
    });
  }

  /**
   * Updates Reverb/Delay wet mix & master volume
   */
  setEffects(reverbMix, masterVolume) {
    if (!this.isInitialized) return;
    const now = this.ctx.currentTime;
    this.wetGain.gain.setTargetAtTime(reverbMix, now, 0.05);
    this.dryGain.gain.setTargetAtTime(1 - reverbMix * 0.35, now, 0.05);
    if (!this.isMuted) {
      this.masterGain.gain.setTargetAtTime(masterVolume, now, 0.05);
    }
  }

  setMuted(muted, masterVolume) {
    this.isMuted = muted;
    if (!this.isInitialized) return;
    const now = this.ctx.currentTime;
    this.masterGain.gain.setTargetAtTime(muted ? 0 : masterVolume, now, 0.06);
  }

  /**
   * Drives the synthesizer voices from real-time frame-differencing zone energies
   * @param {number[]} zoneEnergies - Array of 8 normalized values [0..1]
   * @param {number} centroidY - Normalized vertical centroid [0..1] (0 = top, 1 = bottom)
   */
  updateFromMotion(zoneEnergies, centroidY = 0.5) {
    if (!this.isInitialized || this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime;
    const timbreData = TIMBRES[this.currentTimbre];
    // Vertical height modulates brightness (higher hand = brighter filter cutoff)
    const heightBrightness = 1 - Math.min(Math.max(centroidY, 0), 1);

    for (let i = 0; i < NUM_ZONES; i++) {
      const voice = this.voices[i];
      const rawEnergy = zoneEnergies[i] || 0;

      // Nonlinear response curve so gentle gestures still sound expressive
      const shapedEnergy = Math.pow(Math.min(rawEnergy * 1.4, 1.0), 0.78);

      // Pluck transient detection for Marimba Pluck timbre
      const deltaEnergy = shapedEnergy - voice.currentEnergy;
      if (
        this.currentTimbre === 'marimbaPluck' &&
        deltaEnergy > 0.16 &&
        now - this.lastPluckTimes[i] > 0.14
      ) {
        this.lastPluckTimes[i] = now;
        voice.vca.gain.cancelScheduledValues(now);
        voice.vca.gain.setValueAtTime(voice.vca.gain.value, now);
        voice.vca.gain.linearRampToValueAtTime(Math.min(shapedEnergy * 0.28, 0.28), now + 0.015);
        voice.vca.gain.setTargetAtTime(0.0001, now + 0.03, 0.18);
      } else {
        // Smooth continuous envelope following
        const targetGain = shapedEnergy * 0.22; // Keep headroom across 8 simultaneous voices
        const timeConstant =
          targetGain > voice.vca.gain.value ? timbreData.attackTime : timbreData.releaseTime;
        voice.vca.gain.setTargetAtTime(targetGain, now, timeConstant);
      }

      // Modulate filter cutoff with both zone energy and vertical gesture height
      const targetFreq =
        timbreData.filterBase +
        timbreData.filterRange * (shapedEnergy * 0.65 + heightBrightness * 0.35);
      voice.filter.frequency.setTargetAtTime(targetFreq, now, 0.08);

      voice.currentEnergy = shapedEnergy;
    }
  }

  /**
   * Softly silences all voices when returning to Kiosk Standby / Attract Screen
   */
  fadeOutAll() {
    if (!this.isInitialized) return;
    const now = this.ctx.currentTime;
    this.voices.forEach((voice) => {
      voice.vca.gain.cancelScheduledValues(now);
      voice.vca.gain.setTargetAtTime(0.0, now, 0.25);
      voice.currentEnergy = 0;
    });
  }

  destroy() {
    if (this.ctx) {
      this.ctx.close();
      this.ctx = null;
      this.isInitialized = false;
    }
  }
}

// ============================================================================
// MAIN REACT COMPONENT
// ============================================================================

export default function App() {
  // Installation Lifecycle State: 'attract' (Standby) | 'active' (Interactive)
  const [mode, setMode] = useState('attract');

  // Configuration State
  const [config, setConfig] = useState(DEFAULT_CONFIG);
  const [isMuted, setIsMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showControlsDrawer, setShowControlsDrawer] = useState(true);
  const [showInfoModal, setShowInfoModal] = useState(false);

  // Camera & Input Mode State
  const [cameraStatus, setCameraStatus] = useState('idle'); // 'idle' | 'requesting' | 'active' | 'denied' | 'simulated'
  const [cameraErrorMsg, setCameraErrorMsg] = useState('');

  // Telemetry & Kiosk Inactivity Countdown State (UI display)
  const [telemetry, setTelemetry] = useState({
    totalMotion: 0,
    zoneEnergies: new Array(NUM_ZONES).fill(0),
    centroid: { x: 0.5, y: 0.5 },
    idleSeconds: 0
  });

  // Mutable Refs for 60fps Animation & Frame-Differencing Loop (Zero React Re-render overhead)
  const videoRef = useRef(null);
  const procCanvasRef = useRef(null);
  const displayCanvasRef = useRef(null);
  const prevFrameRef = useRef(null);
  const smoothedZonesRef = useRef(new Array(NUM_ZONES).fill(0));
  const particlesRef = useRef([]);
  const audioEngineRef = useRef(null);
  const configRef = useRef(config);
  const modeRef = useRef(mode);
  const cameraStatusRef = useRef(cameraStatus);
  const lastActiveTimeRef = useRef(Date.now());
  const pointerRef = useRef({ x: 0.5, y: 0.5, prevX: 0.5, prevY: 0.5, isDown: false, velocity: 0 });
  const attractTimeRef = useRef(0);

  // Sync refs with latest state
  useEffect(() => {
    configRef.current = config;
  }, [config]);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  useEffect(() => {
    cameraStatusRef.current = cameraStatus;
  }, [cameraStatus]);

  // Initialize Audio Engine instance once
  useEffect(() => {
    audioEngineRef.current = new MovementSynthAudioEngine();
    return () => {
      if (audioEngineRef.current) {
        audioEngineRef.current.destroy();
      }
    };
  }, []);

  // Sync Audio Engine parameters when config changes
  useEffect(() => {
    const engine = audioEngineRef.current;
    if (!engine || !engine.isInitialized) return;
    engine.setScale(config.scale);
  }, [config.scale]);

  useEffect(() => {
    const engine = audioEngineRef.current;
    if (!engine || !engine.isInitialized) return;
    engine.setTimbre(config.timbre);
  }, [config.timbre]);

  useEffect(() => {
    const engine = audioEngineRef.current;
    if (!engine || !engine.isInitialized) return;
    engine.setEffects(config.reverbMix, config.masterVolume);
  }, [config.reverbMix, config.masterVolume]);

  useEffect(() => {
    const engine = audioEngineRef.current;
    if (!engine || !engine.isInitialized) return;
    engine.setMuted(isMuted, config.masterVolume);
  }, [isMuted, config.masterVolume]);

  // Listen to Fullscreen changes
  useEffect(() => {
    const onFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  // Keyboard shortcuts: 'H' toggles Kiosk UI Lock, 'R' resets app
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'h' || e.key === 'H') {
        setConfig((prev) => ({ ...prev, kioskLocked: !prev.kioskLocked }));
      } else if (e.key === 'r' || e.key === 'R') {
        if (modeRef.current === 'active') {
          performKioskReset();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // ==========================================================================
  // WEBCAM INITIALIZATION
  // ==========================================================================

  const startWebcam = useCallback(async () => {
    setCameraStatus('requesting');
    setCameraErrorMsg('');

    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('Webcam API unavailable in this browser context.');
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 320 },
          height: { ideal: 240 },
          facingMode: 'user'
        },
        audio: false
      });

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
        prevFrameRef.current = null; // Reset frame differencing buffer
        setCameraStatus('active');
      }
    } catch (err) {
      console.warn('Webcam unavailable, falling back to Simulated Motion mode:', err);
      setCameraStatus('simulated');
      setCameraErrorMsg(
        err?.message || 'Camera permission denied or unavailable. Running in Interactive Pointer/Touch Simulation mode.'
      );
    }
  }, []);

  // Attempt background webcam preview even on Attract Screen (if already permitted)
  useEffect(() => {
    if (navigator.permissions && navigator.permissions.query) {
      navigator.permissions
        .query({ name: 'camera' })
        .then((res) => {
          if (res.state === 'granted') {
            startWebcam();
          }
        })
        .catch(() => {
          // Ignore if permissions query for camera isn't supported
        });
    }
  }, [startWebcam]);

  // ==========================================================================
  // KIOSK LIFECYCLE ACTIONS (Enter Application & Auto-Reset)
  // ==========================================================================

  const handleEnterInstallation = async (forceSimulation = false) => {
    // 1. Initialize Web Audio on user gesture
    if (audioEngineRef.current) {
      await audioEngineRef.current.init(configRef.current);
      audioEngineRef.current.setScale(configRef.current.scale);
      audioEngineRef.current.setTimbre(configRef.current.timbre);
      audioEngineRef.current.setEffects(
        configRef.current.reverbMix,
        configRef.current.masterVolume
      );
    }

    // 2. Start webcam if not already running and not forced into simulation
    if (forceSimulation) {
      setCameraStatus('simulated');
    } else if (cameraStatus !== 'active') {
      await startWebcam();
    }

    // 3. Reset inactivity clock and enter active mode
    lastActiveTimeRef.current = Date.now();
    smoothedZonesRef.current = new Array(NUM_ZONES).fill(0);
    setMode('active');
  };

  const performKioskReset = useCallback(() => {
    // Smoothly fade out audio
    if (audioEngineRef.current) {
      audioEngineRef.current.fadeOutAll();
      // Reset synthesizer defaults for next visitor
      audioEngineRef.current.setScale(DEFAULT_CONFIG.scale);
      audioEngineRef.current.setTimbre(DEFAULT_CONFIG.timbre);
      audioEngineRef.current.setEffects(
        DEFAULT_CONFIG.reverbMix,
        DEFAULT_CONFIG.masterVolume
      );
    }

    // Restore default exhibition parameters (preserve kioskLocked & cameraGhost preference)
    setConfig((prev) => ({
      ...DEFAULT_CONFIG,
      kioskLocked: prev.kioskLocked,
      showCameraGhost: prev.showCameraGhost
    }));
    setIsMuted(false);
    smoothedZonesRef.current = new Array(NUM_ZONES).fill(0);
    particlesRef.current = [];
    setMode('attract');
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch (err) {
      console.warn('Fullscreen request failed:', err);
    }
  };

  // ==========================================================================
  // 60FPS COMPUTER VISION (FRAME DIFFERENCING) & VISUALIZER LOOP
  // ==========================================================================

  useEffect(() => {
    let animationFrameId;
    let lastTelemetryPush = 0;

    // Offscreen processing canvas setup
    const procCanvas = document.createElement('canvas');
    procCanvas.width = PROC_WIDTH;
    procCanvas.height = PROC_HEIGHT;
    procCanvasRef.current = procCanvas;
    const procCtx = procCanvas.getContext('2d', { willReadFrequently: true });

    const renderLoop = (timestamp) => {
      animationFrameId = requestAnimationFrame(renderLoop);

      const displayCanvas = displayCanvasRef.current;
      if (!displayCanvas) return;

      // Resize display canvas smoothly to match viewport container
      const rect = displayCanvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetWidth = Math.floor(rect.width * dpr);
      const targetHeight = Math.floor(rect.height * dpr);

      if (displayCanvas.width !== targetWidth || displayCanvas.height !== targetHeight) {
        displayCanvas.width = targetWidth;
        displayCanvas.height = targetHeight;
      }

      const ctx = displayCanvas.getContext('2d');
      const W = displayCanvas.width;
      const H = displayCanvas.height;

      const currentCfg = configRef.current;
      const currentMode = modeRef.current;
      const camState = cameraStatusRef.current;
      const scaleMeta = SCALES[currentCfg.scale];
      const baseHue = scaleMeta.hue;

      // ----------------------------------------------------------------------
      // 1. MOTION DETECTION (Webcam Frame Differencing OR Pointer Simulation)
      // ----------------------------------------------------------------------
      const zoneMotion = new Array(NUM_ZONES).fill(0);
      const zoneCounts = new Array(NUM_ZONES).fill(0);
      let activePixels = 0;
      let sumX = 0;
      let sumY = 0;

      // Buffer to store motion mask for visual heatmap overlay
      const motionMask = new Uint8Array(PROC_WIDTH * PROC_HEIGHT);

      const video = videoRef.current;
      const hasLiveVideo =
        camState === 'active' &&
        video &&
        video.readyState >= 2 &&
        video.videoWidth > 0;

      if (hasLiveVideo) {
        // Draw horizontally mirrored frame into low-res offscreen canvas
        procCtx.save();
        procCtx.scale(-1, 1);
        procCtx.drawImage(video, -PROC_WIDTH, 0, PROC_WIDTH, PROC_HEIGHT);
        procCtx.restore();

        const frameData = procCtx.getImageData(0, 0, PROC_WIDTH, PROC_HEIGHT).data;
        const currGray = new Uint8Array(PROC_WIDTH * PROC_HEIGHT);

        // Convert to luminance grayscale
        for (let i = 0, p = 0; i < frameData.length; i += 4, p++) {
          // Fast perceptual luminance approximation
          currGray[p] = (frameData[i] * 77 + frameData[i + 1] * 150 + frameData[i + 2] * 29) >> 8;
        }

        const prevGray = prevFrameRef.current;
        const threshold = currentCfg.threshold;

        if (prevGray) {
          for (let y = 0; y < PROC_HEIGHT; y++) {
            for (let x = 0; x < PROC_WIDTH; x++) {
              const idx = y * PROC_WIDTH + x;
              const diff = Math.abs(currGray[idx] - prevGray[idx]);

              if (diff > threshold) {
                const intensity = Math.min((diff - threshold) / (255 - threshold), 1);
                motionMask[idx] = Math.floor(intensity * 255);

                const zoneIdx = Math.min(
                  Math.floor((x / PROC_WIDTH) * NUM_ZONES),
                  NUM_ZONES - 1
                );
                zoneMotion[zoneIdx] += intensity;
                zoneCounts[zoneIdx]++;

                activePixels++;
                sumX += x;
                sumY += y;
              }
            }
          }
        }

        prevFrameRef.current = currGray;
      } else {
        // SIMULATED MOTION FALLBACK (Pointer / Touch Gesture Physics)
        const ptr = pointerRef.current;
        const dx = ptr.x - ptr.prevX;
        const dy = ptr.y - ptr.prevY;
        const dist = Math.hypot(dx, dy);

        // Decay velocity smoothly
        ptr.velocity = Math.max(ptr.velocity * 0.86, Math.min(dist * 18, 1.0));
        ptr.prevX = ptr.x;
        ptr.prevY = ptr.y;

        if (ptr.velocity > 0.015 || ptr.isDown) {
          const simEnergy = ptr.isDown ? Math.max(ptr.velocity, 0.45) : ptr.velocity;
          const cx = Math.floor(ptr.x * PROC_WIDTH);
          const cy = Math.floor(ptr.y * PROC_HEIGHT);
          const radius = 10;

          for (let y = Math.max(0, cy - radius); y < Math.min(PROC_HEIGHT, cy + radius); y++) {
            for (let x = Math.max(0, cx - radius); x < Math.min(PROC_WIDTH, cx + radius); x++) {
              const d = Math.hypot(x - cx, y - cy);
              if (d <= radius) {
                const falloff = (1 - d / radius) * simEnergy;
                const idx = y * PROC_WIDTH + x;
                motionMask[idx] = Math.floor(falloff * 255);

                const zoneIdx = Math.min(
                  Math.floor((x / PROC_WIDTH) * NUM_ZONES),
                  NUM_ZONES - 1
                );
                zoneMotion[zoneIdx] += falloff;
                activePixels++;
                sumX += x;
                sumY += y;
              }
            }
          }
        }
      }

      // Normalize per-zone energies
      const pixelsPerZone = (PROC_WIDTH * PROC_HEIGHT) / NUM_ZONES;
      const smoothed = smoothedZonesRef.current;

      for (let z = 0; z < NUM_ZONES; z++) {
        // Scale sensitivity so natural arm/body movement reaches 0.6 - 1.0
        const rawNorm = Math.min((zoneMotion[z] / (pixelsPerZone * 0.22)), 1.0);
        // Fast attack, smooth visual decay
        if (rawNorm > smoothed[z]) {
          smoothed[z] = smoothed[z] * 0.45 + rawNorm * 0.55;
        } else {
          smoothed[z] = smoothed[z] * 0.88 + rawNorm * 0.12;
        }
      }

      const totalMotion = Math.min(activePixels / (PROC_WIDTH * PROC_HEIGHT * 0.25), 1.0);
      const centroidX = activePixels > 0 ? sumX / activePixels / PROC_WIDTH : 0.5;
      const centroidY = activePixels > 0 ? sumY / activePixels / PROC_HEIGHT : 0.5;

      // ----------------------------------------------------------------------
      // 2. KIOSK INACTIVITY & ATTRACT MODE TRIGGER LOGIC
      // ----------------------------------------------------------------------
      const nowMs = Date.now();
      const motionActivityThreshold = 0.035;

      if (totalMotion > motionActivityThreshold) {
        lastActiveTimeRef.current = nowMs;

        // Auto-wake if someone walks up while camera is active on Attract Screen!
        if (currentMode === 'attract' && hasLiveVideo && audioEngineRef.current?.isInitialized) {
          setMode('active');
        }
      }

      const idleSeconds = (nowMs - lastActiveTimeRef.current) / 1000;

      if (
        currentMode === 'active' &&
        currentCfg.inactivityTimeout > 0 &&
        idleSeconds >= currentCfg.inactivityTimeout
      ) {
        performKioskReset();
      }

      // ----------------------------------------------------------------------
      // 3. DRIVE WEB AUDIO SYNTHESIZER (Only in Active Mode)
      // ----------------------------------------------------------------------
      if (currentMode === 'active' && audioEngineRef.current) {
        audioEngineRef.current.updateFromMotion(smoothed, centroidY);
      }

      // ----------------------------------------------------------------------
      // 4. GENERATIVE VISUALIZER RENDERING
      // ----------------------------------------------------------------------
      // Subtle motion-trail fade background
      ctx.fillStyle = 'rgba(7, 9, 14, 0.26)';
      ctx.fillRect(0, 0, W, H);

      // Optional Mirrored Camera Ghost Feed (Stylized Duotone Silhouette)
      if (hasLiveVideo && currentCfg.showCameraGhost) {
        ctx.save();
        ctx.globalAlpha = currentMode === 'attract' ? 0.14 : 0.22;
        ctx.filter = 'grayscale(100%) contrast(135%) brightness(75%)';
        ctx.scale(-1, 1);
        ctx.drawImage(video, -W, 0, W, H);
        ctx.restore();
      }

      // Ambient Radial Glow driven by Global Motion
      const glowRadius = Math.max(W, H) * (0.35 + totalMotion * 0.45);
      const radGrad = ctx.createRadialGradient(
        centroidX * W,
        centroidY * H,
        10,
        centroidX * W,
        centroidY * H,
        glowRadius
      );
      radGrad.addColorStop(0, `hsla(${baseHue}, 85%, 55%, ${0.08 + totalMotion * 0.22})`);
      radGrad.addColorStop(1, 'rgba(7, 9, 14, 0)');
      ctx.fillStyle = radGrad;
      ctx.fillRect(0, 0, W, H);

      // Render Spatial Pitch Columns & Harmonic Resonator Bars
      const zoneWidth = W / NUM_ZONES;

      for (let z = 0; z < NUM_ZONES; z++) {
        const energy = smoothed[z];
        const x0 = z * zoneWidth;
        const zoneHue = (baseHue + z * 11) % 360;

        // Vertical column divider hairline
        ctx.strokeStyle = `hsla(${zoneHue}, 60%, 60%, ${0.08 + energy * 0.25})`;
        ctx.lineWidth = 1 * dpr;
        ctx.beginPath();
        ctx.moveTo(x0, 0);
        ctx.lineTo(x0, H);
        ctx.stroke();

        // Column energy aura
        if (energy > 0.02) {
          const colGrad = ctx.createLinearGradient(0, H, 0, H * (1 - energy * 0.85));
          colGrad.addColorStop(0, `hsla(${zoneHue}, 90%, 58%, ${energy * 0.34})`);
          colGrad.addColorStop(1, `hsla(${zoneHue}, 90%, 65%, 0)`);
          ctx.fillStyle = colGrad;
          ctx.fillRect(x0 + 2 * dpr, 0, zoneWidth - 4 * dpr, H);
        }

        // Bottom Harmonic Pill Indicator & Note Label
        const barHeight = Math.max(6 * dpr, energy * (H * 0.32));
        ctx.fillStyle = `hsla(${zoneHue}, 92%, ${55 + energy * 25}%, ${0.35 + energy * 0.65})`;
        ctx.beginPath();
        ctx.roundRect(
          x0 + zoneWidth * 0.22,
          H - barHeight - 28 * dpr,
          zoneWidth * 0.56,
          barHeight,
          6 * dpr
        );
        ctx.fill();

        // Note Name Typography at bottom of column
        ctx.fillStyle =
          energy > 0.15
            ? `hsla(${zoneHue}, 95%, 82%, 0.95)`
            : 'rgba(148, 163, 184, 0.45)';
        ctx.font = `600 ${Math.max(11, Math.floor(12 * dpr))}px ui-monospace, SFMono-Regular, monospace`;
        ctx.textAlign = 'center';
        ctx.fillText(scaleMeta.notes[z], x0 + zoneWidth / 2, H - 10 * dpr);
      }

      // Render Frame-Differencing Motion Pixels & Spawn Particles
      const cellW = W / PROC_WIDTH;
      const cellH = H / PROC_HEIGHT;

      for (let y = 0; y < PROC_HEIGHT; y++) {
        for (let x = 0; x < PROC_WIDTH; x++) {
          const val = motionMask[y * PROC_WIDTH + x];
          if (val > 25) {
            const norm = val / 255;
            const zoneIdx = Math.min(Math.floor((x / PROC_WIDTH) * NUM_ZONES), NUM_ZONES - 1);
            const pxHue = (baseHue + zoneIdx * 11) % 360;

            ctx.fillStyle = `hsla(${pxHue}, 95%, 68%, ${norm * 0.72})`;
            const size = Math.max(2 * dpr, cellW * (0.45 + norm * 0.5));
            ctx.beginPath();
            ctx.arc(
              x * cellW + cellW / 2,
              y * cellH + cellH / 2,
              size * 0.5,
              0,
              Math.PI * 2
            );
            ctx.fill();

            // Spawn floating kinetic particles on energetic pixels
            if (norm > 0.45 && Math.random() < 0.08 && particlesRef.current.length < 220) {
              particlesRef.current.push({
                x: x * cellW + cellW / 2,
                y: y * cellH + cellH / 2,
                vx: (Math.random() - 0.5) * 2.4 * dpr,
                vy: (-1.2 - Math.random() * 2.5) * dpr,
                life: 1.0,
                decay: 0.015 + Math.random() * 0.02,
                radius: (2 + Math.random() * 3.5) * dpr,
                hue: pxHue
              });
            }
          }
        }
      }

      // Update & Draw Kinetic Particles
      const particles = particlesRef.current;
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.x += p.vx;
        p.y += p.vy;
        p.life -= p.decay;

        if (p.life <= 0) {
          particles.splice(i, 1);
          continue;
        }

        ctx.fillStyle = `hsla(${p.hue}, 95%, 72%, ${p.life * 0.85})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius * p.life, 0, Math.PI * 2);
        ctx.fill();
      }

      // Draw Motion Center-of-Mass (Centroid) Reticle when active
      if (totalMotion > 0.03) {
        const cx = centroidX * W;
        const cy = centroidY * H;
        const r = (18 + totalMotion * 32) * dpr;

        ctx.strokeStyle = `hsla(${baseHue}, 100%, 78%, 0.85)`;
        ctx.lineWidth = 2 * dpr;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = `hsla(${baseHue}, 100%, 85%, 0.95)`;
        ctx.beginPath();
        ctx.arc(cx, cy, 4 * dpr, 0, Math.PI * 2);
        ctx.fill();
      }

      // Ambient Attract Mode Generative Wave Ring (when in standby)
      if (currentMode === 'attract') {
        attractTimeRef.current += 0.025;
        const t = attractTimeRef.current;
        const centerX = W / 2;
        const centerY = H / 2;
        const baseR = Math.min(W, H) * 0.22;

        ctx.save();
        ctx.strokeStyle = `hsla(${baseHue}, 85%, 65%, 0.35)`;
        ctx.lineWidth = 2 * dpr;
        ctx.beginPath();
        for (let a = 0; a <= Math.PI * 2 + 0.1; a += 0.08) {
          const wave =
            Math.sin(a * 5 + t * 1.6) * 14 * dpr +
            Math.cos(a * 3 - t * 1.1) * 10 * dpr;
          const r = baseR + wave;
          const px = centerX + Math.cos(a) * r;
          const py = centerY + Math.sin(a) * r;
          if (a === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.stroke();
        ctx.restore();
      }

      // Throttle React state telemetry updates (~12fps) for smooth UI meters
      if (timestamp - lastTelemetryPush > 85) {
        lastTelemetryPush = timestamp;
        setTelemetry({
          totalMotion,
          zoneEnergies: [...smoothed],
          centroid: { x: centroidX, y: centroidY },
          idleSeconds
        });
      }
    };

    animationFrameId = requestAnimationFrame(renderLoop);
    return () => cancelAnimationFrame(animationFrameId);
  }, [performKioskReset]);

  // ==========================================================================
  // POINTER / TOUCH HANDLERS FOR SIMULATED MOTION MODE
  // ==========================================================================

  const updatePointerCoords = (clientX, clientY, isDown = null) => {
    const canvas = displayCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const nx = Math.min(Math.max((clientX - rect.left) / rect.width, 0), 1);
    const ny = Math.min(Math.max((clientY - rect.top) / rect.height, 0), 1);
    pointerRef.current.x = nx;
    pointerRef.current.y = ny;
    if (isDown !== null) {
      pointerRef.current.isDown = isDown;
    }
  };

  // Calculate Kiosk Inactivity Countdown values
  const timeoutLimit = config.inactivityTimeout;
  const remainingSeconds =
    timeoutLimit > 0 ? Math.max(0, Math.ceil(timeoutLimit - telemetry.idleSeconds)) : null;
  const showIdleWarning =
    mode === 'active' &&
    timeoutLimit > 0 &&
    telemetry.idleSeconds > 5 &&
    remainingSeconds !== null &&
    remainingSeconds <= Math.min(15, Math.ceil(timeoutLimit * 0.4));

  const activeScaleObj = SCALES[config.scale];

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#07090e] text-slate-100 select-none font-sans">
      {/* Hidden Webcam Capture Element */}
      <video
        ref={videoRef}
        playsInline
        muted
        className="hidden"
      />

      {/* Full-Bleed Interactive Visualizer Canvas */}
      <canvas
        ref={displayCanvasRef}
        onMouseMove={(e) => updatePointerCoords(e.clientX, e.clientY)}
        onMouseDown={(e) => updatePointerCoords(e.clientX, e.clientY, true)}
        onMouseUp={() => {
          pointerRef.current.isDown = false;
        }}
        onMouseLeave={() => {
          pointerRef.current.isDown = false;
        }}
        onTouchStart={(e) => {
          if (e.touches[0]) {
            updatePointerCoords(e.touches[0].clientX, e.touches[0].clientY, true);
          }
        }}
        onTouchMove={(e) => {
          if (e.touches[0]) {
            updatePointerCoords(e.touches[0].clientX, e.touches[0].clientY, true);
          }
        }}
        onTouchEnd={() => {
          pointerRef.current.isDown = false;
        }}
        className="block w-full h-full cursor-crosshair touch-none"
      />

      {/* ==================================================================== */}
      {/* TOP EXHIBITION HEADER BAR (Hidden when Kiosk UI is Locked)           */}
      {/* ==================================================================== */}
      {!config.kioskLocked && (
        <header className="absolute top-0 left-0 right-0 z-20 flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 bg-gradient-to-b from-slate-950/90 via-slate-950/60 to-transparent pointer-events-none">
          {/* Brand & Live Sensor Pill */}
          <div className="flex items-center gap-3 pointer-events-auto">
            <div className="flex items-center justify-center w-9 h-9 rounded-xl bg-cyan-500/15 border border-cyan-400/30 text-cyan-300 shadow-lg shadow-cyan-950/40">
              <Activity className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-sm sm:text-base font-semibold tracking-wider uppercase text-white">
                  MovementSynth
                </h1>
                <span className="px-2 py-0.5 text-[10px] font-mono uppercase tracking-widest rounded-full bg-slate-800/90 text-cyan-300 border border-slate-700/80">
                  {activeScaleObj.name}
                </span>
              </div>
              <p className="text-xs text-slate-400 hidden sm:block">
                Optical Frame-Differencing &amp; Spatial Sound
              </p>
            </div>
          </div>

          {/* Right Status & Kiosk Utility Controls */}
          <div className="flex items-center gap-2 pointer-events-auto">
            {/* Sensor Source Indicator / Switcher */}
            <button
              onClick={() => {
                if (cameraStatus === 'active') {
                  setCameraStatus('simulated');
                } else {
                  startWebcam();
                }
              }}
              title={
                cameraStatus === 'active'
                  ? 'Webcam Optical Sensor Active (Click to switch to Pointer Simulation)'
                  : 'Pointer Simulation Mode (Click to enable Webcam)'
              }
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition ${
                cameraStatus === 'active'
                  ? 'bg-emerald-500/15 border-emerald-400/30 text-emerald-300 hover:bg-emerald-500/25'
                  : 'bg-amber-500/15 border-amber-400/30 text-amber-300 hover:bg-amber-500/25'
              }`}
            >
              {cameraStatus === 'active' ? (
                <>
                  <Camera className="w-3.5 h-3.5" />
                  <span className="hidden md:inline">Camera</span>
                </>
              ) : (
                <>
                  <MousePointer2 className="w-3.5 h-3.5" />
                  <span className="hidden md:inline">Pointer Sim</span>
                </>
              )}
            </button>

            {/* Mute Toggle */}
            {mode === 'active' && (
              <button
                onClick={() => setIsMuted((m) => !m)}
                title={isMuted ? 'Unmute Audio' : 'Mute Audio'}
                className={`p-2 rounded-lg border transition ${
                  isMuted
                    ? 'bg-rose-500/20 border-rose-400/40 text-rose-300'
                    : 'bg-slate-900/80 border-slate-700/70 text-slate-300 hover:text-white hover:bg-slate-800'
                }`}
              >
                {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
            )}

            {/* Toggle Controls Drawer */}
            {mode === 'active' && (
              <button
                onClick={() => setShowControlsDrawer((v) => !v)}
                title="Toggle Synthesizer & Sensor Parameters"
                className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border transition ${
                  showControlsDrawer
                    ? 'bg-cyan-500/20 border-cyan-400/40 text-cyan-200'
                    : 'bg-slate-900/80 border-slate-700/70 text-slate-300 hover:bg-slate-800'
                }`}
              >
                <Sliders className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Controls</span>
              </button>
            )}

            {/* Manual Reset to Attract Screen */}
            {mode === 'active' && (
              <button
                onClick={performKioskReset}
                title="Reset to Attract Screen (Shortcut: R)"
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-slate-900/80 border border-slate-700/70 text-slate-300 hover:text-white hover:bg-slate-800 transition"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Reset</span>
              </button>
            )}

            {/* Kiosk UI Lock Button */}
            <button
              onClick={() => setConfig((prev) => ({ ...prev, kioskLocked: true }))}
              title="Lock Kiosk UI (Hides controls for public visitors. Press H to unlock)"
              className="p-2 rounded-lg bg-slate-900/80 border border-slate-700/70 text-slate-300 hover:text-white hover:bg-slate-800 transition"
            >
              <Lock className="w-4 h-4" />
            </button>

            {/* Fullscreen Toggle */}
            <button
              onClick={toggleFullscreen}
              title={isFullscreen ? 'Exit Fullscreen' : 'Enter Exhibition Fullscreen'}
              className="p-2 rounded-lg bg-slate-900/80 border border-slate-700/70 text-slate-300 hover:text-white hover:bg-slate-800 transition"
            >
              {isFullscreen ? <Minimize className="w-4 h-4" /> : <Maximize className="w-4 h-4" />}
            </button>

            {/* Info Modal Toggle */}
            <button
              onClick={() => setShowInfoModal(true)}
              title="About MovementSynth"
              className="p-2 rounded-lg bg-slate-900/80 border border-slate-700/70 text-slate-300 hover:text-white hover:bg-slate-800 transition"
            >
              <Info className="w-4 h-4" />
            </button>
          </div>
        </header>
      )}

      {/* Subtle Corner Unlock Button when Kiosk Mode is Locked */}
      {config.kioskLocked && (
        <button
          onClick={() => setConfig((prev) => ({ ...prev, kioskLocked: false }))}
          title="Unlock Kiosk Controls (or press H)"
          className="fixed top-3 right-3 z-30 p-2 rounded-full bg-slate-900/30 hover:bg-slate-900/80 text-slate-500/40 hover:text-slate-200 border border-transparent hover:border-slate-700 transition-all duration-300"
        >
          <Unlock className="w-4 h-4" />
        </button>
      )}

      {/* ==================================================================== */}
      {/* KIOSK INACTIVITY COUNTDOWN BANNER                                    */}
      {/* ==================================================================== */}
      {showIdleWarning && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-30 flex items-center gap-3 px-4 py-2 rounded-full bg-slate-900/90 border border-amber-400/40 shadow-xl backdrop-blur-md animate-pulse">
          <Clock className="w-4 h-4 text-amber-400" />
          <span className="text-xs sm:text-sm font-medium text-amber-100">
            No movement detected — resetting kiosk in{' '}
            <span className="font-mono font-bold text-amber-300">{remainingSeconds}s</span>
          </span>
        </div>
      )}

      {/* ==================================================================== */}
      {/* ATTRACT / STANDBY SCREEN OVERLAY                                     */}
      {/* ==================================================================== */}
      {mode === 'attract' && (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center p-6 text-center bg-slate-950/45 backdrop-blur-[2px]">
          <div className="max-w-xl w-full p-8 sm:p-10 rounded-3xl bg-slate-900/75 border border-slate-700/60 shadow-2xl backdrop-blur-xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 mb-5 rounded-full bg-cyan-500/10 border border-cyan-400/30 text-cyan-300 text-xs font-mono uppercase tracking-widest">
              <Sparkles className="w-3.5 h-3.5" /> 
              Interactive Sound Interface
            </div>

            <h2 className="text-3xl sm:text-5xl font-bold tracking-tight text-white mb-4">
              Move to Create Sound
            </h2>

            <p className="text-sm sm:text-base text-slate-300 leading-relaxed mb-8 max-w-md mx-auto">
              Step into the camera field or sweep your hands across the frame. Every gesture
              sculpts live harmonic resonances across eight spatial audio zones.
            </p>

            {/* Primary Start CTA */}
            <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
              <button
                onClick={() => handleEnterInstallation(false)}
                className="w-full sm:w-auto flex items-center justify-center gap-2.5 px-7 py-3.5 rounded-2xl bg-gradient-to-r from-cyan-500 to-teal-400 hover:from-cyan-400 hover:to-teal-300 text-slate-950 font-semibold text-base shadow-lg shadow-cyan-500/25 transition transform hover:scale-[1.02] active:scale-[0.99]"
              >
                <Play className="w-5 h-5 fill-current" />
                Start Installation
              </button>

              <button
                onClick={() => handleEnterInstallation(true)}
                className="w-full sm:w-auto flex items-center justify-center gap-2 px-5 py-3.5 rounded-2xl bg-slate-800/90 hover:bg-slate-700/90 text-slate-200 border border-slate-700 font-medium text-sm transition"
              >
                <MousePointer2 className="w-4 h-4 text-cyan-300" />
                Demo Without Camera
              </button>
            </div>

            {cameraErrorMsg && (
              <p className="mt-4 text-xs text-amber-300/90 bg-amber-950/40 border border-amber-500/30 rounded-xl px-3 py-2">
                {cameraErrorMsg}
              </p>
            )}

            <div className="mt-7 pt-5 border-t border-slate-800/80 flex flex-wrap items-center justify-center gap-4 text-[11px] font-mono text-slate-400">
              <span>8-ZONE OPTICAL TRACKING</span>
              <span>•</span>
              <span>POLYPHONIC WEB AUDIO</span>
              <span>•</span>
              <span>AUTO-RESET: {config.inactivityTimeout > 0 ? `${config.inactivityTimeout}S` : 'OFF'}</span>
            </div>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* EXHIBITION PARAMETER CONTROL PANEL (Active Mode & Unlocked)          */}
      {/* ==================================================================== */}
      {mode === 'active' && !config.kioskLocked && showControlsDrawer && (
        <aside className="fixed bottom-12 right-4 left-4 sm:left-auto sm:w-96 z-20 p-5 rounded-2xl bg-slate-900/88 border border-slate-700/70 shadow-2xl backdrop-blur-xl max-h-[75vh] overflow-y-auto">
          <div className="flex items-center justify-between mb-4 pb-2.5 border-b border-slate-800">
            <div className="flex items-center gap-2">
              <Sliders className="w-4 h-4 text-cyan-400" />
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                Application Parameters
              </h3>
            </div>
            <span className="text-[11px] font-mono text-slate-400">
              Motion: {Math.round(telemetry.totalMotion * 100)}%
            </span>
          </div>

          <div className="space-y-4">
            {/* Musical Scale Selector */}
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Harmonic Scale
              </label>
              <select
                value={config.scale}
                onChange={(e) => setConfig((prev) => ({ ...prev, scale: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700/80 text-sm text-white focus:outline-none focus:border-cyan-400"
              >
                {Object.entries(SCALES).map(([key, sc]) => (
                  <option key={key} value={key}>
                    {sc.name}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-[11px] text-slate-400">
                {SCALES[config.scale].description}
              </p>
            </div>

            {/* Synth Timbre Selector */}
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Synthesizer Timbre
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                {Object.entries(TIMBRES).map(([key, tb]) => (
                  <button
                    key={key}
                    onClick={() => setConfig((prev) => ({ ...prev, timbre: key }))}
                    className={`px-2.5 py-2 rounded-xl text-left text-xs font-medium border transition ${
                      config.timbre === key
                        ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200'
                        : 'bg-slate-950/70 border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
                    }`}
                  >
                    {tb.name}
                  </button>
                ))}
              </div>
            </div>

            {/* Frame-Differencing Threshold Slider */}
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-300 font-medium">Motion Threshold (Noise Gate)</span>
                <span className="font-mono text-cyan-300">{config.threshold}</span>
              </div>
              <input
                type="range"
                min="8"
                max="75"
                value={config.threshold}
                onChange={(e) =>
                  setConfig((prev) => ({ ...prev, threshold: Number(e.target.value) }))
                }
                className="w-full accent-cyan-400 cursor-pointer"
              />
              <div className="flex justify-between text-[10px] text-slate-500">
                <span>Hyper-Sensitive</span>
                <span>Broad Gestures Only</span>
              </div>
            </div>

            {/* Algorithmic Reverb & Delay Mix */}
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-300 font-medium">Space Reverb &amp; Delay</span>
                <span className="font-mono text-cyan-300">
                  {Math.round(config.reverbMix * 100)}%
                </span>
              </div>
              <input
                type="range"
                min="0"
                max="0.95"
                step="0.01"
                value={config.reverbMix}
                onChange={(e) =>
                  setConfig((prev) => ({ ...prev, reverbMix: Number(e.target.value) }))
                }
                className="w-full accent-cyan-400 cursor-pointer"
              />
            </div>

            {/* Kiosk Auto-Reset Timeout & Camera Ghost Toggle */}
            <div className="grid grid-cols-2 gap-3 pt-1">
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">
                  Kiosk Idle Reset
                </label>
                <select
                  value={config.inactivityTimeout}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      inactivityTimeout: Number(e.target.value)
                    }))
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700/80 text-xs text-white focus:outline-none focus:border-cyan-400"
                >
                  <option value={15}>15 Seconds</option>
                  <option value={30}>30 Seconds</option>
                  <option value={45}>45 Seconds</option>
                  <option value={60}>60 Seconds</option>
                  <option value={90}>90 Seconds</option>
                  <option value={0}>Disabled (Off)</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">
                  Visual Layer
                </label>
                <button
                  onClick={() =>
                    setConfig((prev) => ({
                      ...prev,
                      showCameraGhost: !prev.showCameraGhost
                    }))
                  }
                  className="w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700/80 text-xs text-slate-200 hover:border-cyan-400/50 transition"
                >
                  {config.showCameraGhost ? (
                    <>
                      <Eye className="w-3.5 h-3.5 text-cyan-400" />
                      <span>Silhouette On</span>
                    </>
                  ) : (
                    <>
                      <EyeOff className="w-3.5 h-3.5 text-slate-400" />
                      <span>Pure Generative</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </aside>
      )}

      {/* ==================================================================== */}
      {/* ABOUT / ARCHITECTURE INFO MODAL                                      */}
      {/* ==================================================================== */}
      {showInfoModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md">
          <div className="max-w-lg w-full p-6 rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl">
            <h3 className="text-lg font-bold text-white mb-2">
              About MovementSynth
            </h3>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed mb-4">
              MovementSynth turns any webcam-equipped display into a responsive sound installation.
              All computer vision and audio synthesis run 100% locally in your browser with zero
              video recording or network transmission.
            </p>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed mb-4">
              Created by <a href="https://ccastellanos.com" target="_blank">Carlos Castellanos</a>
            </p>
            <ul className="space-y-2 text-xs text-slate-300 mb-6 bg-slate-950/70 p-4 rounded-xl border border-slate-800">
              <li>
                <strong className="text-cyan-300">1. Optical Frame Differencing:</strong> Compares
                consecutive mirrored 80×60 luminance frames (`|I(t) - I(t-1)|`) to isolate movement
                across 8 spatial columns and compute gesture elevation (Y-centroid).
              </li>
              <li>
                <strong className="text-cyan-300">2. Spatial Polyphonic Synth:</strong> Maps each
                column to a stereo-panned voice routed through an algorithmic Convolver reverb and
                feedback delay.
              </li>
              <li>
                <strong className="text-cyan-300">3. Kiosk Exhibition Mode:</strong> Automatically
                fades out sound and resets to the Attract Screen after visitor inactivity. Press{' '}
                <kbd className="px-1.5 py-0.5 bg-slate-800 rounded border border-slate-700">H</kbd>{' '}
                to lock/unlock exhibition controls.
              </li>
            </ul>
            <button
              onClick={() => setShowInfoModal(false)}
              className="w-full py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-sm transition"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}