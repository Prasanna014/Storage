#!/usr/bin/env node
'use strict';

/**
 * MyNAS Device Guardian — Independent, Deterministic, LLM-Free Local Security Daemon
 *
 * Design principles:
 *  - Zero LLM / AI APIs / mandatory external cloud services.
 *  - Runs independently of the main MyNAS web application (separate systemd service).
 *  - Minimal CPU & memory footprint (Node.js built-ins only; zero npm dependencies).
 *  - Maintains a SHA-256 hash-chained local event ledger (guardian-events.jsonl),
 *    an offline-safe notification queue (guardian-notifications.json),
 *    and a liveness heartbeat (guardian-heartbeat.json).
 *  - Falls back to local Pi storage if the external USB HDD/SSD disconnects so monitoring
 *    never silently stops during storage outages.
 *  - Never logs passwords, private keys, access tokens, or customer file contents.
 */

const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const https = require('https');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const DATA_ROOT = path.resolve(process.env.MYNAS_DATA_ROOT || path.join(process.cwd(), 'data'));
const PRIMARY_STATE_DIR = process.env.MYNAS_GUARDIAN_STATE_DIR
  ? path.resolve(process.env.MYNAS_GUARDIAN_STATE_DIR)
  : path.join(DATA_ROOT, '.nas-system');
const FALLBACK_STATE_DIR = path.resolve(
  process.env.MYNAS_GUARDIAN_FALLBACK_DIR || path.join(os.tmpdir(), 'mynas-guardian-fallback'),
);
const MAIN_APP_URL = process.env.MYNAS_MAIN_APP_URL || `http://127.0.0.1:${process.env.PORT || 3000}/api/health`;
const INTERVAL_SEC = Math.max(5, Number(process.env.MYNAS_GUARDIAN_INTERVAL_SEC || 30));
const ONCE_MODE = process.argv.includes('--once');
const DAEMON_VERSION = '1.0.0';

function safeMkdir(dir) {
  try {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    return true;
  } catch {
    return false;
  }
}

function resolveStateDir() {
  if (fs.existsSync(DATA_ROOT) && safeMkdir(PRIMARY_STATE_DIR)) {
    return { dir: PRIMARY_STATE_DIR, usingFallback: false };
  }
  safeMkdir(FALLBACK_STATE_DIR);
  return { dir: FALLBACK_STATE_DIR, usingFallback: true };
}

function atomicWriteJson(filePath, value) {
  const dir = path.dirname(filePath);
  safeMkdir(dir);
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  const payload = JSON.stringify(value, null, 2);
  const fd = fs.openSync(tmp, 'w', 0o600);
  try {
    fs.writeFileSync(fd, payload, 'utf8');
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  fs.renameSync(tmp, filePath);
}

function readJsonSafe(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

function sanitizeText(text) {
  if (!text) return '';
  return String(text)
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED]')
    .replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, '[PRIVATE_KEY_REDACTED]')
    .replace(/(password|secret|token|key)\s*[:=]\s*[^\s,;]+/gi, '$1=[REDACTED]')
    .slice(0, 400);
}

