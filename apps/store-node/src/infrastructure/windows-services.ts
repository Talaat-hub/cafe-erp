import { spawnSync } from 'node:child_process';
import { rmSync, writeFileSync } from 'node:fs';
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

/** Synchronous sleep (the uninstaller path is synchronous). */
function pause(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

/** Stops the service, waits until it is STOPPED, deletes it and waits until it is gone. */
export function removeMongodService(): void {
  if (!serviceExists(MONGO_SERVICE)) return;
  run(system32('sc.exe'), ['stop', MONGO_SERVICE]);
  for (let i = 0; i < 120; i++) {
    if (/STATE\s*:\s*1\s/.test(run(system32('sc.exe'), ['query', MONGO_SERVICE]).out)) break; // 1 = STOPPED
    pause(500);
  }
  run(system32('sc.exe'), ['delete', MONGO_SERVICE]);
  for (let i = 0; i < 60 && serviceExists(MONGO_SERVICE); i++) pause(500);
  if (serviceExists(MONGO_SERVICE))
    throw fail(`The ${MONGO_SERVICE} service could not be removed.`);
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
export function installStoreNodeTask(command: string, privateDir: string): void {
  // In the ACL-restricted config folder, not %TEMP%: nobody else can swap the definition.
  const xmlPath = join(privateDir, 'store-node-task.xml');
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

export function endStoreNodeTask(): void {
  if (taskExists()) run(system32('schtasks.exe'), ['/End', '/TN', STORE_NODE_TASK]);
}

export function removeStoreNodeTask(): void {
  if (!taskExists()) return;
  run(system32('schtasks.exe'), ['/End', '/TN', STORE_NODE_TASK]);
  run(system32('schtasks.exe'), ['/Delete', '/TN', STORE_NODE_TASK, '/F']);
}

const OWNER_OK = new Set(['S-1-5-18', 'S-1-5-32-544']); // SYSTEM, Administrators

/**
 * Owner SID of a file or folder. A fixed PowerShell command; the path travels in an environment
 * variable, never in the command text.
 */
function withoutPsModulePath(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return Object.fromEntries(
    Object.entries(env).filter(([k]) => k.toLowerCase() !== 'psmodulepath'),
  );
}

export function ownerSid(path: string): string {
  const r = spawnSync(
    join(
      process.env['SystemRoot'] ?? 'C:\\Windows',
      'System32',
      'WindowsPowerShell',
      'v1.0',
      'powershell.exe',
    ),
    [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      '(Get-Acl -LiteralPath $env:CAFE_ACL_PATH).GetOwner([System.Security.Principal.SecurityIdentifier]).Value',
    ],
    {
      encoding: 'utf8',
      windowsHide: true,
      timeout: 60_000,
      // No inherited PSModulePath: a PowerShell 7 parent's module path breaks Windows PowerShell's
      // Get-Acl. Without the variable it uses its own defaults.
      env: { ...withoutPsModulePath(process.env), CAFE_ACL_PATH: path },
    },
  );
  const sid = r.stdout.trim();
  if (r.status !== 0 || !/^S-1-[0-9-]+$/.test(sid)) {
    throw fail(`Could not read the owner of ${path}: ${r.stderr.trim().slice(0, 200)}`);
  }
  return sid;
}

/**
 * Security review H1: a folder or secret that a non-administrator created or now owns may have been
 * planted, and its owner could re-open its ACL later. Refuse it rather than trust it.
 */
export function assertAdminOwned(paths: string[]): void {
  for (const p of paths) {
    const sid = ownerSid(p);
    if (!OWNER_OK.has(sid)) {
      throw fail(
        `${p} is owned by ${sid}, not by SYSTEM or Administrators. It may have been created by ` +
          'another user. Delete the Cafe ERP data folder (after taking a copy if it holds data) and run setup again.',
      );
    }
  }
}

/** Hands the whole tree to Administrators and drops every explicit ACE (re-applied afterwards). */
export function resetOwnershipAndAcl(root: string): void {
  for (const args of [
    [root, '/setowner', '*S-1-5-32-544', '/T', '/Q'],
    [root, '/reset', '/T', '/Q'],
  ]) {
    const r = run(system32('icacls.exe'), args);
    if (r.status !== 0) throw fail(`Could not secure ${root} (icacls ${String(args[1])}).`);
  }
}

/** Lets the desktop user read the client config (port + service token) and nothing else. */
export function grantUsersRead(file: string): void {
  const r = run(system32('icacls.exe'), [file, '/grant', '*S-1-5-32-545:(R)', '/Q']);
  if (r.status !== 0) throw fail(`Could not grant read access on ${file}.`);
}
