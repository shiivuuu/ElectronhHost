import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Expand,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  RotateCcw,
  Volume2,
  VolumeX,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  AudioSessionState,
  AudioSourceStatus,
  ConnectionState,
  QualityProfileId,
} from '@shared/types';
import { QUALITY_PROFILES } from '@shared/constants';
import type { ViewerInboundStats } from '../webrtc/viewerClient';

interface VideoStageProps {
  stream: MediaStream | null;
  state: ConnectionState;
  stats: ViewerInboundStats | null;
  qualityProfile: QualityProfileId;
  audioState: AudioSessionState;
  micStatus: AudioSourceStatus;
  micLevel: number;
  outputMuted: boolean;
  systemVolume: number;
  voiceVolume: number;
  onToggleMic: () => void;
  onToggleOutputMute: () => void;
  onChangeSystemVolume: (vol: number) => void;
  onChangeVoiceVolume: (vol: number) => void;
  onUnlockAudio: () => void;
  notice: string | null;
  onRetry: () => void;
  onLeave: () => void;
}

type ViewMode = 'normal' | 'fullscreen-fit' | 'fullscreen-fill';

const AUTO_HIDE_MS = 3500;

function getTouchDistance(touches: React.TouchList): number {
  const dx = touches[0].clientX - touches[1].clientX;
  const dy = touches[0].clientY - touches[1].clientY;
  return Math.hypot(dx, dy);
}

