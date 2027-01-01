import { useEffect, useRef, useState } from 'react';
import { Maximize2, Minimize2, X } from 'lucide-react';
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
  const [isFullscreen, setIsFullscreen] = useState(false);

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
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement && containerRef.current) {
        await containerRef.current.requestFullscreen();
      } else if (document.fullscreenElement) {
        await document.exitFullscreen();
      }
    } catch {
      // Fullscreen may not be supported on all mobile browsers
    }
  };

  return (
    <div className="stage-wrapper" ref={containerRef}>
      {(state === 'Reconnecting' || state === 'Disconnected' || notice) && (
        <div className="reconnect-banner">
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
        onClick={() => {
          void videoRef.current?.play().catch(() => {});
        }}
      />

      <div className="stage-controls">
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
