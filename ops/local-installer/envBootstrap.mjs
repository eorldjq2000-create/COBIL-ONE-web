import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

export function isPrivateLanIpv4(address) {
  if (typeof address !== 'string') return false;
  const parts = address.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return false;
  }
  const [a, b] = parts;
  if (a === 10) return true;
  if (a === 192 && b === 168) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  return false;
}

function scoreIpv4(address) {
  if (address.startsWith('127.') || address.startsWith('169.254.')) return 0;
  if (address.startsWith('192.168.')) return 4;
  if (address.startsWith('10.')) return 3;
  if (isPrivateLanIpv4(address)) return 2;
  return 1;
}

export function selectPrimaryLanIp(interfaces = os.networkInterfaces()) {
  let bestAddress = '127.0.0.1';
  let bestScore = 0;
  for (const entries of Object.values(interfaces || {})) {
    if (!Array.isArray(entries)) continue;
    for (const entry of entries) {
      const isIpv4 = entry && (entry.family === 'IPv4' || entry.family === 4);
      if (!isIpv4 || entry.internal || !entry.address) continue;
      const score = scoreIpv4(entry.address);
      if (score > bestScore) {
        bestScore = score;
        bestAddress = entry.address;
      }
    }
  }
  return bestAddress;
}

function parseEnvLines(raw) {
  const entries = new Map();
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx <= 0) continue;
    entries.set(line.slice(0, eqIdx).trim(), line.slice(eqIdx + 1));
  }
  return entries;
}

function resolvePlaceholders(value, contextMap) {
  let out = value;
  while (out.includes('__AUTO_64HEX__')) {
    out = out.replace('__AUTO_64HEX__', crypto.randomBytes(32).toString('hex'));
  }
  while (out.includes('__AUTO_B64_32__')) {
    out = out.replace('__AUTO_B64_32__', crypto.randomBytes(32).toString('base64'));
  }
  while (out.includes('__AUTO_PG_PASS__')) {
    out = out.replace('__AUTO_PG_PASS__', crypto.randomBytes(24).toString('hex'));
  }
  while (out.includes('CHANGE_ME_ON_FIRST_RUN')) {
    out = out.replace('CHANGE_ME_ON_FIRST_RUN', crypto.randomBytes(24).toString('hex'));
  }
  if (out.includes('__AUTO_DATABASE_URL__')) {
    const host = contextMap.get('COBIL_PG_HOST') || '127.0.0.1';
    const port = contextMap.get('COBIL_PG_PORT') || '5432';
    const user = contextMap.get('COBIL_PG_USER') || 'cobil_app';
    const db = contextMap.get('COBIL_PG_DB') || 'cobil_one';
    const pass = crypto.randomBytes(24).toString('hex');
    out = out.replace('__AUTO_DATABASE_URL__', `postgres://${user}:${pass}@${host}:${port}/${db}`);
  }
  return out;
}

function needsResolution(val) {
  return (
    val.includes('__AUTO_64HEX__') ||
    val.includes('__AUTO_B64_32__') ||
    val.includes('__AUTO_PG_PASS__') ||
    val.includes('__AUTO_DATABASE_URL__') ||
    val.includes('CHANGE_ME_ON_FIRST_RUN')
  );
}

export function ensureLocalEnvFile(templatePath, targetPath) {
  const templateRaw = fs.readFileSync(templatePath, 'utf8');
  const templateLines = templateRaw.split(/\r?\n/);

  if (!fs.existsSync(targetPath)) {
    const contextMap = parseEnvLines(templateRaw);
    const outLines = templateLines.map((line) => {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#') || !line.includes('=')) return line;
      const eqIdx = line.indexOf('=');
      const key = line.slice(0, eqIdx).trim();
      const resolved = resolvePlaceholders(line.slice(eqIdx + 1), contextMap);
      contextMap.set(key, resolved);
      return `${key}=${resolved}`;
    });
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    fs.writeFileSync(targetPath, outLines.join('\n'), 'utf8');
    return { created: true, addedKeys: Array.from(contextMap.keys()), targetPath };
  }

  const existingRaw = fs.readFileSync(targetPath, 'utf8');
  const existingMap = parseEnvLines(existingRaw);
  const templateMap = parseEnvLines(templateRaw);
  const contextMap = new Map([...templateMap, ...existingMap]);
  const addedKeys = [];
  let changed = false;

  const updatedLines = existingRaw.split(/\r?\n/).map((line) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#') || !line.includes('=')) return line;
    const eqIdx = line.indexOf('=');
    const key = line.slice(0, eqIdx).trim();
    const val = line.slice(eqIdx + 1);
    if (needsResolution(val)) {
      changed = true;
      const resolved = resolvePlaceholders(val, contextMap);
      contextMap.set(key, resolved);
      return `${key}=${resolved}`;
    }
    return line;
  });

  for (const [key, tmplVal] of templateMap.entries()) {
    if (!existingMap.has(key)) {
      const resolved = resolvePlaceholders(tmplVal, contextMap);
      contextMap.set(key, resolved);
      updatedLines.push(`${key}=${resolved}`);
      addedKeys.push(key);
      changed = true;
    }
  }

  if (changed) {
    fs.writeFileSync(targetPath, updatedLines.join('\n').replace(/\n+$/, '') + '\n', 'utf8');
  }
  return { created: false, addedKeys, targetPath };
}

export function loadEnvIntoProcess(envFilePath) {
  if (!fs.existsSync(envFilePath)) return;
  const entries = parseEnvLines(fs.readFileSync(envFilePath, 'utf8'));
  for (const [key, val] of entries.entries()) {
    if (process.env[key] === undefined) {
      process.env[key] = val;
    }
  }
}
