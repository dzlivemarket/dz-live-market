import assert from 'node:assert/strict';
import { createLiveKitParticipantToken, type LiveKitConfig } from '../src/lib/livekit';

const config: LiveKitConfig = {
  url: 'wss://live.example.test',
  apiKey: 'test-api-key',
  apiSecret: 'test-api-secret-that-is-long-enough-for-signing',
};

function readClaims(token: string) {
  const payload = token.split('.')[1];
  assert.ok(payload, 'JWT payload must exist');
  return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
    video?: {
      roomJoin?: boolean;
      canPublish?: boolean;
      canSubscribe?: boolean;
      canPublishData?: boolean;
      room?: string;
    };
  };
}

async function main() {
const viewerToken = await createLiveKitParticipantToken({
  config,
  roomName: 'dzlm_test_room',
  identity: 'viewer_test',
  canPublish: false,
  participantName: 'Viewer',
});
const viewer = readClaims(viewerToken).video;
assert.equal(viewer?.roomJoin, true);
assert.equal(viewer?.canSubscribe, true);
assert.equal(viewer?.canPublish, false);
assert.equal(viewer?.canPublishData, false);
assert.equal(viewer?.room, 'dzlm_test_room');

const hostToken = await createLiveKitParticipantToken({
  config,
  roomName: 'dzlm_test_room',
  identity: 'host_test',
  canPublish: true,
  participantName: 'Host',
});
const host = readClaims(hostToken).video;
assert.equal(host?.roomJoin, true);
assert.equal(host?.canSubscribe, true);
assert.equal(host?.canPublish, true);
assert.equal(host?.canPublishData, true);
assert.equal(host?.room, 'dzlm_test_room');

console.log('LiveKit participant permissions verified: viewers subscribe only; hosts publish media and data.');

}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
