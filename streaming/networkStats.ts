import type { ViewerStreamStats } from '../shared/types';

export interface PreviousStatsSample {
  timestamp: number;
  bytesSent: number;
  packetsSent: number;
  packetsLost: number;
  framesDropped: number;
}

export interface ParsedStatsResult {
  stats: ViewerStreamStats;
  nextSample: PreviousStatsSample;
  availableOutgoingBitrateBps: number | null;
}

export function extractOutboundStats(
  report: RTCStatsReport,
  prev: PreviousStatsSample | null
): ParsedStatsResult {
  let bytesSent = 0;
  let packetsSent = 0;
  let fps = 0;
  let width = 0;
  let height = 0;
  let framesDropped = 0;
  let qualityLimitationReason = 'none';
  let timestamp = Date.now();

  let packetsLost = 0;
  let rttMs = 0;
  let availableOutgoingBitrateBps: number | null = null;
  let localCandidateId: string | null = null;
  const candidateProtocols = new Map<string, string>();

  report.forEach((stat) => {
    if (stat.type === 'outbound-rtp' && stat.kind === 'video') {
      bytesSent = Number(stat.bytesSent ?? 0);
      packetsSent = Number(stat.packetsSent ?? 0);
      fps = Number(stat.framesPerSecond ?? 0);
      width = Number(stat.frameWidth ?? 0);
      height = Number(stat.frameHeight ?? 0);
      framesDropped = Number(stat.framesDropped ?? 0);
      qualityLimitationReason = String(stat.qualityLimitationReason ?? 'none');
      if (typeof stat.timestamp === 'number') {
        timestamp = stat.timestamp;
      }
    } else if (stat.type === 'remote-inbound-rtp' && stat.kind === 'video') {
      packetsLost = Number(stat.packetsLost ?? 0);
      if (typeof stat.roundTripTime === 'number') {
        rttMs = Math.round(stat.roundTripTime * 1000);
      }
    } else if (stat.type === 'local-candidate') {
      if (typeof stat.id === 'string' && typeof stat.protocol === 'string') {
        candidateProtocols.set(stat.id, stat.protocol.toLowerCase());
      }
    } else if (stat.type === 'candidate-pair' && stat.nominated) {
      if (typeof stat.localCandidateId === 'string') {
        localCandidateId = stat.localCandidateId;
      }
      if (typeof stat.currentRoundTripTime === 'number' && rttMs === 0) {
        rttMs = Math.round(stat.currentRoundTripTime * 1000);
      }
      if (typeof stat.availableOutgoingBitrate === 'number') {
        availableOutgoingBitrateBps = stat.availableOutgoingBitrate;
      }
    }
  });

  const rawProto = localCandidateId ? candidateProtocols.get(localCandidateId) : undefined;
  const transportProtocol: 'udp' | 'tcp' | 'unknown' =
    rawProto === 'udp' ? 'udp' : rawProto === 'tcp' ? 'tcp' : 'unknown';

  let bitrateKbps = 0;
  let packetLossPct = 0;
  let deltaDropped = 0;

  if (prev && timestamp > prev.timestamp) {
    const dtSec = (timestamp - prev.timestamp) / 1000;
    const deltaBytes = Math.max(0, bytesSent - prev.bytesSent);
    bitrateKbps = Math.round((deltaBytes * 8) / dtSec / 1000);

    const deltaPacketsSent = Math.max(0, packetsSent - prev.packetsSent);
    const deltaPacketsLost = Math.max(0, packetsLost - prev.packetsLost);
    const total = deltaPacketsSent + deltaPacketsLost;
    if (total > 0) {
      packetLossPct = Number(((deltaPacketsLost / total) * 100).toFixed(2));
    }
    deltaDropped = Math.max(0, framesDropped - prev.framesDropped);
  }

  return {
    stats: {
      bitrateKbps,
      fps: Math.round(fps),
      width,
      height,
      packetLossPct,
      rttMs,
      framesDropped: deltaDropped,
      qualityLimitationReason,
      transportProtocol,
      timestamp,
    },
    nextSample: {
      timestamp,
      bytesSent,
      packetsSent,
      packetsLost,
      framesDropped,
    },
    availableOutgoingBitrateBps,
  };
}
