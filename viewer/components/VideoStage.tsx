import { useCallback, useEffect, useRef, useState } from 'react';
import { Maximize2, Minimize2, RotateCcw, X, ZoomIn, ZoomOut } from 'lucide-react';
import type { ConnectionState, QualityProfileId } from '@shared/types';
import { QUALITY_PROFILES } from '@shared/constants';
import type { ViewerInboundStats } from '../webrtc/viewerClient';

interface VideoStageProps {
  stream: MediaStream | null;
  state: ConnectionState;
  stats: ViewerInboundStats | null;
  qualityProfile: QualityProfileId;
  notice: string | null;
  onRetry: () => void;
  onLeave: () => void;
}

const AUTO_HIDE_MS = 3500;

export function VideoStage({
  stream,
  state,
  stats,
  qualityProfile,
  notice,
  onRetry,
  onLeave,
}: VideoStageProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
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

  const [nativeFullscreen, setNativeFullscreen] = useState(false);
  const [pseudoFullscreen, setPseudoFullscreen] = useState(false);
  const isFullscreen = nativeFullscreen || pseudoFullscreen;

  const [controlsVisible, setControlsVisible] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });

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
      setNativeFullscreen(fs);
      if (!fs && !pseudoFullscreen) {
        setZoom(1);
        setPan({ x: 0, y: 0 });
      }
      showControls();
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, [pseudoFullscreen, showControls]);

  const toggleFullscreen = async () => {
    showControls();
    if (isFullscreen) {
      setPseudoFullscreen(false);
      setZoom(1);
      setPan({ x: 0, y: 0 });
      if (document.fullscreenElement) {
        try {
          await document.exitFullscreen();
        } catch {
          // Ignore
        }
      }
      return;
    }

    try {
      if (containerRef.current && containerRef.current.requestFullscreen) {
        await containerRef.current.requestFullscreen();
        setNativeFullscreen(true);
      } else {
        setPseudoFullscreen(true);
      }
    } catch {
      // Fallback to CSS full-viewport fullscreen on browsers that block native API
      setPseudoFullscreen(true);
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
    void videoRef.current?.play().catch(() => {});
    if (controlsVisible) {
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
      setControlsVisible(false);
    } else {
      showControls();
    }
  };

  return (
    <div
      className={`stage-wrapper ${isFullscreen ? 'is-fullscreen' : ''}`}
      ref={containerRef}
      onClick={handleStageClick}
      onPointerDown={(e) => {
        if (zoom <= 1) return;
        dragRef.current = {
          active: true,
          startX: e.clientX,
          startY: e.clientY,
          origX: pan.x,
          origY: pan.y,
          moved: false,
        };
      }}
      onPointerMove={(e) => {
        if (!dragRef.current.active || zoom <= 1) return;
        const dx = e.clientX - dragRef.current.startX;
        const dy = e.clientY - dragRef.current.startY;
        if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
          dragRef.current.moved = true;
        }
        setPan({ x: dragRef.current.origX + dx, y: dragRef.current.origY + dy });
      }}
      onPointerUp={() => {
        dragRef.current.active = false;
      }}
    >
      {(state === 'Reconnecting' || state === 'Disconnected' || notice) && (
        <div className="reconnect-banner" onClick={(e) => e.stopPropagation()}>
          <span>{notice ?? `Connection state: ${state}`}</span>
          {(state === 'Disconnected' || state === 'Error') && (
            <button type="button" className="btn btn-secondary" onClick={onRetry}>
              Retry
            </button>
          )}
        </div>
      )}

      <video
        ref={videoRef}
        className="stage-video"
        autoPlay
        playsInline
        muted
        style={{
          transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
          cursor: zoom > 1 ? 'grab' : 'default',
        }}
      />

      <div
        className={`stage-controls ${controlsVisible ? 'visible' : 'hidden'}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="stats-row">
          <span>{QUALITY_PROFILES[qualityProfile]?.label ?? qualityProfile}</span>
          <span>
            {stats && stats.width > 0 ? `${stats.width}×${stats.height}` : 'Waiting'}
          </span>
          <span>{stats ? `${stats.fps} FPS` : '-- FPS'}</span>
          <span>{stats ? `${stats.bitrateKbps} kbps` : '-- kbps'}</span>
          <span>{stats ? `Loss: ${stats.packetsLost}` : 'Loss: --'}</span>
        </div>

        <div className="actions-row">
          {isFullscreen && (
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
            onClick={toggleFullscreen}
            aria-label={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
            title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
          >
            {isFullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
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
