#!/usr/bin/env node
/** Checks the Node version before loading anything that needs it. */

const [major = 0, minor = 0] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && minor < 18)) {
  console.error(`12 Strangers needs Node.js 22.18 or newer. This is ${process.versions.node}.`);
  process.exit(2);
}

// `12strangers ... | head -3` stops reading early. The visit goes on, and its exit code still counts.
for (const stream of [process.stdout, process.stderr])
  stream.on('error', (error: NodeJS.ErrnoException) => {
    if (error.code !== 'EPIPE') throw error;
  });

const [{ app, complain }, { terminal }] = await Promise.all([import('./app.ts'), import('./io.ts')]);
const io = terminal();

// Something can break where nobody waits for it, deep inside the remote control of the browser. The exit
// code must not say "findings" then, and the last line has to reach a pipe before everything ends.
for (const event of ['uncaughtException', 'unhandledRejection'] as const)
  process.on(event, (error: unknown) => {
    const code = complain(error, io);
    process.stderr.write('', () => process.exit(code));
  });

// Setting the code instead of calling exit() lets the last lines reach a pipe.
process.exitCode = await app(process.argv.slice(2), io);
