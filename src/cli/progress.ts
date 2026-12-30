/** Shows who is on the page right now. Only for people; build logs get one line per visit. */

import type { NormalReport, RunEvent, VisitReport } from '../core/types.ts';
import { renderVisitLine } from '../report/index.ts';
import { columns, fit, oneLine } from '../report/text.ts';
import { bold, dim, type Io } from './io.ts';

interface Guest {
  id: string;
  name: string;
  state: 'outside' | 'visiting' | 'done';
  visit?: VisitReport;
}

const FRAMES = ['◐', '◓', '◑', '◒'];
const PLAIN_FRAMES = ['|', '/', '-', '\\'];

export interface Progress {
  onEvent(event: RunEvent): void;
  stop(): void;
}

export function showProgress(io: Io): Progress {
  return io.live ? live(io) : lines(io);
}

function lines(io: Io): Progress {
  return {
    onEvent(event) {
      if (event.type === 'page-start') io.err(`Visiting ${oneLine(event.target ?? event.url)}\n`);
      // The first visits take the longest. Without a sign of life, somebody stops the build.
      if (event.type === 'normal-done') io.err(`    ${pad('You')} ${whatYouSaw(event.normal)}\n`);
      if (event.type === 'visit-done')
        io.err(`${renderVisitLine(event.visit, { color: false, unicode: io.unicode, width: io.width })}\n`);
    },
    stop: () => undefined,
  };
}

function live(io: Io): Progress {
  let guests: Guest[] = [];
  let title = '';
  let you = '';
  let drawn = 0;
  let tick = 0;
  let timer: NodeJS.Timeout | undefined;

  const wipe = (): string => (drawn > 0 ? `\u001b[${drawn}A\u001b[0J` : '');
  const draw = (): void => {
    const frame = (io.unicode ? FRAMES : PLAIN_FRAMES)[tick++ % 4] ?? '';
    const rows = [
      '',
      `  ${bold(io, title)}`,
      '',
      `  ${you ? (io.unicode ? '●' : '*') : frame} ${pad('You')}${dim(io, fit(you || 'looking around first', io.width - 22))}`,
      ...guests.map((guest) => row(guest, frame, io)),
      '',
    ];
    io.err(`${wipe()}${rows.join('\n')}\n`);
    drawn = rows.length;
  };

  return {
    onEvent(event) {
      switch (event.type) {
        case 'page-start':
          guests = event.strangers.map((who) => ({ id: who.id, name: who.name, state: 'outside' }));
          title = fit(oneLine(event.target ?? event.url), io.width - 6);
          you = '';
          drawn = 0;
          timer ??= setInterval(draw, 120);
          break;
        case 'normal-done':
          you = whatYouSaw(event.normal);
          break;
        case 'visit-start':
          for (const guest of guests) if (guest.id === event.id) guest.state = 'visiting';
          break;
        case 'visit-done':
          for (const guest of guests)
            if (guest.id === event.visit.id) {
              guest.state = 'done';
              guest.visit = event.visit;
            }
          break;
        case 'page-done':
          io.err(wipe());
          drawn = 0;
          break;
      }
    },
    stop() {
      clearInterval(timer);
      timer = undefined;
      if (drawn > 0) io.err(wipe());
      drawn = 0;
    },
  };
}

function whatYouSaw({ ok, words, tried }: NormalReport): string {
  if (!ok) return 'could not get in';
  return oneLine(`${words} words, ${tried.length} ${tried.length === 1 ? 'control that works' : 'controls that work'}`);
}

const pad = (name: string): string => name + ' '.repeat(Math.max(1, 18 - columns(name)));

function row(guest: Guest, frame: string, io: Io): string {
  if (guest.visit)
    return renderVisitLine(guest.visit, { color: io.color, unicode: io.unicode, width: io.width, short: true });
  const name = pad(fit(oneLine(guest.name), 17));
  return guest.state === 'visiting'
    ? `  ${frame} ${name}${dim(io, 'on the page')}`
    : dim(io, `    ${name}waiting outside`);
}
