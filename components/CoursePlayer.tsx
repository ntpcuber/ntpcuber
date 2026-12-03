"use client";

import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import dynamic from "next/dynamic";
import { Play, Pause, Maximize, Minimize } from "lucide-react";

const ReactPlayer = dynamic(() => import("react-player"), {
  ssr: false,
  loading: () => <div className="w-full h-full bg-black animate-pulse" />,
});

export const PLAYBACK_RATES = [0.5, 0.75, 1, 1.25, 1.5, 2] as const;

export interface PlayerPrefs {
  volume: number;
  muted: boolean;
  rate: number;
}

export interface CoursePlayerLabels {
  play: string;
  pause: string;
  mute: string;
  unmute: string;
  volume: string;
  seek: string;
  speed: string;
  fullscreen: string;
  exitFullscreen: string;
}

interface CoursePlayerProps {
  src: string;
  /** Try to start playing as soon as the video loads (e.g. after a lesson change). */
  autoPlay: boolean;
  prefs: PlayerPrefs;
  onPrefsChange: (prefs: PlayerPrefs) => void;
  /** Called with the watched fraction (0–1) on every time update. */
  onProgress?: (fraction: number) => void;
  onEnded?: () => void;
  labels: CoursePlayerLabels;
}

/** How long to wait for a requested play to actually start before assuming the browser blocked it. */
const AUTOPLAY_TIMEOUT_MS = 2500;
/** Controls fade out after this long without mouse / touch / keyboard activity while playing. */
const CONTROLS_IDLE_MS = 5000;
/** When the mouse leaves the video, hide a little sooner (YouTube-like). */
const CONTROLS_LEAVE_MS = 1000;

type FullscreenDoc = Document & {
  webkitFullscreenEnabled?: boolean;
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
};
type FullscreenEl = HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void };

function canFullscreen() {
  const d = document as FullscreenDoc;
  return Boolean(d.fullscreenEnabled || d.webkitFullscreenEnabled);
}
const noopSubscribe = () => () => {};

