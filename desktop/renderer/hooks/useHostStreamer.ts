import { useCallback, useEffect, useRef, useState } from 'react';
import { INTERNET_RTC_CONFIG, OFFLINE_RTC_CONFIG, QUALITY_PROFILES } from '@shared/constants';
import {
  AudioLevelMonitor,
  ViewerVoiceMixer,
  captureMicrophoneStream,
} from '@streaming/audioController';
import { ManagedPeerConnection } from '@streaming/peerConnection';
import { AdaptiveQualityController } from '@streaming/qualityController';
import { extractOutboundStats, type PreviousStatsSample } from '@streaming/networkStats';
import type {
  AudioSourceStatus,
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
  systemAudioSender: RTCRtpSender | null;
  hostMicSender: RTCRtpSender | null;
  mixedVoiceSender: RTCRtpSender | null;
  remoteAudioEl: HTMLAudioElement | null;
  remoteAudioStream: MediaStream | null;
}

export function useHostStreamer() {
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [viewers, setViewers] = useState<ViewerInfo[]>([]);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [qualityProfile, setQualityProfile] = useState<QualityProfileId>('balanced');
  const [autoAdaptive, setAutoAdaptive] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [hostState, setHostState] = useState<ConnectionState>('Idle');

  // Independent audio states
  const [systemAudioStatus, setSystemAudioStatus] = useState<AudioSourceStatus>('muted');
  const [hostMicStatus, setHostMicStatus] = useState<AudioSourceStatus>('muted');
  const [viewerMicAllowed, setViewerMicAllowed] = useState(true);
  const [viewerToViewer, setViewerToViewer] = useState(false);
  const [systemAudioLevel, setSystemAudioLevel] = useState(0);
  const [hostMicLevel, setHostMicLevel] = useState(0);
  const [viewerAudioVolume, setViewerAudioVolume] = useState(1);
  const [viewerAudioMuted, setViewerAudioMuted] = useState(false);
  const [viewerMicActiveMap, setViewerMicActiveMap] = useState<Record<string, boolean>>({});

  const peersRef = useRef(new Map<string, ActivePeerEntry>());
  const streamRef = useRef<MediaStream | null>(null);
  const systemAudioStreamRef = useRef<MediaStream | null>(null);
  const hostMicStreamRef = useRef<MediaStream | null>(null);
  const sysMonitorRef = useRef(new AudioLevelMonitor());
  const micMonitorRef = useRef(new AudioLevelMonitor());
  const voiceMixerRef = useRef(new ViewerVoiceMixer());

  const qualityProfileRef = useRef<QualityProfileId>(qualityProfile);
  const autoAdaptiveRef = useRef(autoAdaptive);
  const modeRef = useRef<ConnectionMode>('wifi');
  const turnConfigRef = useRef<RTCIceServer | undefined>(undefined);
  const systemAudioStatusRef = useRef(systemAudioStatus);
  const hostMicStatusRef = useRef(hostMicStatus);
  const viewerMicAllowedRef = useRef(viewerMicAllowed);
  const viewerToViewerRef = useRef(viewerToViewer);
  const viewerVolumeRef = useRef(viewerAudioVolume);
  const viewerMutedRef = useRef(viewerAudioMuted);

  qualityProfileRef.current = qualityProfile;
  autoAdaptiveRef.current = autoAdaptive;
  systemAudioStatusRef.current = systemAudioStatus;
  hostMicStatusRef.current = hostMicStatus;
  viewerMicAllowedRef.current = viewerMicAllowed;
  viewerToViewerRef.current = viewerToViewer;
  viewerVolumeRef.current = viewerAudioVolume;
  viewerMutedRef.current = viewerAudioMuted;

  const sendAudioStateToViewer = useCallback((viewerId: string) => {
    void window.desktopApi.sendSignaling({
      type: 'audio-state',
      viewerId,
      systemAudio: systemAudioStatusRef.current,
      hostMic: hostMicStatusRef.current,
      viewerMicAllowed: viewerMicAllowedRef.current,
      viewerToViewer: viewerToViewerRef.current,
      systemStreamId: systemAudioStreamRef.current?.id,
      hostMicStreamId: hostMicStreamRef.current?.id,
    });
  }, []);

  const broadcastAudioState = useCallback(() => {
    for (const viewerId of peersRef.current.keys()) {
      sendAudioStateToViewer(viewerId);
    }
  }, [sendAudioStateToViewer]);

  const renegotiatePeer = useCallback(async (viewerId: string, entry: ActivePeerEntry) => {
    try {
      const profileCfg = QUALITY_PROFILES[qualityProfileRef.current];
      const startKbps = Math.round(profileCfg.maxBitrateBps / 1000);
      const minKbps = Math.round(profileCfg.minBitrateBps / 1000);
      const offer = await entry.peer.createOffer(startKbps, minKbps, true);
      await window.desktopApi.sendSignaling({
        type: 'offer',
        viewerId,
        sdp: offer,
      });
    } catch {
      // Ignore transient renegotiation errors during teardown
    }
  }, []);

  const cleanupPeer = useCallback((viewerId: string) => {
    const entry = peersRef.current.get(viewerId);
    if (!entry) return;
    if (entry.statsTimer) clearInterval(entry.statsTimer);
    if (entry.remoteAudioEl) {
      entry.remoteAudioEl.pause();
      entry.remoteAudioEl.srcObject = null;
    }
    voiceMixerRef.current.removeViewerStream(viewerId);
    entry.peer.close();
    peersRef.current.delete(viewerId);
    setViewerMicActiveMap((prev) => {
      const next = { ...prev };
      delete next[viewerId];
      return next;
    });
    setViewers(Array.from(peersRef.current.values()).map((e) => e.viewer));
  }, []);

  const stopSharing = useCallback(async () => {
    for (const viewerId of Array.from(peersRef.current.keys())) {
      cleanupPeer(viewerId);
    }
    sysMonitorRef.current.stop();
    micMonitorRef.current.stop();
    voiceMixerRef.current.close();

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (systemAudioStreamRef.current) {
      systemAudioStreamRef.current.getTracks().forEach((t) => t.stop());
      systemAudioStreamRef.current = null;
    }
    if (hostMicStreamRef.current) {
      hostMicStreamRef.current.getTracks().forEach((t) => t.stop());
      hostMicStreamRef.current = null;
    }

    setLocalStream(null);
    setSession(null);
    setViewers([]);
    setSystemAudioStatus('muted');
    setHostMicStatus('muted');
    setSystemAudioLevel(0);
    setHostMicLevel(0);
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
      turnConfig?: RTCIceServer;
    }) => {
      setError(null);
      setHostState('Creating session');
      setQualityProfile(params.qualityProfile);
      setAutoAdaptive(params.autoAdaptive);
      modeRef.current = params.mode;
      turnConfigRef.current = params.turnConfig;

      try {
        await window.desktopApi.selectCaptureSource(params.sourceId);
        const targetFps = QUALITY_PROFILES[params.qualityProfile]?.maxFramerate ?? 30;
        const stream = await navigator.mediaDevices.getDisplayMedia({
          video: {
            frameRate: { ideal: targetFps, max: 60 },
            width: { max: 1920 },
            height: { max: 1080 },
          },
          audio: true,
        });

        const videoTrack = stream.getVideoTracks()[0];
        if (!videoTrack) {
          throw new Error('No video track returned from screen capture.');
        }

        videoTrack.onended = () => {
          void stopSharing();
        };

        // Separate system audio into its own stream and keep muted until user enables it
        const audioTracks = stream.getAudioTracks();
        if (audioTracks.length > 0) {
          const sysTrack = audioTracks[0];
          sysTrack.enabled = false;
          stream.removeTrack(sysTrack);
          systemAudioStreamRef.current = new MediaStream([sysTrack]);
          setSystemAudioStatus('muted');
          systemAudioStatusRef.current = 'muted';
        } else {
          systemAudioStreamRef.current = null;
          setSystemAudioStatus('unavailable');
          systemAudioStatusRef.current = 'unavailable';
        }

        setHostMicStatus('muted');
        hostMicStatusRef.current = 'muted';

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
        if (systemAudioStreamRef.current) {
          systemAudioStreamRef.current.getTracks().forEach((t) => t.stop());
          systemAudioStreamRef.current = null;
        }
        setLocalStream(null);
        setHostState('Error');
        setError(err instanceof Error ? err.message : 'Failed to start screen sharing.');
      }
    },
    [stopSharing]
  );

  const toggleSystemAudio = useCallback(async () => {
    const sysStream = systemAudioStreamRef.current;
    const sysTrack = sysStream?.getAudioTracks()[0];
    if (!sysStream || !sysTrack || sysTrack.readyState !== 'live') {
      setSystemAudioStatus('unavailable');
      systemAudioStatusRef.current = 'unavailable';
      broadcastAudioState();
      return;
    }

    const nextActive = systemAudioStatusRef.current !== 'active';
    sysTrack.enabled = nextActive;
    const nextStatus: AudioSourceStatus = nextActive ? 'active' : 'muted';
    setSystemAudioStatus(nextStatus);
    systemAudioStatusRef.current = nextStatus;

    if (nextActive) {
      sysMonitorRef.current.start(sysStream, setSystemAudioLevel);
      for (const [viewerId, entry] of peersRef.current.entries()) {
        if (!entry.systemAudioSender) {
          entry.systemAudioSender = entry.peer.attachAudioTrack(sysTrack, sysStream);
          await renegotiatePeer(viewerId, entry);
        }
      }
    } else {
      sysMonitorRef.current.stop();
      setSystemAudioLevel(0);
    }
    broadcastAudioState();
  }, [broadcastAudioState, renegotiatePeer]);

  const toggleHostMic = useCallback(async () => {
    try {
      if (!hostMicStreamRef.current || hostMicStreamRef.current.getAudioTracks()[0]?.readyState !== 'live') {
        const micStream = await captureMicrophoneStream();
        const micTrack = micStream.getAudioTracks()[0];
        if (!micTrack) {
          setHostMicStatus('unavailable');
          hostMicStatusRef.current = 'unavailable';
          broadcastAudioState();
          return;
        }
        hostMicStreamRef.current = micStream;
        setHostMicStatus('active');
        hostMicStatusRef.current = 'active';
        micMonitorRef.current.start(micStream, setHostMicLevel);

        for (const [viewerId, entry] of peersRef.current.entries()) {
          entry.hostMicSender = entry.peer.attachAudioTrack(micTrack, micStream);
          await renegotiatePeer(viewerId, entry);
        }
        broadcastAudioState();
        return;
      }

      const micTrack = hostMicStreamRef.current.getAudioTracks()[0];
      const nextActive = hostMicStatusRef.current !== 'active';
      micTrack.enabled = nextActive;
      const nextStatus: AudioSourceStatus = nextActive ? 'active' : 'muted';
      setHostMicStatus(nextStatus);
      hostMicStatusRef.current = nextStatus;

      if (nextActive) {
        micMonitorRef.current.start(hostMicStreamRef.current, setHostMicLevel);
      } else {
        micMonitorRef.current.stop();
        setHostMicLevel(0);
      }
      broadcastAudioState();
    } catch (err) {
      setHostMicStatus('unavailable');
      hostMicStatusRef.current = 'unavailable';
      setError(
        err instanceof Error
          ? `Microphone access failed: ${err.message}`
          : 'Microphone permission denied or unavailable.'
      );
      broadcastAudioState();
    }
  }, [broadcastAudioState, renegotiatePeer]);

  const toggleViewerMicAllowed = useCallback(() => {
    const next = !viewerMicAllowedRef.current;
    setViewerMicAllowed(next);
    viewerMicAllowedRef.current = next;
    broadcastAudioState();
  }, [broadcastAudioState]);

  const toggleViewerToViewer = useCallback(async () => {
    const next = !viewerToViewerRef.current;
    setViewerToViewer(next);
    viewerToViewerRef.current = next;

    const mixedStream = next ? voiceMixerRef.current.getMixedStream() : null;
    const mixedTrack = mixedStream?.getAudioTracks()[0];

    for (const [viewerId, entry] of peersRef.current.entries()) {
      if (next && mixedStream && mixedTrack) {
        if (!entry.mixedVoiceSender) {
          entry.mixedVoiceSender = entry.peer.attachAudioTrack(mixedTrack, mixedStream);
          await renegotiatePeer(viewerId, entry);
        }
      } else if (!next && entry.mixedVoiceSender) {
        entry.peer.removeSender(entry.mixedVoiceSender);
        entry.mixedVoiceSender = null;
        await renegotiatePeer(viewerId, entry);
      }
    }
    broadcastAudioState();
  }, [broadcastAudioState, renegotiatePeer]);

  const updateViewerAudioVolume = useCallback((vol: number) => {
    const clamped = Math.min(1, Math.max(0, vol));
    setViewerAudioVolume(clamped);
    viewerVolumeRef.current = clamped;
    for (const entry of peersRef.current.values()) {
      if (entry.remoteAudioEl) {
        entry.remoteAudioEl.volume = viewerMutedRef.current ? 0 : clamped;
      }
    }
  }, []);

  const toggleViewerAudioMute = useCallback(() => {
    const next = !viewerMutedRef.current;
    setViewerAudioMuted(next);
    viewerMutedRef.current = next;
    for (const entry of peersRef.current.values()) {
      if (entry.remoteAudioEl) {
        entry.remoteAudioEl.muted = next;
        entry.remoteAudioEl.volume = next ? 0 : viewerVolumeRef.current;
      }
    }
  }, []);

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

      const rtcConfig: RTCConfiguration =
        modeRef.current === 'direct-stream'
          ? turnConfigRef.current
            ? {
                ...INTERNET_RTC_CONFIG,
                iceServers: [...(INTERNET_RTC_CONFIG.iceServers ?? []), turnConfigRef.current],
              }
            : INTERNET_RTC_CONFIG
          : OFFLINE_RTC_CONFIG;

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
          onTrack: (remoteStream) => {
            if (remoteStream.getAudioTracks().length === 0) return;
            const entry = peersRef.current.get(viewer.viewerId);
            if (!entry) return;
            entry.remoteAudioStream = remoteStream;
            if (!entry.remoteAudioEl) {
              const audio = new Audio();
              audio.autoplay = true;
              entry.remoteAudioEl = audio;
            }
            entry.remoteAudioEl.srcObject = remoteStream;
            entry.remoteAudioEl.muted = viewerMutedRef.current;
            entry.remoteAudioEl.volume = viewerMutedRef.current ? 0 : viewerVolumeRef.current;
            void entry.remoteAudioEl.play().catch(() => {});

            if (viewerToViewerRef.current) {
              voiceMixerRef.current.addViewerStream(viewer.viewerId, remoteStream);
            }
          },
        },
        rtcConfig
      );

      const activeProfile = qualityProfileRef.current;
      const hint = activeProfile === 'text-clarity' ? 'detail' : 'motion';
      const sender = peer.attachStream(stream, hint);

      // Attach active audio streams if already enabled
      let systemAudioSender: RTCRtpSender | null = null;
      const sysTrack = systemAudioStreamRef.current?.getAudioTracks()[0];
      if (sysTrack && systemAudioStreamRef.current && systemAudioStatusRef.current === 'active') {
        systemAudioSender = peer.attachAudioTrack(sysTrack, systemAudioStreamRef.current);
      }

      let hostMicSender: RTCRtpSender | null = null;
      const micTrack = hostMicStreamRef.current?.getAudioTracks()[0];
      if (micTrack && hostMicStreamRef.current && hostMicStatusRef.current === 'active') {
        hostMicSender = peer.attachAudioTrack(micTrack, hostMicStreamRef.current);
      }

      let mixedVoiceSender: RTCRtpSender | null = null;
      if (viewerToViewerRef.current) {
        const mixedStream = voiceMixerRef.current.getMixedStream();
        const mixedTrack = mixedStream?.getAudioTracks()[0];
        if (mixedStream && mixedTrack) {
          mixedVoiceSender = peer.attachAudioTrack(mixedTrack, mixedStream);
        }
      }

      const entry: ActivePeerEntry = {
        viewer: { ...viewer, state: 'Connecting', qualityProfile: qualityProfileRef.current },
        peer,
        quality,
        prevSample: null,
        statsTimer: null,
        systemAudioSender,
        hostMicSender,
        mixedVoiceSender,
        remoteAudioEl: null,
        remoteAudioStream: null,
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

          const currentProfile = current.quality.getProfile();
          current.viewer = {
            ...current.viewer,
            stats: parsed.stats as ViewerStreamStats,
            qualityProfile: currentProfile,
          };
          setViewers(Array.from(peersRef.current.values()).map((e) => e.viewer));
          void window.desktopApi.updateViewerStats(
            viewer.viewerId,
            parsed.stats,
            currentProfile
          );
        } catch {
          // Ignore transient stats errors during teardown
        }
      }, 2000);

      try {
        const profileCfg = QUALITY_PROFILES[activeProfile];
        const startKbps = Math.round(profileCfg.maxBitrateBps / 1000);
        const minKbps = Math.round(profileCfg.minBitrateBps / 1000);
        const offer = await peer.createOffer(startKbps, minKbps, true);
        await window.desktopApi.sendSignaling({
          type: 'offer',
          viewerId: viewer.viewerId,
          sdp: offer,
        });
        sendAudioStateToViewer(viewer.viewerId);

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

      if (msg.type === 'offer') {
        const answer = await entry.peer.acceptOfferAndCreateAnswer(msg.sdp);
        await window.desktopApi.sendSignaling({
          type: 'answer',
          viewerId: msg.viewerId,
          sdp: answer,
        });
      } else if (msg.type === 'answer') {
        await entry.peer.acceptAnswer(msg.sdp);
        const sender = entry.peer.getVideoSender();
        if (sender) {
          try {
            await entry.quality.applyToSender(sender, entry.quality.getProfile());
          } catch {
            // Ignore if browser rejects parameter update
          }
        }
      } else if (msg.type === 'ice-candidate') {
        await entry.peer.addIceCandidate(msg.candidate);
      } else if (msg.type === 'audio-state') {
        setViewerMicActiveMap((prev) => ({
          ...prev,
          [msg.viewerId]: Boolean(msg.viewerMicActive),
        }));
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
  }, [cleanupPeer, sendAudioStateToViewer, stopSharing]);

  return {
    session,
    viewers,
    localStream,
    qualityProfile,
    autoAdaptive,
    error,
    hostState,
    systemAudioStatus,
    hostMicStatus,
    viewerMicAllowed,
    viewerToViewer,
    systemAudioLevel,
    hostMicLevel,
    viewerAudioVolume,
    viewerAudioMuted,
    viewerMicActiveMap,
    startSharing,
    stopSharing,
    changeQualityProfile,
    toggleAutoAdaptive,
    kickViewer,
    toggleSystemAudio,
    toggleHostMic,
    toggleViewerMicAllowed,
    toggleViewerToViewer,
    updateViewerAudioVolume,
    toggleViewerAudioMute,
  };
}
