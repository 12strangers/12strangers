/** Visits the bundled bakery. Needs no internet: every outside host is made up. */

import { demoInternet, startDemo } from '../demo/index.ts';
import { dim, type Io } from './io.ts';
import type { Parsed } from './options.ts';
import { EXIT, sendEverybody } from './visit.ts';

export async function demoCommand(parsed: Parsed, io: Io, folder = process.cwd()): Promise<number> {
  const fixed = parsed.flags.has('fixed');
  const demo = await startDemo(fixed ? 'fixed' : 'broken');
  try {
    const code = await sendEverybody({
      urls: [demo.url],
      names: [fixed ? 'demo --fixed' : 'demo'],
      parsed,
      config: {},
      io,
      folder,
      fakeInternet: demoInternet,
    });
    if (!parsed.flags.has('quiet') && !parsed.flags.has('json') && !parsed.flags.has('agent'))
      io.err(
        fixed
          ? dim(io, '  This is the same bakery, repaired.\n\n')
          : dim(
              io,
              '  The bakery looks fine to you, and that is the point. See it repaired: npx 12strangers demo --fixed\n\n',
            ),
      );
    // The broken demo is supposed to turn people away.
    return code === EXIT.findings ? EXIT.fine : code;
  } finally {
    await demo.close();
  }
}