function appendChainedEvent(stateDir, evt) {
  const eventsPath = path.join(stateDir, 'guardian-events.jsonl');
  let seq = 1;
  let prevHash = 'GENESIS';
  if (fs.existsSync(eventsPath)) {
    try {
      const lines = fs.readFileSync(eventsPath, 'utf8').split('\n').filter(Boolean);
      if (lines.length > 0) {
        const last = JSON.parse(lines[lines.length - 1]);
        seq = (Number(last.seq) || lines.length) + 1;
        prevHash = last.entryHash || 'GENESIS';
      }
    } catch {
      seq = 1;
      prevHash = 'GENESIS';
    }
  }
  const at = evt.timestamp || new Date().toISOString();
  const record = {
    seq,
    id: crypto.randomUUID(),
    eventType: evt.eventType,
    timestamp: at,
    deviceId: evt.deviceId || null,
    sourceAddress: evt.sourceAddress || null,
    severity: evt.severity || 'info',
    actionTaken: sanitizeText(evt.actionTaken || 'Logged by Device Guardian daemon'),
    recommendedResponse: sanitizeText(evt.recommendedResponse || 'Review in Device Guardian dashboard'),
    detail: sanitizeText(evt.detail || ''),
    prevHash,
    entryHash: '',
  };
  const body = `${record.seq}|${record.timestamp}|${record.eventType}|${record.severity}|${record.deviceId || ''}|${record.sourceAddress || ''}|${record.detail}|${record.prevHash}`;
  record.entryHash = crypto.createHash('sha256').update(body, 'utf8').digest('hex');
  fs.writeFileSync(eventsPath, `${JSON.stringify(record)}\n`, { mode: 0o600, flag: 'a' });
  return record;
}

function enqueueNotification(stateDir, record) {
  if (!['warning', 'high', 'critical'].includes(record.severity)) return;
  const notifPath = path.join(stateDir, 'guardian-notifications.json');
  const existing = readJsonSafe(notifPath, []);
  const nowMs = Date.now();
  // Deduplicate identical eventType+detail within 10 minutes to prevent alert floods
  const duplicate = existing.find(
    (n) => !n.acknowledged
      && n.eventType === record.eventType
      && n.detail === record.detail
      && nowMs - new Date(n.timestamp).getTime() < 10 * 60_000,
  );
  if (duplicate) return;

  const notification = {
    id: record.id,
    eventType: record.eventType,
    timestamp: record.timestamp,
    deviceId: record.deviceId,
    sourceAddress: record.sourceAddress,
    severity: record.severity,
    actionTaken: record.actionTaken,
    recommendedResponse: record.recommendedResponse,
    detail: record.detail,
    acknowledged: false,
    acknowledgedAt: null,
    deliveryStatus: 'queued-local',
    source: 'device-guardian-daemon',
  };
  atomicWriteJson(notifPath, [notification, ...existing].slice(0, 250));
}

function probeMainApp(urlString) {
  return new Promise((resolveProbe) => {
    try {
      const parsed = new URL(urlString);
      const client = parsed.protocol === 'https:' ? https : http;
      const req = client.request(
        {
          hostname: parsed.hostname,
          port: parsed.port || (parsed.protocol === 'https:' ? 443 : 80),
          path: parsed.pathname + parsed.search,
          method: 'GET',
          timeout: 3000,
          rejectUnauthorized: false,
        },
        (res) => {
          res.resume();
          resolveProbe({ healthy: res.statusCode >= 200 && res.statusCode < 400, statusCode: res.statusCode, error: null });
        },
      );
      req.on('timeout', () => {
        req.destroy();
        resolveProbe({ healthy: false, statusCode: null, error: 'timeout' });
      });
      req.on('error', (err) => {
        resolveProbe({ healthy: false, statusCode: null, error: err.code || err.message });
      });
      req.end();
    } catch (err) {
      resolveProbe({ healthy: false, statusCode: null, error: err.message });
    }
  });
}