function formatTime(seconds: number) {
  if (!seconds || !isFinite(seconds)) return "0:00";
  const s = Math.floor(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/**
 * Custom-controls YouTube player.
 * Mount with a `key` per lesson so playback state resets on lesson change.
 *
 * State model:
 *  - `wantPlaying` is what we ask the player to do (react-player's `playing` prop).
 *  - `isPlaying` is what the player reports via its media events.
 *  The UI reads `isPlaying`, so it never lies when YouTube pauses on its own
 *  (click inside the iframe, autoplay blocked, video ended).
 */
export default function CoursePlayer({
  src,
  autoPlay,
  prefs,
  onPrefsChange,
  onProgress,
  onEnded,
  labels,
}: CoursePlayerProps) {
  const playerRef = useRef<HTMLVideoElement | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const pointerSeekingRef = useRef(false);
  const resumeAfterSeekRef = useRef(false);

  const [wantPlaying, setWantPlaying] = useState(autoPlay);
  const [isPlaying, setIsPlaying] = useState(false);
  const [loaded, setLoaded] = useState(false);
  // The player acknowledged a play request ("play" fires on PLAYING or BUFFERING).
  const [started, setStarted] = useState(false);
  // Browser refused to start playback from our controls (common on iOS).
  // We then step our overlay aside so the next tap lands on YouTube's own play button.
  const [playBlocked, setPlayBlocked] = useState(false);

  const [played, setPlayed] = useState(0);
  const [playedSeconds, setPlayedSeconds] = useState(0);
  const [duration, setDuration] = useState(0);

  const [speedMenuOpen, setSpeedMenuOpen] = useState(false);
  // Server snapshot is false so SSR and hydration agree; real value is read on the client.
  const fullscreenSupported = useSyncExternalStore(noopSubscribe, canFullscreen, () => false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Auto-hide: controls are "awake" after activity and go to sleep after CONTROLS_IDLE_MS.
  const [controlsAwake, setControlsAwake] = useState(true);
  const [keyboardFocusInControls, setKeyboardFocusInControls] = useState(false);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastPointerTypeRef = useRef<string>("mouse");

  const scheduleHide = useCallback((ms: number) => {
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    hideTimerRef.current = setTimeout(() => setControlsAwake(false), ms);
  }, []);

  /** Any user activity: show the controls and restart the idle timer. */
  const wakeControls = useCallback(() => {
    setControlsAwake(true);
    scheduleHide(CONTROLS_IDLE_MS);
  }, [scheduleHide]);

  const hideControlsNow = useCallback(() => {
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    setControlsAwake(false);
  }, []);

  useEffect(() => () => {
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
  }, []);

  // ── Autoplay watchdog ────────────────────────────────────────────────────────
  useEffect(() => {
    // Only trips when the player never even acknowledged the play request,
    // so slow buffering on a bad connection is not mistaken for a block.
    if (!loaded || !wantPlaying || started) return;
    const timer = setTimeout(() => {
      setWantPlaying(false);
      setPlayBlocked(true);
    }, AUTOPLAY_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [loaded, wantPlaying, started]);

  // ── Fullscreen tracking ──────────────────────────────────────────────────────
  useEffect(() => {
    const onChange = () => {
      const d = document as FullscreenDoc;
      const el = d.fullscreenElement ?? d.webkitFullscreenElement ?? null;
      setIsFullscreen(el !== null && el === containerRef.current);
    };
    document.addEventListener("fullscreenchange", onChange);
    document.addEventListener("webkitfullscreenchange", onChange);
    return () => {
      document.removeEventListener("fullscreenchange", onChange);
      document.removeEventListener("webkitfullscreenchange", onChange);
    };
  }, []);

  const toggleFullscreen = useCallback(async () => {
    const d = document as FullscreenDoc;
    const el = containerRef.current as FullscreenEl | null;
    if (!el) return;
    try {
      if (d.fullscreenElement || d.webkitFullscreenElement) {
        await (d.exitFullscreen?.() ?? d.webkitExitFullscreen?.());
      } else {
        await (el.requestFullscreen?.() ?? el.webkitRequestFullscreen?.());
      }
    } catch {
      // Fullscreen refused (e.g. not triggered by a user gesture) — nothing to do.
    }
  }, []);

  // ── Media events ─────────────────────────────────────────────────────────────
  const handleTimeUpdate = (event: React.SyntheticEvent<HTMLVideoElement>) => {
    const target = event.currentTarget;
    const current = target.currentTime || 0;
    const total = target.duration || duration;
    setPlayedSeconds(current);
    if (total > 0) {
      if (!pointerSeekingRef.current) setPlayed(current / total);
      onProgress?.(current / total);
    }
  };

  const handleDurationChange = (event: React.SyntheticEvent<HTMLVideoElement>) => {
    setDuration(event.currentTarget.duration || 0);
    setLoaded(true);
  };

  const handlePlay = () => {
    setStarted(true);
    setWantPlaying(true);
    setPlayBlocked(false);
  };

  const handlePlaying = () => {
    setIsPlaying(true);
    setWantPlaying(true);
    setPlayBlocked(false);
    // Start (or restart) the idle countdown whenever playback (re)starts.
    wakeControls();
  };

  const handlePause = () => {
    setIsPlaying(false);
    setStarted(false);
    // Keep the request in sync, otherwise react-player calls play() again on the next render.
    if (!pointerSeekingRef.current) setWantPlaying(false);
  };

  const handleEnded = () => {
    setIsPlaying(false);
    setStarted(false);
    setWantPlaying(false);
    onEnded?.();
  };

  // ── Controls ─────────────────────────────────────────────────────────────────
  const togglePlay = () => {
    if (isPlaying) {
      setWantPlaying(false);
    } else {
      setPlayBlocked(false);
      setWantPlaying(true);
    }
  };

  const seekTo = (fraction: number) => {
    const el = playerRef.current;
    if (!el || duration <= 0) return;
    el.currentTime = fraction * duration;
    setPlayedSeconds(fraction * duration);
  };

  const handleSeekPointerDown = () => {
    pointerSeekingRef.current = true;
    resumeAfterSeekRef.current = isPlaying || wantPlaying;
    setWantPlaying(false);
  };

  const handleSeekChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = parseFloat(e.target.value);
    setPlayed(value);
    // Keyboard (arrow keys / Home / End) has no pointer-up, so seek right away.
    if (!pointerSeekingRef.current) seekTo(value);
  };

  const handleSeekPointerUp = (e: React.PointerEvent<HTMLInputElement>) => {
    if (!pointerSeekingRef.current) return;
    pointerSeekingRef.current = false;
    seekTo(parseFloat(e.currentTarget.value));
    if (resumeAfterSeekRef.current) setWantPlaying(true);
  };

  const setVolume = (volume: number) => onPrefsChange({ ...prefs, volume, muted: volume === 0 });
  const toggleMute = () => {
    // Unmuting at volume 0 would stay silent, so bring it back to a sensible level.
    if (prefs.muted || prefs.volume === 0) {
      onPrefsChange({ ...prefs, muted: false, volume: prefs.volume === 0 ? 0.8 : prefs.volume });
    } else {
      onPrefsChange({ ...prefs, muted: true });
    }
  };
  const setRate = (rate: number) => {
    onPrefsChange({ ...prefs, rate });
    setSpeedMenuOpen(false);
  };

  const silent = prefs.muted || prefs.volume === 0;
  const showOverlay = !isPlaying && !playBlocked;
  // Never hide while paused/loading/ended, with the speed menu open, or for keyboard users.
  const controlsPinned = !isPlaying || speedMenuOpen || keyboardFocusInControls;
  const controlsVisible = controlsPinned || controlsAwake;

  // ── Activity layer (sits over the YouTube iframe while playing) ─────────────
  // The iframe is cross-origin, so mouse moves and taps inside it never reach this page.
  // This transparent layer catches them instead.
  const handleLayerPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    lastPointerTypeRef.current = e.pointerType;
  };
  const handleLayerPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse") wakeControls();
  };
  // Leaving the whole player (not just moving onto the controls) hides sooner.
  const handleContainerPointerLeave = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse" && isPlaying) scheduleHide(CONTROLS_LEAVE_MS);
  };
  const handleLayerClick = () => {
    if (lastPointerTypeRef.current === "mouse") {
      // Desktop: click the video to pause/play, like YouTube.
      togglePlay();
      wakeControls();
    } else if (controlsAwake) {
      // Touch: tap toggles the controls; it never pauses.
      hideControlsNow();
    } else {
      wakeControls();
    }
  };

  const handleControlsFocus = (e: React.FocusEvent<HTMLDivElement>) => {
    // Only keyboard focus pins the controls; a mouse click on a button shouldn't.
    if (e.target.matches(":focus-visible")) setKeyboardFocusInControls(true);
  };
  const handleControlsBlur = (e: React.FocusEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      setKeyboardFocusInControls(false);
      wakeControls();
    }
  };

  return (
    <div
      ref={containerRef}
      className="relative aspect-video bg-black rounded-xl overflow-hidden shadow-2xl [&:fullscreen]:rounded-none"
      onPointerLeave={handleContainerPointerLeave}
    >
      <ReactPlayer
        ref={playerRef}
        src={src}
        playing={wantPlaying}
        controls={false}
        volume={prefs.volume}
        muted={prefs.muted}
        playbackRate={prefs.rate}
        width="100%"
        height="100%"
        onTimeUpdate={handleTimeUpdate}
        onDurationChange={handleDurationChange}
        onPlay={handlePlay}
        onPlaying={handlePlaying}
        onPause={handlePause}
        onEnded={handleEnded}
        config={{
          youtube: {
            origin: typeof window !== "undefined" ? window.location.origin : undefined,
          },
        }}
      />

      {/* Activity layer while playing — hides the cursor along with the controls */}
      {isPlaying && !playBlocked && (
        <div
          aria-hidden="true"
          className={`absolute inset-0 z-10 ${controlsVisible ? "cursor-pointer" : "cursor-none"}`}
          onPointerDown={handleLayerPointerDown}
          onPointerMove={handleLayerPointerMove}
          onClick={handleLayerClick}
        />
      )}

      {/* Click-to-play overlay: shown whenever the video is not actually playing */}
      {showOverlay && (
        <button
          type="button"
          aria-label={labels.play}
          onClick={togglePlay}
          className="absolute inset-0 z-10 flex items-center justify-center bg-black/40 cursor-pointer"
        >
          {wantPlaying ? (
            <span className="w-12 h-12 border-4 border-white/80 border-t-transparent rounded-full animate-spin" />
          ) : (
            <span className="w-20 h-20 bg-blue-600 rounded-full flex items-center justify-center text-white shadow-2xl hover:scale-110 transition-transform">
              <Play size={40} fill="currentColor" className="ml-1" />
            </span>
          )}
        </button>
      )}

      {/* Bottom controls — auto-hide after CONTROLS_IDLE_MS of inactivity while playing */}
      <div
        className={`absolute bottom-0 left-0 right-0 px-3 pb-3 pt-8 bg-gradient-to-t from-black/90 via-black/60 to-transparent transition-opacity duration-300 z-20 ${
          // The gradient padding is click-through (so taps reach the video on small screens);
          // only the actual control rows catch pointer events, and only while visible.
          controlsVisible ? "opacity-100 pointer-events-none [&>*]:pointer-events-auto" : "opacity-0 pointer-events-none"
        }`}
        onClick={(e) => e.stopPropagation()}
        onPointerMove={wakeControls}
        onPointerDown={wakeControls}
        onKeyDown={wakeControls}
        onFocus={handleControlsFocus}
        onBlur={handleControlsBlur}
      >
        {/* Seek bar */}
        <div className="flex items-center mb-2">
          <input
            type="range"
            min={0}
            max={1}
            step="any"
            value={played}
            aria-label={labels.seek}
            aria-valuetext={`${formatTime(playedSeconds)} / ${formatTime(duration)}`}
            disabled={duration <= 0}
            onPointerDown={handleSeekPointerDown}
            onPointerUp={handleSeekPointerUp}
            onPointerCancel={handleSeekPointerUp}
            onChange={handleSeekChange}
            className="player-range w-full touch-none"
            style={{ "--progress": `${played * 100}%` } as React.CSSProperties}
          />
        </div>

        <div className="flex items-center justify-between text-white">
          {/* Left: play + volume + time */}
          <div className="flex items-center gap-1 min-w-0">
            <button
              type="button"
              onClick={togglePlay}
              aria-label={isPlaying ? labels.pause : labels.play}
              className="w-11 h-11 flex items-center justify-center rounded-full hover:bg-white/10 active:bg-white/20 transition-colors"
            >
              {isPlaying ? <Pause size={20} /> : <Play size={20} fill="currentColor" />}
            </button>

            <button
              type="button"
              onClick={toggleMute}
              aria-label={silent ? labels.unmute : labels.mute}
              className="w-11 h-11 flex items-center justify-center rounded-full hover:bg-white/10 active:bg-white/20 transition-colors"
            >
              {silent ? (
                <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M16.5 12c0-1.77-1.02-3.29-2.5-4.03v2.21l2.45 2.45c.03-.2.05-.41.05-.63zm2.5 0c0 .94-.2 1.82-.54 2.64l1.51 1.51C20.63 14.91 21 13.5 21 12c0-4.28-2.99-7.86-7-8.77v2.06c2.89.86 5 3.54 5 6.71zM4.27 3L3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.18v2.06c1.38-.31 2.63-.95 3.69-1.81L19.73 21 21 19.73l-9-9L4.27 3zM12 4L9.91 6.09 12 8.18V4z" />
                </svg>
              ) : (
                <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02z" />
                </svg>
              )}
            </button>

            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={silent ? 0 : prefs.volume}
              aria-label={labels.volume}
              onChange={(e) => setVolume(parseFloat(e.target.value))}
              className="player-range w-16 sm:w-24 touch-none"
              style={{ "--progress": `${(silent ? 0 : prefs.volume) * 100}%` } as React.CSSProperties}
            />

            <span className="text-xs font-mono tabular-nums pl-2 whitespace-nowrap">
              {formatTime(playedSeconds)} / {formatTime(duration)}
            </span>
          </div>

          {/* Right: speed + fullscreen */}
          <div className="flex items-center gap-1 shrink-0">
            <div className="relative">
              <button
                type="button"
                onClick={() => setSpeedMenuOpen((o) => !o)}
                aria-label={labels.speed}
                aria-haspopup="menu"
                aria-expanded={speedMenuOpen}
                className="h-11 min-w-11 px-2 flex items-center justify-center rounded-full text-xs font-bold tabular-nums hover:bg-white/10 active:bg-white/20 transition-colors"
              >
                {prefs.rate}×
              </button>
              {speedMenuOpen && (
                <div
                  role="menu"
                  className="absolute bottom-12 right-0 bg-neutral-900/95 border border-neutral-700 rounded-lg py-1 shadow-xl"
                >
                  {PLAYBACK_RATES.map((rate) => (
                    <button
                      key={rate}
                      type="button"
                      role="menuitemradio"
                      aria-checked={prefs.rate === rate}
                      onClick={() => setRate(rate)}
                      className={`block w-full px-4 py-1.5 text-left text-sm tabular-nums hover:bg-white/10 ${
                        prefs.rate === rate ? "text-blue-400 font-bold" : "text-white"
                      }`}
                    >
                      {rate}×
                    </button>
                  ))}
                </div>
              )}
            </div>

            {fullscreenSupported && (
              <button
                type="button"
                onClick={toggleFullscreen}
                aria-label={isFullscreen ? labels.exitFullscreen : labels.fullscreen}
                className="w-11 h-11 flex items-center justify-center rounded-full hover:bg-white/10 active:bg-white/20 transition-colors"
              >
                {isFullscreen ? <Minimize size={20} /> : <Maximize size={20} />}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
