import { AccessToken, RoomServiceClient } from 'livekit-server-sdk';

export type LiveKitConfig = {
  url: string;
  apiKey: string;
  apiSecret: string;
};

export function getLiveKitConfig(): LiveKitConfig | null {
  const url = process.env.LIVEKIT_URL?.trim();
  const apiKey = process.env.LIVEKIT_API_KEY?.trim();
  const apiSecret = process.env.LIVEKIT_API_SECRET?.trim();
  if (!url || !apiKey || !apiSecret) return null;
  if (!/^wss?:\/\//i.test(url)) return null;
  return { url, apiKey, apiSecret };
}

export function createLiveKitRoomService(config: LiveKitConfig) {
  return new RoomServiceClient(config.url, config.apiKey, config.apiSecret);
}

export async function createLiveKitParticipantToken(input: {
  config: LiveKitConfig;
  roomName: string;
  identity: string;
  canPublish: boolean;
  participantName: 'Host' | 'Viewer';
}) {
  const token = new AccessToken(input.config.apiKey, input.config.apiSecret, {
    identity: input.identity,
    ttl: '15m',
    name: input.participantName,
  });
  token.addGrant({
    roomJoin: true,
    room: input.roomName,
    canPublish: input.canPublish,
    canSubscribe: true,
    canPublishData: input.canPublish,
  });
  return token.toJwt();
}
