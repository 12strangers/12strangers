/**
 * A WebSocket server in fifty lines, for `site.server`. It speaks just enough of
 * RFC 6455 for short text messages, and writes down everything it was told.
 *
 *   const sockets = acceptSockets(site.server);
 *   sockets.messages              // [{ path: '/chat', text: 'hello' }]
 *   sockets.tell('/chat', 'hi');  // to every page that is connected there
 */

import { createHash } from 'node:crypto';
import type { Server } from 'node:http';
import type { Duplex } from 'node:stream';

export interface Sockets {
  /** Every text message that really arrived, oldest first. */
  messages: { path: string; text: string }[];
  tell(path: string, text: string): void;
}

const MAGIC = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const TEXT = 1;
const CLOSE = 8;

export function acceptSockets(server: Server): Sockets {
  const open = new Map<Duplex, string>();
  const sockets: Sockets = {
    messages: [],
    tell(path, text) {
      const body = Buffer.from(text);
      if (body.length > 125) throw new Error('Only short messages, please.');
      const frame = Buffer.concat([Buffer.from([0x80 | TEXT, body.length]), body]);
      for (const [socket, where] of open) if (where === path) socket.write(frame);
    },
  };
  server.on('upgrade', (request, socket) => {
    const accept = createHash('sha1')
      .update(`${request.headers['sec-websocket-key'] ?? ''}${MAGIC}`)
      .digest('base64');
    socket.write(
      `HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`,
    );
    const path = request.url ?? '';
    open.set(socket, path);
    socket.on('error', () => undefined);
    socket.on('close', () => open.delete(socket));
    let rest = Buffer.alloc(0);
    socket.on('data', (chunk: Buffer) => {
      rest = Buffer.concat([rest, chunk]);
      for (let frame = readFrame(rest); frame; frame = readFrame(rest)) {
        rest = rest.subarray(frame.size);
        if (frame.kind === TEXT) sockets.messages.push({ path, text: frame.text });
        if (frame.kind === CLOSE) socket.end();
      }
    });
  });
  return sockets;
}

/** The first complete frame. Browsers always mask what they send. */
function readFrame(bytes: Buffer): { kind: number; text: string; size: number } | undefined {
  if (bytes.length < 6) return undefined;
  let length = bytes.readUInt8(1) & 0x7f;
  let start = 2;
  if (length === 126) {
    if (bytes.length < 8) return undefined;
    length = bytes.readUInt16BE(2);
    start = 4;
  }
  const size = start + 4 + length;
  if (length === 127 || bytes.length < size) return undefined;
  const mask = bytes.subarray(start, start + 4);
  const body = Buffer.from(bytes.subarray(start + 4, size));
  for (let i = 0; i < body.length; i++) body.writeUInt8(body.readUInt8(i) ^ mask.readUInt8(i % 4), i);
  return { kind: bytes.readUInt8(0) & 0x0f, text: body.toString('utf8'), size };
}