export function VideoStage({
  stream,
  state,
  stats,
  qualityProfile,
  audioState,
  micStatus,
  micLevel,
  outputMuted,
  systemVolume,
  voiceVolume,
  onToggleMic,
  onToggleOutputMute,
  onChangeSystemVolume,
  onChangeVoiceVolume,
  onUnlockAudio,
  notice,
  onRetry,
  onLeave,
}: VideoStageProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [showAudioPopover, setShowAudioPopover] = useState(false);

  const pinchRef = useRef<{ active: boolean; startDist: number; startZoom: number }>({
    active: false,
    startDist: 0,
    startZoom: 1,
  });

  const dragRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    moved: boolean;
  }>({
    active: false,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
    moved: false,
  });

  const [viewMode, setViewMode] = useState<ViewMode>('normal');
  const [controlsVisible, setControlsVisible] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isGestureActive, setIsGestureActive] = useState(false);

  const isFullscreen = viewMode !== 'normal';

  const scheduleHide = useCallback(() => {
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    hideTimerRef.current = setTimeout(() => {
      setControlsVisible(false);
    }, AUTO_HIDE_MS);
  }, []);

  const showControls = useCallback(() => {
    setControlsVisible(true);
    scheduleHide();
  }, [scheduleHide]);

  useEffect(() => {
    scheduleHide();
    return () => {
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    };
  }, [scheduleHide]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (stream) {
      video.defaultMuted = true;
      video.muted = true;
      video.srcObject = stream;
      void video.play().catch(() => {
        // Autoplay fallback handled by muted attribute; user can tap video
      });
    } else {
      video.srcObject = null;
    }
  }, [stream]);

  useEffect(() => {
    const onFsChange = () => {
      const fs = Boolean(document.fullscreenElement);
      if (!fs) {
        setViewMode((prev) => (prev === 'normal' ? prev : 'normal'));
        setZoom(1);
        setPan({ x: 0, y: 0 });
      }
      showControls();
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, [showControls]);

  const cycleViewMode = async () => {
    showControls();
    if (viewMode === 'normal') {
      setViewMode('fullscreen-fit');
      try {
        if (containerRef.current?.requestFullscreen) {
          await containerRef.current.requestFullscreen();
        }
      } catch {
        // CSS fullscreen fallback remains active via viewMode !== 'normal'
      }
      return;
    }

    if (viewMode === 'fullscreen-fit') {
      setViewMode('fullscreen-fill');
      return;
    }

    // fullscreen-fill -> normal
    setViewMode('normal');
    setZoom(1);
    setPan({ x: 0, y: 0 });
    if (document.fullscreenElement) {
      try {
        await document.exitFullscreen();
      } catch {
        // Ignore
      }
    }
  };

  const adjustZoom = (delta: number) => {
    showControls();
    setZoom((prev) => {
      const next = Math.min(3, Math.max(1, Number((prev + delta).toFixed(2))));
      if (next === 1) setPan({ x: 0, y: 0 });
      return next;
    });
  };

  const resetZoom = () => {
    showControls();
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const handleStageClick = () => {
    if (dragRef.current.moved) {
      dragRef.current.moved = false;
      return;
    }
    onUnlockAudio();
    void videoRef.current?.play().catch(() => {});
    if (showAudioPopover) {
      setShowAudioPopover(false);
    }
    if (controlsVisible) {
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
      setControlsVisible(false);
    } else {
      showControls();
    }
  };

  const viewModeLabel =
    viewMode === 'normal'
      ? 'Fullscreen (Fit)'
      : viewMode === 'fullscreen-fit'
        ? 'Fill Screen'
        : 'Exit Fullscreen';

  return (
    <div
      className={`stage-wrapper ${isFullscreen ? 'is-fullscreen' : ''}`}
      ref={containerRef}
      onClick={handleStageClick}
      onTouchStart={(e) => {
        if (e.touches.length === 2) {
          pinchRef.current = {
            active: true,
            startDist: getTouchDistance(e.touches),
            startZoom: zoom,
          };
          dragRef.current.active = false;
          setIsGestureActive(true);
        }
      }}
      onTouchMove={(e) => {
        if (pinchRef.current.active && e.touches.length === 2) {
          const dist = getTouchDistance(e.touches);
          if (pinchRef.current.startDist > 0) {
            const next = Math.min(
              3,
              Math.max(1, Number((pinchRef.current.startZoom * (dist / pinchRef.current.startDist)).toFixed(2)))
            );
            setZoom(next);
            if (next === 1) setPan({ x: 0, y: 0 });
          }
          dragRef.current.moved = true;
        }
      }}
      onTouchEnd={(e) => {
        if (e.touches.length < 2 && pinchRef.current.active) {
          pinchRef.current.active = false;
          setIsGestureActive(false);
          showControls();
        }
      }}
      onWheel={(e) => {
        if (!e.ctrlKey) return;
        e.preventDefault();
        adjustZoom(e.deltaY < 0 ? 0.15 : -0.15);
      }}
      onPointerDown={(e) => {
        if (zoom <= 1 || pinchRef.current.active) return;
        dragRef.current = {
          active: true,
          startX: e.clientX,
          startY: e.clientY,
          origX: pan.x,
          origY: pan.y,
          moved: false,
        };
        setIsGestureActive(true);
      }}
      onPointerMove={(e) => {
        if (!dragRef.current.active || zoom <= 1 || pinchRef.current.active) return;
        const dx = e.clientX - dragRef.current.startX;
        const dy = e.clientY - dragRef.current.startY;
        if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
          dragRef.current.moved = true;
        }
        setPan({ x: dragRef.current.origX + dx, y: dragRef.current.origY + dy });
      }}
      onPointerUp={() => {
        dragRef.current.active = false;
        setIsGestureActive(false);
      }}
    >
      {(state === 'Reconnecting' ||
        state === 'Disconnected' ||
        state === 'Connecting' ||
        notice ||
        (stats && stats.width === 0)) && (
        <div className="reconnect-banner" onClick={(e) => e.stopPropagation()}>
          <span>
            {notice ??
              (state === 'Connecting' || (stats && stats.width === 0)
                ? 'Establishing direct video stream...'
                : `Connection state: ${state}`)}
          </span>
          {(state === 'Disconnected' || state === 'Error') && (
            <button type="button" className="btn btn-secondary" onClick={onRetry}>
              Retry
            </button>
          )}
        </div>
      )}

      <video
        ref={videoRef}
        className={`stage-video ${viewMode === 'fullscreen-fill' ? 'fill-mode' : ''}`}
        autoPlay
        playsInline
        muted
        style={{
          transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
          cursor: zoom > 1 ? 'grab' : 'default',
          transition: isGestureActive ? 'none' : undefined,
        }}
      />

      <div
        className={`stage-controls ${controlsVisible ? 'visible' : 'hidden'}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="stats-pill">
          <div className="stats-row">
            <span>{QUALITY_PROFILES[qualityProfile]?.label ?? qualityProfile}</span>
            <span>
              {stats && stats.width > 0 ? `${stats.width}×${stats.height}` : 'Waiting'}
            </span>
            <span>{stats ? `${stats.fps} FPS` : '-- FPS'}</span>
            <span>{stats ? `${stats.bitrateKbps} kbps` : '-- kbps'}</span>
            <span>{stats ? `Loss: ${stats.packetsLost}` : 'Loss: --'}</span>
          </div>
        </div>

        <div className="actions-row">
          {showAudioPopover && (
            <div className="audio-popover">
              <div className="audio-pop-row">
                <span>System</span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={outputMuted ? 0 : systemVolume}
                  onChange={(e) => onChangeSystemVolume(Number(e.target.value))}
                />
              </div>
              <div className="audio-pop-row">
                <span>Voice</span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={outputMuted ? 0 : voiceVolume}
                  onChange={(e) => onChangeVoiceVolume(Number(e.target.value))}
                />
              </div>
            </div>
          )}

          <button
            type="button"
            className={`stage-icon-btn ${
              !outputMuted && (audioState.systemAudio === 'active' || audioState.hostMic === 'active')
                ? 'is-live'
                : ''
            }`}
            onClick={() => {
              showControls();
              onUnlockAudio();
              if (!showAudioPopover) {
                setShowAudioPopover(true);
              } else {
                onToggleOutputMute();
              }
            }}
            aria-label={outputMuted ? 'Unmute audio' : 'Audio & volume'}
            title={outputMuted ? 'Unmute audio' : 'Audio & volume'}
          >
            {outputMuted ? <VolumeX size={16} /> : <Volume2 size={16} />}
          </button>

          <button
            type="button"
            className={`stage-icon-btn ${micStatus === 'active' ? 'is-live' : ''}`}
            disabled={!audioState.viewerMicAllowed}
            onClick={() => {
              showControls();
              onToggleMic();
            }}
            aria-label={micStatus === 'active' ? 'Mute microphone' : 'Enable microphone'}
            title={
              !audioState.viewerMicAllowed
                ? 'Host disabled viewer microphone'
                : micStatus === 'active'
                  ? 'Mute microphone'
                  : 'Speak to host'
            }
          >
            {micStatus === 'active' ? <Mic size={16} /> : <MicOff size={16} />}
            {micStatus === 'active' && micLevel > 6 && <span className="mic-live-dot" />}
          </button>

          {(isFullscreen || zoom > 1) && (
            <div className="zoom-group">
              <button
                type="button"
                className="stage-icon-btn"
                onClick={() => adjustZoom(-0.25)}
                disabled={zoom <= 1}
                aria-label="Zoom out"
                title="Zoom out"
              >
                <ZoomOut size={15} />
              </button>
              <span className="zoom-label">{Math.round(zoom * 100)}%</span>
              <button
                type="button"
                className="stage-icon-btn"
                onClick={() => adjustZoom(0.25)}
                disabled={zoom >= 3}
                aria-label="Zoom in"
                title="Zoom in"
              >
                <ZoomIn size={15} />
              </button>
              {zoom > 1 && (
                <button
                  type="button"
                  className="stage-icon-btn"
                  onClick={resetZoom}
                  aria-label="Reset zoom"
                  title="Reset zoom"
                >
                  <RotateCcw size={14} />
                </button>
              )}
            </div>
          )}

          <button
            type="button"
            className="stage-icon-btn"
            onClick={cycleViewMode}
            aria-label={viewModeLabel}
            title={viewModeLabel}
          >
            {viewMode === 'normal' ? (
              <Maximize2 size={16} />
            ) : viewMode === 'fullscreen-fit' ? (
              <Expand size={16} />
            ) : (
              <Minimize2 size={16} />
            )}
          </button>
          <button
            type="button"
            className="stage-icon-btn"
            onClick={onLeave}
            aria-label="Leave"
            title="Leave"
          >
            <X size={16} />
          </button>
        </div>
      </div>
    </div>
  );
}
