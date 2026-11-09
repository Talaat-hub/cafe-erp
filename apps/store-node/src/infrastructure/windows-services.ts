import { spawnSync } from 'node:child_process';
import { rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ERROR_CODES } from '@cafe-erp/contracts/errors';
import { AppError } from '../application/errors.ts';

/*
 * Installed mode (Slice 1.3, CR-002). MongoDB runs as a Windows service registered by the official
 * mongod itself (`mongod --install`). The Store Node runs as a Task Scheduler task under SYSTEM,
 * started at boot: Node and Electron cannot answer the Service Control Manager without a wrapper
 * binary, and a wrapper would be a new third-party dependency.
 * Every program is called by absolute path with an argument array: no shell, no interpolation.
 */
export const MONGO_SERVICE = 'CafeERP-MongoDB';
export const STORE_NODE_TASK = '\\CafeERP\\StoreNode';

const system32 = (exe: string) => join(process.env['SystemRoot'] ?? 'C:\\Windows', 'System32', exe);

function run(exe: string, args: string[]): { status: number | null; out: string } {
  const r = spawnSync(exe, args, { encoding: 'utf8', windowsHide: true, timeout: 60_000 });
  return { status: r.status, out: `${r.stdout}${r.stderr}` };
}

const fail = (message: string) => new AppError(ERROR_CODES.MONGO_PROVISIONING_FAILED, message);

export function serviceExists(name: string): boolean {
  return run(system32('sc.exe'), ['query', name]).status === 0;
}

/** Registers (once) and starts the MongoDB service with Cafe ERP's own arguments. */
export function installMongodService(mongodPath: string, mongodArgs: string[]): void {
  if (!serviceExists(MONGO_SERVICE)) {
    const r = run(mongodPath, [
      '--install',
      '--serviceName',
      MONGO_SERVICE,
      '--serviceDisplayName',
      'Cafe ERP MongoDB',
      ...mongodArgs,
    ]);
    if (r.status !== 0 || !serviceExists(MONGO_SERVICE)) {
      throw fail(`Could not register the ${MONGO_SERVICE} service (exit ${String(r.status)}).`);
    }
  }
  const start = run(system32('sc.exe'), ['start', MONGO_SERVICE]);
  // 1056: the service is already running.
  if (start.status !== 0 && start.status !== 1056) {
    throw fail(`Could not start the ${MONGO_SERVICE} service (exit ${String(start.status)}).`);
  }
}

export function removeMongodService(): void {
  if (!serviceExists(MONGO_SERVICE)) return;
  run(system32('sc.exe'), ['stop', MONGO_SERVICE]);
  for (let i = 0; i < 60; i++) {
    if (!run(system32('sc.exe'), ['query', MONGO_SERVICE]).out.includes('RUNNING')) break;
    spawnSync(system32('timeout.exe'), ['/t', '1', '/nobreak'], { windowsHide: true });
  }
  run(system32('sc.exe'), ['delete', MONGO_SERVICE]);
}

function xmlEscape(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Task Scheduler definition: SYSTEM, at boot, no time limit, one instance, restart on failure.
 * Pure, so it is unit-tested.
 */
export function storeNodeTaskXml(command: string): string {
  return `<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.4" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <RegistrationInfo><Description>Cafe ERP Store Node (loopback service)</Description></RegistrationInfo>
  <Triggers><BootTrigger><Enabled>true</Enabled></BootTrigger></Triggers>
  <Principals><Principal id="System"><UserId>S-1-5-18</UserId><RunLevel>HighestAvailable</RunLevel></Principal></Principals>
  <Settings>
    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>
    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>
    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>
    <ExecutionTimeLimit>PT0S</ExecutionTimeLimit>
    <RestartOnFailure><Interval>PT1M</Interval><Count>999</Count></RestartOnFailure>
    <StartWhenAvailable>true</StartWhenAvailable>
    <Enabled>true</Enabled>
    <Hidden>false</Hidden>
  </Settings>
  <Actions Context="System"><Exec><Command>${xmlEscape(command)}</Command></Exec></Actions>
</Task>
`;
}

/** Registers (or replaces) and starts the Store Node task. */
export function installStoreNodeTask(command: string): void {
  const xmlPath = join(tmpdir(), `cafe-erp-task-${String(process.pid)}.xml`);
  // schtasks reads task XML as UTF-16 with a byte-order mark.
  writeFileSync(xmlPath, Buffer.from(`\ufeff${storeNodeTaskXml(command)}`, 'utf16le'));
  try {
    const create = run(system32('schtasks.exe'), [
      '/Create',
      '/TN',
      STORE_NODE_TASK,
      '/XML',
      xmlPath,
      '/F',
    ]);
    if (create.status !== 0)
      throw fail(`Could not register the Store Node task: ${create.out.trim()}`);
  } finally {
    rmSync(xmlPath, { force: true });
  }
  const start = run(system32('schtasks.exe'), ['/Run', '/TN', STORE_NODE_TASK]);
  if (start.status !== 0) throw fail(`Could not start the Store Node task: ${start.out.trim()}`);
}

export function taskExists(): boolean {
  return run(system32('schtasks.exe'), ['/Query', '/TN', STORE_NODE_TASK]).status === 0;
}

export function removeStoreNodeTask(): void {
  if (!taskExists()) return;
  run(system32('schtasks.exe'), ['/End', '/TN', STORE_NODE_TASK]);
  run(system32('schtasks.exe'), ['/Delete', '/TN', STORE_NODE_TASK, '/F']);
}

/** Lets the desktop user read the client config (port + service token) and nothing else. */
export function grantUsersRead(file: string): void {
  const r = run(system32('icacls.exe'), [file, '/grant', '*S-1-5-32-545:(R)', '/Q']);
  if (r.status !== 0) throw fail(`Could not grant read access on ${file}.`);
}