function inspectStorage() {
  const result = {
    available: fs.existsSync(DATA_ROOT),
    mounted: false,
    readOnly: false,
    fsType: null,
    freeBytes: null,
    totalBytes: null,
    freePercent: null,
    warnings: [],
  };

  if (!result.available) {
    result.warnings.push(`Storage root ${DATA_ROOT} is missing or disconnected.`);
    return result;
  }

  try {
    if (typeof fs.statfsSync === 'function') {
      const st = fs.statfsSync(DATA_ROOT);
      const total = Number(st.blocks) * Number(st.bsize);
      const free = Number(st.bavail) * Number(st.bsize);
      result.totalBytes = total;
      result.freeBytes = free;
      result.freePercent = total > 0 ? Math.round((free / total) * 1000) / 10 : null;
      if (result.freePercent !== null && result.freePercent <= 2) {
        result.warnings.push(`Storage critically full (${result.freePercent}% free). Uploads must pause safely.`);
      } else if (result.freePercent !== null && result.freePercent <= 10) {
        result.warnings.push(`Storage space low (${result.freePercent}% free).`);
      }
    }
  } catch (err) {
    result.warnings.push(`Unable to stat storage capacity: ${err.message}`);
  }

  if (os.platform() === 'linux') {
    const mp = spawnSync('mountpoint', ['-q', DATA_ROOT], { timeout: 3000 });
    result.mounted = mp.status === 0;
    const fm = spawnSync('findmnt', ['-n', '-o', 'FSTYPE,OPTIONS', '--target', DATA_ROOT], { encoding: 'utf8', timeout: 3000 });
    if (fm.status === 0 && fm.stdout) {
      const parts = fm.stdout.trim().split(/\s+/);
      result.fsType = parts[0] || null;
      const opts = (parts[1] || '').split(',');
      if (opts.includes('ro')) {
        result.readOnly = true;
        result.warnings.push('External storage filesystem remounted READ-ONLY! Possible I/O error or unsafe disconnect.');
      }
    }
  } else {
    result.mounted = result.available;
  }

  return result;
}

function inspectTailscaleAndPorts() {
  const result = {
    platform: os.platform(),
    tailscaleInstalled: false,
    tailscaleConnected: false,
    funnelEnabled: false,
    tailscaleSshEnabled: false,
    configHash: null,
    listeningPorts: [],
    unexpectedPublicPorts: [],
  };

  if (os.platform() !== 'linux') return result;

  const ts = spawnSync('tailscale', ['status', '--json'], { encoding: 'utf8', timeout: 4000 });
  if (!ts.error && ts.stdout) {
    result.tailscaleInstalled = true;
    try {
      const parsed = JSON.parse(ts.stdout);
      result.tailscaleConnected = parsed.BackendState === 'Running';
      const self = parsed.Self || {};
      const peersCount = parsed.Peer ? Object.keys(parsed.Peer).length : 0;
      result.tailscaleSshEnabled = Boolean(parsed.Self && parsed.Self.Capabilities && JSON.stringify(parsed.Self.Capabilities).includes('ssh'));
      result.configHash = crypto
        .createHash('sha256')
        .update(JSON.stringify({ state: parsed.BackendState, ips: self.TailscaleIPs, peersCount }))
        .digest('hex')
        .slice(0, 16);
    } catch {
      // Ignore parse error
    }
  }

  if (result.tailscaleInstalled) {
    const funnel = spawnSync('tailscale', ['funnel', 'status'], { encoding: 'utf8', timeout: 4000 });
    if (!funnel.error && funnel.stdout) {
      const out = funnel.stdout.toLowerCase();
      if (out.includes('funnel on') || (out.includes('https://') && !out.includes('no serve config'))) {
        result.funnelEnabled = true;
      }
    }
  }

  const ss = spawnSync('ss', ['-tulnH'], { encoding: 'utf8', timeout: 4000 });
  if (!ss.error && ss.stdout) {
    const allowedPorts = new Set([22, 53, 67, 68, 80, 443, 3000, 5353, 41641]);
    const lines = ss.stdout.split('\n').filter(Boolean);
    for (const line of lines) {
      const cols = line.trim().split(/\s+/);
      const proto = cols[0] || '';
      const localAddr = cols[4] || '';
      const portMatch = /:(\d+)$/.exec(localAddr);
      const port = portMatch ? Number(portMatch[1]) : null;
      const isLoopback = localAddr.startsWith('127.') || localAddr.startsWith('[::1]');
      result.listeningPorts.push({ proto, localAddr, port, isLoopback });
      if (port && !isLoopback && !allowedPorts.has(port) && (localAddr.startsWith('0.0.0.0:') || localAddr.startsWith('*:' ) || localAddr.startsWith('[::]:'))) {
        result.unexpectedPublicPorts.push(`${proto}:${port}`);
      }
    }
  }

  return result;
}

