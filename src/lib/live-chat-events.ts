import { DataPacket_Kind } from 'livekit-server-sdk';
import { prisma } from '@/lib/prisma';
import { createLiveKitRoomService, getLiveKitConfig } from '@/lib/livekit';

export async function broadcastChatMessageHidden(streamId: string, messageId: string) {
  const config = getLiveKitConfig();
  if (!config) return;

  const stream = await prisma.liveStream.findFirst({
    where: { id: streamId },
    select: { providerRoomId: true },
  });
  if (!stream?.providerRoomId) return;

  try {
    const packet = new TextEncoder().encode(JSON.stringify({
      type: 'chat_hidden',
      id: messageId,
    }));
    await createLiveKitRoomService(config).sendData(
      stream.providerRoomId,
      packet,
      DataPacket_Kind.RELIABLE,
      { topic: 'chat' },
    );
  } catch {
    // Hiding is persisted in PostgreSQL even if realtime delivery is unavailable.
  }
}
