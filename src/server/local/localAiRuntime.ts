import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, type ChildProcess } from 'node:child_process';

export const LOCAL_AI_LOOPBACK_HOST = '127.0.0.1';
export const DEFAULT_LOCAL_AI_MODEL_ID = 'qwen2.5-3b-instruct-q4_k_m.gguf';
export const DEFAULT_LOCAL_AI_MODEL_URL =
  'https://huggingface.co/Qwen/Qwen2.5-3B-Instruct-GGUF/resolve/main/qwen2.5-3b-instruct-q4_k_m.gguf';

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

interface StoredLocalAiConfig {
  activeModel?: string;
}

interface RuntimeState {
  proc: ChildProcess | null;
  starting: boolean;
  activeModel: string | null;
  lastError: string | null;
  installProgress: LocalAiInstallProgress;
  installingPromise: Promise<LocalModelInfo> | null;
}

const g = globalThis as unknown as { __cobilLocalAiState?: RuntimeState };
const state: RuntimeState =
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

function readConfig(baseDir: string): StoredLocalAiConfig {
  try {
    const raw = fs.readFileSync(path.join(baseDir, 'data', 'local-ai-config.json'), 'utf8');
    return JSON.parse(raw) as StoredLocalAiConfig;
  } catch {
    return {};
  }
}

