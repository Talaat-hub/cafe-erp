import { spawnSync } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** `<root>/store-node.pid`: lets the uninstaller stop a Store Node started by Task Scheduler. */
export const pidFile = (root: string) => join(root, 'store-node.pid');

export function writePidFile(root: string): void {
  writeFileSync(pidFile(root), String(process.pid));
}

export function removePidFile(root: string): void {
  rmSync(pidFile(root), { force: true });
}

/** Stops the recorded Store Node, only if that PID is still a Cafe ERP or Node process. */
export function stopStoreNodeProcess(root: string): void {
  let pid: number;
  try {
    pid = Number(readFileSync(pidFile(root), 'utf8').trim());
  } catch {
    return;
  }
  if (!Number.isInteger(pid) || pid <= 0) return;
  const taskkill = join(process.env['SystemRoot'] ?? 'C:\\Windows', 'System32', 'taskkill.exe');
  for (const image of ['Cafe ERP.exe', 'node.exe']) {
    spawnSync(taskkill, ['/F', '/PID', String(pid), '/FI', `IMAGENAME eq ${image}`], {
      windowsHide: true,
    });
  }
  removePidFile(root);
}
