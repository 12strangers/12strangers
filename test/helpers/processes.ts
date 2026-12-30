/** Looks at the process list, to prove that no browser stays behind. It never ends a process. */

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

export interface Process {
  pid: number;
  parent: number;
  name: string;
}

const execute = promisify(execFile);

export async function processes(): Promise<Process[]> {
  const command = '"$($_.ProcessId) $($_.ParentProcessId) $($_.Name)"';
  const { stdout } =
    process.platform === 'win32'
      ? await execute('powershell.exe', [
          ...['-NoProfile', '-NonInteractive', '-Command'],
          `Get-CimInstance Win32_Process | ForEach-Object { ${command} }`,
        ])
      : await execute('ps', ['-eo', 'pid=,ppid=,comm=']);
  return stdout.split('\n').flatMap((row) => {
    const [, pid, parent, name = ''] = /^\s*(\d+)\s+(\d+)\s+(.+?)\s*$/.exec(row) ?? [];
    return pid ? [{ pid: Number(pid), parent: Number(parent), name }] : [];
  });
}

/** The browsers that this process started, with everything that they started themselves. */
export async function browsersOf(pid: number): Promise<Process[]> {
  const all = await processes();
  const family = new Set([pid]);
  for (let size = 0; size < family.size; ) {
    size = family.size;
    for (const one of all) if (family.has(one.parent)) family.add(one.pid);
  }
  return all.filter((one) => family.has(one.pid) && /chrom|msedge/i.test(one.name));
}

/** Waits until none of these processes is left, and returns the ones that stay anyway. */
export async function survivors(these: Process[], patience = 15_000): Promise<Process[]> {
  const until = Date.now() + patience;
  for (;;) {
    const all = await processes();
    const left = these.filter((one) => all.some((other) => other.pid === one.pid && other.name === one.name));
    if (left.length === 0 || Date.now() > until) return left;
  }
}