function writeConfig(baseDir: string, cfg: StoredLocalAiConfig): void {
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

async function isHealthOk(): Promise<boolean> {
  try {
    const res = await fetch(`${getLocalAiEndpoint()}/health`, { signal: AbortSignal.timeout(1200) });
    return res.ok;
  } catch {
    return false;
  }
}

export async function getLocalAiStatus(baseDir = resolveLocalBaseDir()): Promise<LocalAiStatus> {
  const binPath = getLlamaBinaryPath(baseDir);
  const models = listInstalledModels(baseDir);
  const cfg = readConfig(baseDir);
  const running = (state.proc !== null && !state.proc.killed && state.proc.exitCode === null) && (await isHealthOk());
  if (!running && state.proc && state.proc.exitCode !== null) state.proc = null;
  const activeModel =
    state.activeModel ||
    (cfg.activeModel && models.some((m) => m.name === cfg.activeModel) ? cfg.activeModel : models[0]?.name ?? null);
  return {
    localMode: process.env.COBIL_LOCAL_MODE === 'true',
    binaryAvailable: fs.existsSync(binPath),
    running,
    starting: state.starting,
    loopbackHost: LOCAL_AI_LOOPBACK_HOST,
    port: getLocalAiPort(),
    activeModel,
    models,
    modelsDir: getModelsDir(baseDir),
    installProgress: state.installProgress,
    lastError: state.lastError,
  };
}

export async function startLocalAi(modelName?: string, baseDir = resolveLocalBaseDir()): Promise<LocalAiStatus> {
  if (state.starting) throw new Error('로컬 AI가 이미 시작 중입니다');
  const binPath = getLlamaBinaryPath(baseDir);
  if (!fs.existsSync(binPath)) throw new Error('로컬 AI 실행 엔진(llama-server.exe)이 설치되어 있지 않습니다');
  const models = listInstalledModels(baseDir);
  if (models.length === 0) throw new Error('설치된 2~4GB GGUF 모델이 없습니다. 먼저 모델을 설치해 주세요.');
  const cfg = readConfig(baseDir);
  const chosen = modelName
    ? validateModelFileName(modelName)
    : (cfg.activeModel && models.some((m) => m.name === cfg.activeModel) ? cfg.activeModel : models[0].name);
  const modelPath = path.join(getModelsDir(baseDir), chosen);
  if (!fs.existsSync(modelPath)) throw new Error(`선택한 모델 파일을 찾을 수 없습니다: ${chosen}`);

  await stopLocalAi();
  state.starting = true;
  state.lastError = null;
  const threads = Math.max(2, Math.min(8, Math.floor(os.cpus().length / 2) || 4));
  try {
    const child = spawn(
      binPath,
      ['--host', LOCAL_AI_LOOPBACK_HOST, '--port', String(getLocalAiPort()), '--no-webui', '--ctx-size', '4096', '--threads', String(threads), '--model', modelPath],
      { cwd: path.dirname(binPath), windowsHide: true, stdio: 'ignore' },
    );
    state.proc = child;
    child.on('exit', () => {
      if (state.proc === child) state.proc = null;
    });
    const deadline = Date.now() + 30000;
    while (Date.now() < deadline) {
      if (child.exitCode !== null) throw new Error(`로컬 AI 엔진이 종료되었습니다 (code=${child.exitCode})`);
      if (await isHealthOk()) {
        state.activeModel = chosen;
        writeConfig(baseDir, { activeModel: chosen });
        return getLocalAiStatus(baseDir);
      }
      await new Promise((r) => setTimeout(r, 400));
    }
    await stopLocalAi();
    throw new Error('로컬 AI 엔진 응답 시간이 초과되었습니다');
  } catch (err) {
    state.lastError = (err as Error).message;
    throw err;
  } finally {
    state.starting = false;
  }
}

export async function stopLocalAi(): Promise<void> {
  const child = state.proc;
  state.proc = null;
  if (!child || child.exitCode !== null) return;
  try {
    if (process.platform === 'win32' && child.pid) {
      await new Promise<void>((resolve) => {
        const killer = spawn('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
        killer.on('exit', () => resolve());
        killer.on('error', () => resolve());
      });
    } else {
      child.kill('SIGKILL');
    }
  } catch {
    // ignore cleanup error
  }
}

export async function chatLocalAi(params: {
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>;
  maxTokens?: number;
  temperature?: number;
}): Promise<string> {
  const status = await getLocalAiStatus();
  if (!status.running) throw new Error('LOCAL_AI_OFF');
  const res = await fetch(`${getLocalAiEndpoint()}/v1/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messages: params.messages,
      max_tokens: params.maxTokens ?? 512,
      temperature: params.temperature ?? 0.2,
      stream: false,
    }),
    signal: AbortSignal.timeout(90000),
  });
  if (!res.ok) throw new Error(`로컬 AI 응답 오류 (HTTP ${res.status})`);
  const json = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
  return json?.choices?.[0]?.message?.content?.trim() || '';
}

export function importLocalModel(sourcePath: string, baseDir = resolveLocalBaseDir()): LocalModelInfo {
  const resolved = path.resolve(sourcePath.trim());
  if (!fs.existsSync(resolved)) throw new Error('지정한 GGUF 파일을 찾을 수 없습니다');
  const fileName = validateModelFileName(path.basename(resolved));
  const destDir = getModelsDir(baseDir);
  fs.mkdirSync(destDir, { recursive: true });
  const destPath = path.join(destDir, fileName);
  fs.copyFileSync(resolved, destPath);
  writeConfig(baseDir, { activeModel: fileName });
  const stat = fs.statSync(destPath);
  return { name: fileName, sizeBytes: stat.size, sizeMb: Math.round(stat.size / (1024 * 1024)) };
}

export async function installDefaultModel(baseDir = resolveLocalBaseDir()): Promise<LocalModelInfo> {
  if (state.installingPromise) return state.installingPromise;
  const destDir = getModelsDir(baseDir);
  fs.mkdirSync(destDir, { recursive: true });
  const destPath = path.join(destDir, DEFAULT_LOCAL_AI_MODEL_ID);
  if (fs.existsSync(destPath)) {
    const stat = fs.statSync(destPath);
    state.installProgress = { state: 'ready', downloadedBytes: stat.size, totalBytes: stat.size, percent: 100, error: null };
    writeConfig(baseDir, { activeModel: DEFAULT_LOCAL_AI_MODEL_ID });
    return { name: DEFAULT_LOCAL_AI_MODEL_ID, sizeBytes: stat.size, sizeMb: Math.round(stat.size / (1024 * 1024)) };
  }

  state.installingPromise = (async () => {
    const partPath = `${destPath}.part`;
    state.installProgress = { state: 'downloading', downloadedBytes: 0, totalBytes: 0, percent: 0, error: null };
    try {
      const res = await fetch(DEFAULT_LOCAL_AI_MODEL_URL, { redirect: 'follow' });
      if (!res.ok || !res.body) throw new Error(`모델 다운로드 실패 (HTTP ${res.status})`);
      const totalBytes = Number(res.headers.get('content-length') || 0);
      const ws = fs.createWriteStream(partPath);
      const reader = res.body.getReader();
      let downloaded = 0;
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            await new Promise<void>((resolve, reject) => ws.write(value, (e) => (e ? reject(e) : resolve())));
            downloaded += value.byteLength;
            const percent = totalBytes > 0 ? Math.min(99, Math.round((downloaded / totalBytes) * 100)) : 0;
            state.installProgress = { state: 'downloading', downloadedBytes: downloaded, totalBytes, percent, error: null };
          }
        }
        await new Promise<void>((resolve, reject) => ws.end((e?: Error | null) => (e ? reject(e) : resolve())));
      } catch (e) {
        ws.destroy();
        try { fs.unlinkSync(partPath); } catch {}
        throw e;
      }
      fs.renameSync(partPath, destPath);
      const stat = fs.statSync(destPath);
      state.installProgress = { state: 'ready', downloadedBytes: stat.size, totalBytes: stat.size, percent: 100, error: null };
      writeConfig(baseDir, { activeModel: DEFAULT_LOCAL_AI_MODEL_ID });
      return { name: DEFAULT_LOCAL_AI_MODEL_ID, sizeBytes: stat.size, sizeMb: Math.round(stat.size / (1024 * 1024)) };
    } catch (err) {
      state.installProgress = { state: 'error', downloadedBytes: 0, totalBytes: 0, percent: 0, error: (err as Error).message };
      throw err;
    } finally {
      state.installingPromise = null;
    }
  })();

  return state.installingPromise;
}
