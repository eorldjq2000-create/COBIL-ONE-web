import fs from 'node:fs';
import path from 'node:path';
import type { ChildProcess } from 'node:child_process';

export const LOCAL_AI_LOOPBACK_HOST = '127.0.0.1';
export const DEFAULT_LOCAL_AI_MODEL_ID = 'qwen2.5-3b-instruct-q4_k_m.gguf';

const VALID_GGUF_NAME = /^[A-Za-z0-9._-]+\.gguf$/;

export interface LocalModelInfo {
  name: string;
  sizeBytes: number;
  sizeMb: number;
}

export interface LocalAiInstallProgress {
  state: 'idle' | 'downloading' | 'ready' | 'error';
  downloadedBytes: number;
  totalBytes: number;
  percent: number;
  error?: string | null;
}

export interface LocalAiStatus {
  localMode: boolean;
  binaryAvailable: boolean;
  running: boolean;
  starting: boolean;
  loopbackHost: string;
  port: number;
  activeModel: string | null;
  models: LocalModelInfo[];
  modelsDir: string;
  installProgress: LocalAiInstallProgress;
  lastError: string | null;
}

export interface StoredLocalAiConfig {
  activeModel?: string;
}

export interface RuntimeState {
  proc: ChildProcess | null;
  starting: boolean;
  activeModel: string | null;
  lastError: string | null;
  installProgress: LocalAiInstallProgress;
  installingPromise: Promise<LocalModelInfo> | null;
}

const g = globalThis as unknown as { __cobilLocalAiState?: RuntimeState };
export const state: RuntimeState =
  g.__cobilLocalAiState ??
  (g.__cobilLocalAiState = {
    proc: null,
    starting: false,
    activeModel: null,
    lastError: null,
    installProgress: { state: 'idle', downloadedBytes: 0, totalBytes: 0, percent: 0, error: null },
    installingPromise: null,
  });

export function getLocalAiPort(): number {
  const n = Number(process.env.COBIL_LOCAL_AI_PORT || 18080);
  return Number.isInteger(n) && n > 1024 && n < 65535 ? n : 18080;
}

export function getLocalAiEndpoint(): string {
  return `http://${LOCAL_AI_LOOPBACK_HOST}:${getLocalAiPort()}`;
}

export function resolveLocalBaseDir(): string {
  const envDir = process.env.COBIL_BASE_DIR?.trim();
  if (envDir) return path.resolve(envDir);
  const cwd = process.cwd();
  if (fs.existsSync(path.join(cwd, 'runtime', 'llama'))) return cwd;
  const parent = path.resolve(cwd, '..');
  if (fs.existsSync(path.join(parent, 'runtime', 'llama'))) return parent;
  return cwd;
}

export function getLlamaBinaryPath(baseDir = resolveLocalBaseDir()): string {
  return path.join(baseDir, 'runtime', 'llama', 'llama-server.exe');
}

export function getModelsDir(baseDir = resolveLocalBaseDir()): string {
  return path.join(baseDir, 'data', 'models');
}

export function validateModelFileName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed || trimmed.includes('..') || trimmed.includes('/') || trimmed.includes('\\') || !VALID_GGUF_NAME.test(trimmed)) {
    throw new Error('올바르지 않은 GGUF 모델 파일명입니다');
  }
  return trimmed;
}

export function readConfig(baseDir: string): StoredLocalAiConfig {
  try {
    const raw = fs.readFileSync(path.join(baseDir, 'data', 'local-ai-config.json'), 'utf8');
    return JSON.parse(raw) as StoredLocalAiConfig;
  } catch {
    return {};
  }
}

export function writeConfig(baseDir: string, cfg: StoredLocalAiConfig): void {
  const dir = path.join(baseDir, 'data');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'local-ai-config.json'), JSON.stringify(cfg, null, 2), 'utf8');
}

export function listInstalledModels(baseDir = resolveLocalBaseDir()): LocalModelInfo[] {
  const dir = getModelsDir(baseDir);
  if (!fs.existsSync(dir)) return [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  return entries
    .filter((e) => e.isFile() && VALID_GGUF_NAME.test(e.name))
    .map((e) => {
      const stat = fs.statSync(path.join(dir, e.name));
      return { name: e.name, sizeBytes: stat.size, sizeMb: Math.round(stat.size / (1024 * 1024)) };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}
