import { spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, realpathSync, rmSync, writeSync } from 'node:fs';
import { createServer } from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

async function buildLab(sdp, configuration, buildLog, profile, artifacts) {
  if (!existsSync(join(sdp, 'qnxsdp-env.bat'))) {
    throw new Error(`QNX SDP environment script not found in ${sdp}.`);
  }
  const env = { ...process.env, QNX_LAB_SDP: sdp, QNX_LAB_PROFILE: profile, QNX_LAB_ARTIFACTS: artifacts };
  if (configuration) {
    if (!existsSync(join(configuration, 'license'))) {
      throw new Error(`No QNX license directory exists under ${configuration}.`);
    }
    env.QNX_LAB_CONFIGURATION = configuration;
  }

  const log = openSync(buildLog, 'wx');
  let status;
  try {
    const build = spawn(process.env.ComSpec ?? 'cmd.exe', ['/d', '/c', 'scripts\\build-qnx-lab.cmd'], {
      cwd: root,
      env,
      stdio: ['ignore', log, log],
      windowsHide: true,
    });
    [status] = await once(build, 'exit');
  } finally {
    closeSync(log);
  }
  const output = readFileSync(buildLog, 'utf8');
  if (profile !== 'lens') process.stdout.write(output);
  if (status !== 0) {
    throw new Error(`QNX cross-build exited with code ${status}. See ${buildLog}.\n${output.slice(-1400)}`);
  }
  return output;
}

async function verifyGuest(serial, nonce, serialLog) {
  const ready = 'QNX_LAB_SERIAL_READY';
  const response = `QNX_LINK_${nonce}`;
  const log = openSync(serialLog, 'wx');
  const timer = setTimeout(() => serial.destroy(new Error('QNX serial response timed out.')), 90_000);
  let transcript = '';
  let sentAt;
  let receivedAt;
  try {
    for await (const chunk of serial) {
      writeSync(log, chunk);
      transcript += chunk.toString('ascii');
      if (sentAt === undefined && transcript.includes(ready)) {
        sentAt = performance.now();
        serial.write(nonce + '\n', 'ascii');
      }
      if (receivedAt === undefined &&
          (transcript.includes(response + '\n') || transcript.includes(response + '\r\n'))) {
        receivedAt = performance.now();
      }
      if (transcript.includes('QNX_LAB_COMPLETE') || transcript.includes('QNX_LAB_BAD_CHALLENGE')) break;
    }
  } finally {
    clearTimeout(timer);
    closeSync(log);
  }

  const evidence = transcript.split(/\r?\n/);
  const hello = evidence.find(line => /^Hello from QNX 8\.0(?:\.|\s)/.test(line));
  const os = evidence.find(line => line.startsWith('QNX_OS version='));
  const samples = ['rr-idle', 'rr-load', 'fifo-load', 'rr-switch-before', 'rr-switch-after'].map(mode =>
    evidence.find(line => line.startsWith(`RT_PROBE mode=${mode} `))
  );
  const ipc = ['inherit', 'fixed'].map(mode =>
    evidence.find(line => line.startsWith(`IPC_PROBE mode=${mode} `))
  );
  if (!hello || !os || [...samples, ...ipc].some(line => !line) ||
      !evidence.includes(response) || !transcript.includes('QNX_LAB_COMPLETE') ||
      sentAt === undefined || receivedAt === undefined) {
    throw new Error(`Incomplete QNX validation. See ${serialLog}.`);
  }
  console.log([hello, os, ...samples, ...ipc, response].join('\n'));
  console.log(`WINDOWS_SERIAL_RTT_MS=${(receivedAt - sentAt).toFixed(3)}`);
}

export async function withQnxGuest(values, useGuest) {
  const sdp = resolve(values.sdp ?? join(root, 'tools', 'qnx800'));
  const configuration = values.configuration && resolve(values.configuration);
  const profile = values.profile ?? 'smoke';
  const image = { lens: 'deadline-lens.ifs', smoke: 'qnx-lab.ifs', sdk: 'sdk-examples.ifs' }[profile];
  if (!image) throw new Error('Unknown QNX image profile.');
  const qemuDir = resolve(values.qemu ?? join(root, 'tools', 'qemu'));
  const qemuProgram = join(qemuDir, 'qemu-system-x86_64.exe');
  if (!existsSync(qemuProgram)) throw new Error(`QEMU executable not found in ${qemuDir}.`);
  const version = spawnSync(qemuProgram, ['--version'], { encoding: 'utf8', timeout: 5000, windowsHide: true });
  const emulatorVersion = version.stdout?.match(/^QEMU emulator version ([\d.]+)/)?.[1];
  const emulator = emulatorVersion ? `QEMU ${emulatorVersion} TCG` : 'QEMU TCG';
  const nonce = randomUUID().replace(/-/g, '');
  const id = `${new Date().toISOString().replace(/[:.]/g, '-')}-${nonce.slice(0, 8)}`;
  const logDir = join(root, 'logs');
  mkdirSync(logDir, { recursive: true });
  const buildLog = join(logDir, `qnx-build-${id}.log`);
  const serialLog = join(logDir, `qnx-serial-${id}.log`);
  const errorLog = join(logDir, `qnx-qemu-${id}.log`);
  const images = realpathSync(join(root,'vm'));
  const artifacts = mkdtempSync(join(images,'session-'));
  const server = createServer();
  let errorOutput;
  let qemu;
  let serial;
  try {
    const buildOutput = await buildLab(sdp, configuration, buildLog, profile, artifacts);
    errorOutput = openSync(errorLog, 'wx');
    server.listen({ host: '127.0.0.1', port: 0 });
    await once(server, 'listening');
    const { port } = server.address();
    const connected = once(server, 'connection', { signal: AbortSignal.timeout(15_000) });
    const args = [
      '-machine', 'pc,accel=tcg', '-cpu', 'max', '-smp', '1', '-m', '256',
      '-display', 'none', '-monitor', 'none', '-nic', 'none', '-no-reboot',
      '-L', join(qemuDir, 'share'), '-kernel', join(artifacts, image),
      '-chardev', `socket,id=guestserial,host=127.0.0.1,port=${port},server=off,nodelay=on`,
      '-serial', 'chardev:guestserial',
    ];
    qemu = spawn(qemuProgram, args, {
      cwd: root,
      stdio: ['ignore', 'ignore', errorOutput],
      windowsHide: true,
    });
    [[serial]] = await Promise.all([connected, once(qemu, 'spawn')]);
    server.close();
    serial.setNoDelay();
    return await useGuest({ serial, nonce, serialLog, buildOutput, id, emulator });
  } catch (error) {
    throw new Error(`${error.message} QEMU diagnostics: ${errorLog}`, { cause: error });
  } finally {
    serial?.destroy();
    if (server.listening) server.close();
    if (qemu?.pid && qemu.exitCode === null && qemu.signalCode === null) {
      const exited = once(qemu, 'exit');
      qemu.kill();
      await exited;
    }
    if (errorOutput !== undefined) closeSync(errorOutput);
    const target = realpathSync(artifacts);
    if (dirname(target) === images && target === artifacts) rmSync(target, { recursive:true, maxRetries:2, retryDelay:100 });
  }
}

async function main() {
  const { values } = parseArgs({
    options: { sdp: { type: 'string' }, qemu: { type: 'string' }, configuration: { type: 'string' } },
  });
  await withQnxGuest(values, ({ serial, nonce, serialLog }) => verifyGuest(serial, nonce, serialLog));
  console.log(`Validation logs: ${join(root, 'logs')}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
