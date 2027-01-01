import { useCallback, useEffect, useRef, useState } from 'react';
import { INTERNET_RTC_CONFIG, OFFLINE_RTC_CONFIG, QUALITY_PROFILES } from '@shared/constants';
import { ManagedPeerConnection } from '@streaming/peerConnection';
import { AdaptiveQualityController } from '@streaming/qualityController';
import { extractOutboundStats, type PreviousStatsSample } from '@streaming/networkStats';
import type {
  ConnectionMode,
  ConnectionState,
  QualityProfileId,
  SessionInfo,
  SignalingMessage,
  ViewerInfo,
  ViewerStreamStats,
} from '@shared/types';

interface ActivePeerEntry {
  viewer: ViewerInfo;
  peer: ManagedPeerConnection;
  quality: AdaptiveQualityController;
  prevSample: PreviousStatsSample | null;
  statsTimer: ReturnType<typeof setInterval> | null;
}

export function useHostStreamer() {
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [viewers, setViewers] = useState<ViewerInfo[]>([]);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [qualityProfile, setQualityProfile] = useState<QualityProfileId>('text-clarity');
  const [autoAdaptive, setAutoAdaptive] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [hostState, setHostState] = useState<ConnectionState>('Idle');

  const peersRef = useRef(new Map<string, ActivePeerEntry>());
  const streamRef = useRef<MediaStream | null>(null);
  const qualityProfileRef = useRef<QualityProfileId>(qualityProfile);
  const autoAdaptiveRef = useRef(autoAdaptive);
  const modeRef = useRef<ConnectionMode>('wifi');

  qualityProfileRef.current = qualityProfile;
  autoAdaptiveRef.current = autoAdaptive;

  const cleanupPeer = useCallback((viewerId: string) => {
    const entry = peersRef.current.get(viewerId);
    if (!entry) return;
    if (entry.statsTimer) clearInterval(entry.statsTimer);
    entry.peer.close();
    peersRef.current.delete(viewerId);
    setViewers(Array.from(peersRef.current.values()).map((e) => e.viewer));
  }, []);

  const stopSharing = useCallback(async () => {
    for (const viewerId of Array.from(peersRef.current.keys())) {
      cleanupPeer(viewerId);
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setLocalStream(null);
    setSession(null);
    setViewers([]);
    setHostState('Idle');
    await window.desktopApi.stopSession();
  }, [cleanupPeer]);

  const startSharing = useCallback(
    async (params: {
      sourceId: string;
      interfaceAddress: string;
      mode: ConnectionMode;
      qualityProfile: QualityProfileId;
      autoAdaptive: boolean;
      relayUrl?: string;
    }) => {
      setError(null);
      setHostState('Creating session');
      setQualityProfile(params.qualityProfile);
      setAutoAdaptive(params.autoAdaptive);
      modeRef.current = params.mode;

      try {
        await window.desktopApi.selectCaptureSource(params.sourceId);
        const stream = await navigator.mediaDevices.getDisplayMedia({
          video: {
            frameRate: { ideal: 60, max: 60 },
            width: { max: 1920 },
            height: { max: 1080 },
          },
          audio: false,
        });

        const videoTrack = stream.getVideoTracks()[0];
        if (!videoTrack) {
          throw new Error('No video track returned from screen capture.');
        }

        videoTrack.onended = () => {
          void stopSharing();
        };

        streamRef.current = stream;
        setLocalStream(stream);

        const created = await window.desktopApi.startSession({
          interfaceAddress: params.interfaceAddress,
          mode: params.mode,
          qualityProfile: params.qualityProfile,
          relayUrl: params.relayUrl,
        });

        setSession(created);
        setHostState('Waiting for viewers');
      } catch (err) {
        if (streamRef.current) {
          streamRef.current.getTracks().forEach((t) => t.stop());
          streamRef.current = null;
        }
        setLocalStream(null);
        setHostState('Error');
        setError(err instanceof Error ? err.message : 'Failed to start screen sharing.');
      }
    },
    [stopSharing]
  );

  const changeQualityProfile = useCallback(async (nextProfile: QualityProfileId) => {
    setQualityProfile(nextProfile);
    const hint = nextProfile === 'text-clarity' ? 'detail' : 'motion';
    const track = streamRef.current?.getVideoTracks()[0];
    if (track && 'contentHint' in track) {
      track.contentHint = hint;
    }
    for (const [viewerId, entry] of peersRef.current.entries()) {
      entry.quality.setManualProfile(nextProfile);
      const sender = entry.peer.getVideoSender();
      if (sender) {
        await entry.quality.applyToSender(sender, nextProfile);
      }
      entry.viewer = { ...entry.viewer, qualityProfile: nextProfile };
      await window.desktopApi.sendSignaling({
        type: 'quality-update',
        viewerId,
        profile: nextProfile,
      });
    }
    setViewers(Array.from(peersRef.current.values()).map((e) => e.viewer));
  }, []);

  const toggleAutoAdaptive = useCallback((enabled: boolean) => {
    setAutoAdaptive(enabled);
    for (const entry of peersRef.current.values()) {
      entry.quality.setAutoEnabled(enabled);
    }
  }, []);

  const kickViewer = useCallback(
    async (viewerId: string) => {
      cleanupPeer(viewerId);
      await window.desktopApi.kickViewer(viewerId);
    },
    [cleanupPeer]
  );

  // Subscribe to signaling and viewer lifecycle events from main process
  useEffect(() => {
    const unsubJoined = window.desktopApi.onViewerJoined(async (viewer) => {
      const stream = streamRef.current;
      if (!stream) return;

      cleanupPeer(viewer.viewerId);

      const quality = new AdaptiveQualityController(
        qualityProfileRef.current,
        autoAdaptiveRef.current
      );

      const rtcConfig =
        modeRef.current === 'direct-stream' ? INTERNET_RTC_CONFIG : OFFLINE_RTC_CONFIG;

      const peer = new ManagedPeerConnection(
        {
          onIceCandidate: (candidate) => {
            void window.desktopApi.sendSignaling({
              type: 'ice-candidate',
              viewerId: viewer.viewerId,
              candidate,
            });
          },
          onStateChange: (state) => {
            const entry = peersRef.current.get(viewer.viewerId);
            if (entry) {
              entry.viewer = { ...entry.viewer, state };
              setViewers(Array.from(peersRef.current.values()).map((e) => e.viewer));
            }
            void window.desktopApi.updateViewerState(viewer.viewerId, state);
            if (state === 'Connected') {
              setHostState('Connected');
              setError(null);
            }
          },
        },
        rtcConfig
      );

      const activeProfile = qualityProfileRef.current;
      const hint = activeProfile === 'text-clarity' ? 'detail' : 'motion';
      const sender = peer.attachStream(stream, hint);

      const entry: ActivePeerEntry = {
        viewer: { ...viewer, state: 'Connecting', qualityProfile: qualityProfileRef.current },
        peer,
        quality,
        prevSample: null,
        statsTimer: null,
      };

      peersRef.current.set(viewer.viewerId, entry);
      setViewers(Array.from(peersRef.current.values()).map((e) => e.viewer));

      entry.statsTimer = setInterval(async () => {
        const current = peersRef.current.get(viewer.viewerId);
        if (!current) return;
        try {
          const report = await current.peer.pc.getStats();
          const parsed = extractOutboundStats(report, current.prevSample);
          current.prevSample = parsed.nextSample;

          const decision = current.quality.evaluate(
            parsed.stats,
            parsed.availableOutgoingBitrateBps
          );
          if (decision.changed) {
            const videoSender = current.peer.getVideoSender();
            if (videoSender) {
              try {
                await current.quality.applyToSender(videoSender, decision.nextProfile);
              } catch {
                // Ignore if browser rejects parameter update mid-transition
              }
            }
            void window.desktopApi.sendSignaling({
              type: 'quality-update',
              viewerId: viewer.viewerId,
              profile: decision.nextProfile,
            });
          }

          const activeProfile = current.quality.getProfile();
          current.viewer = {
            ...current.viewer,
            stats: parsed.stats as ViewerStreamStats,
            qualityProfile: activeProfile,
          };
          setViewers(Array.from(peersRef.current.values()).map((e) => e.viewer));
          void window.desktopApi.updateViewerStats(
            viewer.viewerId,
            parsed.stats,
            activeProfile
          );
        } catch {
          // Ignore transient stats errors during teardown
        }
      }, 2000);

      try {
        const profileCfg = QUALITY_PROFILES[activeProfile];
        const startKbps = Math.round(profileCfg.maxBitrateBps / 1000);
        const minKbps = Math.round(profileCfg.minBitrateBps / 1000);
        const offer = await peer.createOffer(startKbps, minKbps);
        await window.desktopApi.sendSignaling({
          type: 'offer',
          viewerId: viewer.viewerId,
          sdp: offer,
        });

        if (sender) {
          try {
            await quality.applyToSender(sender, qualityProfileRef.current);
          } catch {
            // Some platforms reject setParameters before answer is received; stats loop will retry
          }
        }
      } catch (err) {
        setError(
          err instanceof Error
            ? `Failed to start video stream: ${err.message}`
            : 'Failed to create WebRTC offer.'
        );
      }
    });

    const unsubLeft = window.desktopApi.onViewerLeft((viewerId) => {
      cleanupPeer(viewerId);
      if (peersRef.current.size === 0 && streamRef.current) {
        setHostState('Waiting for viewers');
      }
    });

    const unsubSig = window.desktopApi.onSignalingMessage(async (msg: SignalingMessage) => {
      if (!('viewerId' in msg) || !msg.viewerId) return;
      const entry = peersRef.current.get(msg.viewerId);
      if (!entry) return;

      if (msg.type === 'answer') {
        await entry.peer.acceptAnswer(msg.sdp);
      } else if (msg.type === 'ice-candidate') {
        await entry.peer.addIceCandidate(msg.candidate);
      }
    });

    const unsubExpired = window.desktopApi.onSessionExpired(() => {
      void stopSharing();
      setError('Sharing session expired.');
    });

    return () => {
      unsubJoined();
      unsubLeft();
      unsubSig();
      unsubExpired();
    };
  }, [cleanupPeer, stopSharing]);

  return {
    session,
    viewers,
    localStream,
    qualityProfile,
    autoAdaptive,
    error,
    hostState,
    startSharing,
    stopSharing,
    changeQualityProfile,
    toggleAutoAdaptive,
    kickViewer,
  };
}
