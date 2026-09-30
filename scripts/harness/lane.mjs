import { execFileSync } from 'child_process';
import path from 'path';

/**
 * 워크트리(레인) 여부를 판별한다.
 * git rev-parse --git-dir 와 --git-common-dir 결과를
 * cwd 기준 절대경로로 변환하여 비교한다.
 * 두 경로가 다르면 워크트리(레인)이므로 true를 반환한다.
 * git 실패 시 false를 반환하여 게이트를 그대로 수행한다.
 *
 * @param {string} [cwd=process.cwd()]
 * @returns {boolean}
 */
export function isWorktreeLane(cwd = process.cwd()) {
  try {
    const gitDirRaw = execFileSync('git', ['rev-parse', '--git-dir'], {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();

    const gitCommonDirRaw = execFileSync('git', ['rev-parse', '--git-common-dir'], {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();

    const gitDir = path.resolve(cwd, gitDirRaw);
    const gitCommonDir = path.resolve(cwd, gitCommonDirRaw);

    return gitDir !== gitCommonDir;
  } catch {
    return false;
  }
}
