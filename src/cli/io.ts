/** Everything the commands say goes through here, so tests can listen in. */

export interface Io {
  out(text: string): void;
  err(text: string): void;
  /** True when a person is watching a real terminal. */
  live: boolean;
  color: boolean;
  unicode: boolean;
  width: number;
}

export function terminal(): Io {
  const { env, stdout, stderr } = process;
  const unwanted = env['FORCE_COLOR'] === '0' || env['FORCE_COLOR'] === 'false';
  const forced = env['FORCE_COLOR'] !== undefined && !unwanted;
  const plain = unwanted || (env['NO_COLOR'] ?? '') !== '' || env['TERM'] === 'dumb';
  return {
    out: (text) => void stdout.write(text),
    err: (text) => void stderr.write(text),
    live: stderr.isTTY === true && stdout.isTTY === true && !env['CI'] && env['TERM'] !== 'dumb',
    color: forced || (stdout.isTTY === true && !plain),
    unicode: speaksUnicode(),
    width: Math.min(100, Math.max(40, stdout.columns ?? 80)),
  };
}

/** Old Windows consoles show boxes instead of symbols. Everything else has been fine for years. */
function speaksUnicode(): boolean {
  const { env, platform } = process;
  if (platform !== 'win32') return env['TERM'] !== 'linux';
  return (
    Boolean(env['WT_SESSION'] ?? env['TERM_PROGRAM'] ?? env['CI'] ?? env['MSYSTEM'] ?? env['ConEmuTask']) ||
    /^xterm|^rxvt/.test(env['TERM'] ?? '')
  );
}

const paint =
  (code: string) =>
  (io: Pick<Io, 'color'>, text: string): string =>
    io.color ? `\u001b[${code}m${text}\u001b[0m` : text;

export const bold = paint('1');
export const dim = paint('2');
export const green = paint('32');
export const red = paint('31');
export const yellow = paint('33');