function inspectHostTelemetry() {
  let cpuTempC = null;
  if (os.platform() === 'linux' && fs.existsSync('/sys/class/thermal/thermal_zone0/temp')) {
    try {
      const raw = Number(fs.readFileSync('/sys/class/thermal/thermal_zone0/temp', 'utf8').trim());
      if (Number.isFinite(raw)) cpuTempC = Math.round((raw / 1000) * 10) / 10;
    } catch {
      // Ignore
    }
  }
  const total = os.totalmem();
  const free = os.freemem();
  const memUsedPercent = total > 0 ? Math.round(((total - free) / total) * 100) : 0;
  return { cpuTempC, memUsedPercent };
}

function scanNewAuditLines(state) {
  const authAuditPath = path.join(DATA_ROOT, '.mynas-auth-audit.jsonl');
  const findings = [];
  if (!fs.existsSync(authAuditPath)) return findings;

  try {
    const stat = fs.statSync(authAuditPath);
    const prevOffset = typeof state.authAuditOffset === 'number' && state.authAuditOffset <= stat.size ? state.authAuditOffset : 0;
    if (stat.size <= prevOffset) return findings;
    const fd = fs.openSync(authAuditPath, 'r');
    try {
      const len = Math.min(stat.size - prevOffset, 256 * 1024);
      const buf = Buffer.alloc(len);
      fs.readSync(fd, buf, 0, len, prevOffset);
      state.authAuditOffset = prevOffset + len;
      const lines = buf.toString('utf8').split('\n').filter(Boolean);
      const failByIp = new Map();
      for (const line of lines) {
        try {
          const ev = JSON.parse(line);
          if (ev.event === 'auth.login_failed') {
            const ip = ev.ipAddress || 'unknown';
            failByIp.set(ip, (failByIp.get(ip) || 0) + 1);
          } else if (ev.event === 'guardian.unknown_device_denied' || ev.event === 'guardian.revoked_device_denied') {
            findings.push({
              eventType: ev.event,
              severity: 'high',
              sourceAddress: ev.ipAddress || null,
              deviceId: ev.subject || null,
              actionTaken: 'Access denied by backend Device Guardian policy',
              recommendedResponse: 'Verify whether this device belongs to a family member or investigate unauthorized network access.',
              detail: ev.result || 'Unapproved device attempt detected',
            });
          } else if (ev.event === 'user.created' && String(ev.result || '').includes('role=ADMIN')) {
            findings.push({
              eventType: 'guardian.admin_account_created',
              severity: 'high',
              sourceAddress: ev.ipAddress || null,
              actionTaken: 'Logged administrative user creation',
              recommendedResponse: 'Confirm that this administrator account was authorized by the NAS owner.',
              detail: ev.result || 'New administrator account created',
            });
          }
        } catch {
          // Skip malformed line
        }
      }
      for (const [ip, count] of failByIp.entries()) {
        if (count >= 5) {
          findings.push({
            eventType: 'guardian.failed_login_burst',
            severity: count >= 10 ? 'critical' : 'high',
            sourceAddress: ip,
            actionTaken: 'Flagged repeated login failures for owner review',
            recommendedResponse: 'Check active sessions and blocked IPs in Device Guardian.',
            detail: `${count} failed authentication attempts detected from ${ip} in a single sweep.`,
          });
        }
      }
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    // Non-fatal
  }
  return findings;
}

async function runCycle() {
  const { dir: stateDir, usingFallback } = resolveStateDir();
  const statePath = path.join(stateDir, 'guardian-state.json');
  const state = readJsonSafe(statePath, {
    lastMainAppHealthy: null,
    lastStorageAvailable: null,
    lastTailscaleHash: null,
    lastFunnelEnabled: false,
    authAuditOffset: 0,
    cycles: 0,
  });

  const emitted = [];
  const emit = (evt) => {
    const record = appendChainedEvent(stateDir, evt);
    enqueueNotification(stateDir, record);
    emitted.push(record);
  };

  // 1. Probe Main Application independently
  const appProbe = await probeMainApp(MAIN_APP_URL);
  if (!appProbe.healthy && state.lastMainAppHealthy !== false) {
    emit({
      eventType: 'guardian.main_app_unreachable',
      severity: 'critical',
      sourceAddress: MAIN_APP_URL,
      actionTaken: 'Device Guardian remains active independently and queued local outage alert',
      recommendedResponse: 'Inspect systemd status (sudo systemctl status mynas) and power/storage logs.',
      detail: `Main MyNAS application did not respond cleanly (${appProbe.error || `HTTP ${appProbe.statusCode}`}).`,
    });
  } else if (appProbe.healthy && state.lastMainAppHealthy === false) {
    emit({
      eventType: 'guardian.main_app_recovered',
      severity: 'info',
      sourceAddress: MAIN_APP_URL,
      actionTaken: 'Recorded service recovery',
      recommendedResponse: 'Verify no unexpected configuration changes occurred during downtime.',
      detail: `Main MyNAS application recovered (HTTP ${appProbe.statusCode}).`,
    });
  }
  state.lastMainAppHealthy = appProbe.healthy;

  // 2. Inspect Storage availability, mount status, read-only remount, and capacity
  const storage = inspectStorage();
  if (!storage.available && state.lastStorageAvailable !== false) {
    emit({
      eventType: 'guardian.storage_disconnected',
      severity: 'critical',
      actionTaken: 'Switched Guardian logs to fallback local storage to preserve monitoring',
      recommendedResponse: 'Check USB cable and official 27W power supply before reconnecting HDD/SSD.',
      detail: `External storage path ${DATA_ROOT} is unavailable or disconnected.`,
    });
  }
  if (storage.readOnly) {
    emit({
      eventType: 'guardian.filesystem_readonly',
      severity: 'critical',
      actionTaken: 'Flagged read-only filesystem remount; writes must remain halted',
      recommendedResponse: 'Safely inspect drive health and run non-destructive filesystem check before resuming writes.',
      detail: `Storage root ${DATA_ROOT} (${storage.fsType || 'unknown'}) is mounted read-only.`,
    });
  }
  for (const w of storage.warnings) {
    if (w.includes('critically full')) {
      emit({
        eventType: 'guardian.storage_capacity_critical',
        severity: 'critical',
        actionTaken: 'Alerted owner of critically low disk space',
        recommendedResponse: 'Free up space or attach a larger replacement drive.',
        detail: w,
      });
    }
  }
  state.lastStorageAvailable = storage.available;

  // 3. Inspect Tailscale, Funnel & Listening Ports
  const net = inspectTailscaleAndPorts();
  if (net.funnelEnabled && !state.lastFunnelEnabled) {
    emit({
      eventType: 'guardian.tailscale_funnel_enabled',
      severity: 'critical',
      actionTaken: 'Detected public Tailscale Funnel exposure',
      recommendedResponse: 'Run "sudo tailscale funnel off" immediately unless public internet exposure was explicitly intended.',
      detail: 'Tailscale Funnel became enabled on this Raspberry Pi.',
    });
  }
  if (state.lastTailscaleHash && net.configHash && state.lastTailscaleHash !== net.configHash) {
    emit({
      eventType: 'guardian.tailscale_config_changed',
      severity: 'warning',
      actionTaken: 'Recorded Tailscale network topology/state change',
      recommendedResponse: 'Review Tailscale status and approved devices in Device Guardian.',
      detail: `Tailscale state fingerprint changed (${state.lastTailscaleHash} -> ${net.configHash}).`,
    });
  }
  if (net.unexpectedPublicPorts.length > 0) {
    emit({
      eventType: 'guardian.unexpected_public_ports',
      severity: 'high',
      actionTaken: 'Detected listening sockets bound to all network interfaces',
      recommendedResponse: 'Audit running services and UFW firewall rules on the Raspberry Pi.',
      detail: `Unexpected public listening ports detected: ${net.unexpectedPublicPorts.join(', ')}`,
    });
  }
  state.lastTailscaleHash = net.configHash;
  state.lastFunnelEnabled = net.funnelEnabled;

  // 4. Host Telemetry
  const host = inspectHostTelemetry();
  if (host.cpuTempC !== null && host.cpuTempC >= 80) {
    emit({
      eventType: 'guardian.high_temperature',
      severity: 'warning',
      actionTaken: 'Recorded thermal warning',
      recommendedResponse: 'Check Raspberry Pi cooling fan and airflow.',
      detail: `CPU temperature reached ${host.cpuTempC}°C.`,
    });
  }

  // 5. Audit log anomaly delta scan
  for (const finding of scanNewAuditLines(state)) {
    emit(finding);
  }

  // Always record startup/cycle heartbeat
  if (state.cycles === 0) {
    appendChainedEvent(stateDir, {
      eventType: 'guardian.daemon_started',
      severity: 'info',
      actionTaken: 'Started independent deterministic Device Guardian daemon (LLM-free)',
      recommendedResponse: 'No action required.',
      detail: `Monitoring ${DATA_ROOT} every ${INTERVAL_SEC}s (fallback=${usingFallback}).`,
    });
  }
  state.cycles += 1;
  atomicWriteJson(statePath, state);

  const heartbeat = {
    daemon: 'mynas-device-guardian',
    version: DAEMON_VERSION,
    llmUsed: false,
    pid: process.pid,
    checkedAt: new Date().toISOString(),
    intervalSeconds: INTERVAL_SEC,
    status: 'running',
    usingFallbackStateDir: usingFallback,
    stateDir,
    mainAppHealthy: appProbe.healthy,
    mainAppStatusCode: appProbe.statusCode,
    storageAvailable: storage.available,
    storageMounted: storage.mounted,
    storageReadOnly: storage.readOnly,
    storageFreePercent: storage.freePercent,
    tailscaleInstalled: net.tailscaleInstalled,
    tailscaleConnected: net.tailscaleConnected,
    funnelEnabled: net.funnelEnabled,
    listeningPortsCount: net.listeningPorts.length,
    unexpectedPublicPorts: net.unexpectedPublicPorts,
    cpuTempC: host.cpuTempC,
    memUsedPercent: host.memUsedPercent,
    cyclesCompleted: state.cycles,
    lastCycleEventsEmitted: emitted.length,
  };
  atomicWriteJson(path.join(stateDir, 'guardian-heartbeat.json'), heartbeat);
  return heartbeat;
}

async function main() {
  if (ONCE_MODE) {
    const hb = await runCycle();
    process.stdout.write(`${JSON.stringify(hb)}\n`);
    process.exit(0);
    return;
  }

  await runCycle();
  const timer = setInterval(() => {
    runCycle().catch((err) => {
      process.stderr.write(`[DeviceGuardian] cycle error: ${err.message}\n`);
    });
  }, INTERVAL_SEC * 1000);

  const shutdown = (signal) => {
    clearInterval(timer);
    try {
      const { dir } = resolveStateDir();
      appendChainedEvent(dir, {
        eventType: 'guardian.daemon_stopped',
        severity: 'warning',
        actionTaken: `Device Guardian received ${signal} and shut down cleanly`,
        recommendedResponse: 'Verify whether daemon stop was intentional; systemd will restart it automatically.',
        detail: `Daemon PID ${process.pid} stopped on ${signal}.`,
      });
    } catch {
      // Non-fatal
    }
    process.exit(0);
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main().catch((err) => {
  process.stderr.write(`[DeviceGuardian] fatal error: ${err.message}\n`);
  process.exit(1);
});
