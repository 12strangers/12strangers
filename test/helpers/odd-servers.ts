/** Servers that do what no web framework would let them do. All of them listen on 127.0.0.1 only. */

import { generateKeyPairSync, sign } from 'node:crypto';
import { once } from 'node:events';
import { createServer as createHttpServer, type RequestListener } from 'node:http';
import { createServer as createHttpsServer } from 'node:https';
import { type AddressInfo, createServer as createNetServer, type Server, type Socket } from 'node:net';

export interface OddServer {
  url: string;
  close(): Promise<void>;
}

async function open(server: Server, protocol = 'http'): Promise<OddServer> {
  const sockets = new Set<Socket>();
  // For https these are the raw connections, which end together with the encrypted ones.
  server.on('connection', (socket: Socket) => {
    sockets.add(socket);
    socket.on('error', () => undefined).on('close', () => sockets.delete(socket));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return {
    url: `${protocol}://127.0.0.1:${(server.address() as AddressInfo).port}/`,
    async close() {
      const closed = once(server, 'close');
      server.close();
      for (const socket of sockets) socket.destroy();
      await closed;
    },
  };
}

/** Sends its page one byte at a time, and is never done in anybody's lifetime. */
export const drippingServer = (content: string, everyMs: number): Promise<OddServer> =>
  open(
    createHttpServer((_, response) => {
      const bytes = Buffer.from(content);
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'content-length': bytes.length });
      let at = 0;
      const timer = setInterval(() => response.write(bytes.subarray(at, ++at)), everyMs);
      response.on('close', () => clearInterval(timer));
    }),
  );

/** Answers every connection with these bytes, whatever they are, and hangs up. */
export const rawServer = (answer: string | Buffer): Promise<OddServer> =>
  open(createNetServer((socket) => socket.once('data', () => socket.end(answer))));

/** An https server with a certificate that nobody signed but itself. */
export const untrustedServer = (listener: RequestListener): Promise<OddServer> =>
  open(createHttpsServer(selfSigned(), listener), 'https');

/** Node can read certificates but not write them, so this puts the few fields together by hand. */
function selfSigned(): { key: string; cert: string } {
  const der = (tag: number, ...parts: Buffer[]): Buffer => {
    const body = Buffer.concat(parts);
    // Browsers insist on the shortest way to write a length.
    const { length } = body;
    const size = length < 128 ? [length] : length < 256 ? [0x81, length] : [0x82, length >> 8, length & 255];
    return Buffer.concat([Buffer.from([tag, ...size]), body]);
  };
  const list = (...parts: Buffer[]): Buffer => der(0x30, ...parts);
  const time = (year: number): Buffer => der(0x17, Buffer.from(`${year % 100}0101000000Z`));
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const ecdsaWithSha256 = list(der(0x06, Buffer.from('2a8648ce3d040302', 'hex')));
  const commonName = der(0x06, Buffer.from('550403', 'hex'));
  const name = list(der(0x31, list(commonName, der(0x0c, Buffer.from('127.0.0.1')))));
  const now = new Date().getUTCFullYear();
  // Without this extension browsers would stop at the name, before they ask who signed.
  const address = list(der(0x87, Buffer.from([127, 0, 0, 1])));
  const alternativeName = list(der(0x06, Buffer.from('551d11', 'hex')), der(0x04, address));
  const body = list(
    der(0xa0, der(0x02, Buffer.from([2]))),
    der(0x02, Buffer.from([1])),
    ecdsaWithSha256,
    name,
    list(time(now - 1), time(now + 2)),
    name,
    publicKey.export({ type: 'spki', format: 'der' }),
    der(0xa3, list(alternativeName)),
  );
  const signature = der(0x03, Buffer.from([0]), sign('sha256', body, privateKey));
  const cert = list(body, ecdsaWithSha256, signature).toString('base64');
  return {
    key: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
    cert: `-----BEGIN CERTIFICATE-----\n${cert.replace(/.{64}/g, '$&\n')}\n-----END CERTIFICATE-----\n`,
  };
}
