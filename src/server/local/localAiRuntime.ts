import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { loopbackFetch } from '@/server/outbound/loopbackFetch';
import {
  LOCAL_AI_LOOPBACK_HOST,
  getLlamaBinaryPath,
  getLocalAiEndpoint,
  getLocalAiPort,
  getModelsDir,
  listInstalledModels,
  readConfig,
  resolveLocalBaseDir,
  state,
  validateModelFileName,
  writeConfig,
  type LocalAiStatus,
} from './localAiCore';

export {
  DEFAULT_LOCAL_AI_MODEL_ID,
  LOCAL_AI_LOOPBACK_HOST,
  getLlamaBinaryPath,
  getLocalAiEndpoint,
  getLocalAiPort,
  getModelsDir,
  listInstalledModels,
  resolveLocalBaseDir,
  validateModelFileName,
} from './localAiCore';
export type { LocalAiInstallProgress, LocalAiStatus, LocalModelInfo } from './localAiCore';
export { getBundledModelPath, importLocalModel, installDefaultModel } from './localAiModels';

async function isHealthOk(): Promise<boolean> {
  try {
    const res = await loopbackFetch(`${getLocalAiEndpoint()}/health`, { signal: AbortSignal.timeout(1200) });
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
  const res = await loopbackFetch(`${getLocalAiEndpoint()}/v1/chat/completions`, {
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
