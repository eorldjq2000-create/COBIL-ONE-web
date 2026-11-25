import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_LOCAL_AI_MODEL_ID,
  getModelsDir,
  resolveLocalBaseDir,
  state,
  validateModelFileName,
  writeConfig,
  type LocalModelInfo,
} from './localAiCore';

/** 설치기가 runtime 폴더를 {app}/runtime 으로 복사한다(ops/local-installer/cobil-one.iss:65). */
export function getBundledModelPath(baseDir = resolveLocalBaseDir()): string {
  return path.join(baseDir, 'runtime', 'models', DEFAULT_LOCAL_AI_MODEL_ID);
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

async function copyBundledModel(baseDir: string): Promise<LocalModelInfo> {
  const destDir = getModelsDir(baseDir);
  const destPath = path.join(destDir, DEFAULT_LOCAL_AI_MODEL_ID);
  try {
    if (!fs.existsSync(destPath)) {
      const bundled = getBundledModelPath(baseDir);
      if (!fs.existsSync(bundled)) {
        throw new Error('BUNDLED_MODEL_MISSING: 설치 파일에 포함된 기본 모델을 찾을 수 없습니다. 프로그램을 다시 설치해 주세요.');
      }
      state.installProgress = { state: 'downloading', downloadedBytes: 0, totalBytes: 0, percent: 0, error: null };
      fs.mkdirSync(destDir, { recursive: true });
      const partPath = `${destPath}.part`;
      await fs.promises.copyFile(bundled, partPath);
      fs.renameSync(partPath, destPath);
    }
    const stat = fs.statSync(destPath);
    state.installProgress = { state: 'ready', downloadedBytes: stat.size, totalBytes: stat.size, percent: 100, error: null };
    writeConfig(baseDir, { activeModel: DEFAULT_LOCAL_AI_MODEL_ID });
    return { name: DEFAULT_LOCAL_AI_MODEL_ID, sizeBytes: stat.size, sizeMb: Math.round(stat.size / (1024 * 1024)) };
  } catch (err) {
    state.installProgress = { state: 'error', downloadedBytes: 0, totalBytes: 0, percent: 0, error: (err as Error).message };
    throw err;
  }
}

export function installDefaultModel(baseDir = resolveLocalBaseDir()): Promise<LocalModelInfo> {
  if (state.installingPromise) return state.installingPromise;
  const job = copyBundledModel(baseDir).finally(() => {
    state.installingPromise = null;
  });
  state.installingPromise = job;
  return job;
}
