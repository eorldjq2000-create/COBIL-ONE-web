import { spawn, execSync } from 'node:child_process';
import path from 'node:path';
import process from 'node:process';

export async function withNextStart(fn, { port = 3117, timeoutMs = 90000 } = {}) {
  const nextBin = path.resolve('node_modules/next/dist/bin/next');
  const child = spawn(process.execPath, [nextBin, 'start', '-p', String(port)], {
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1' },
    shell: false,
  });

  const recentLines = [];
  function addOutput(chunk) {
    const text = chunk.toString('utf-8');
    const lines = text.split(/\r?\n/);
    for (const line of lines) {
      if (line.trim()) {
        recentLines.push(line);
        if (recentLines.length > 50) {
          recentLines.shift();
        }
      }
    }
  }

  child.stdout.on('data', addOutput);
  child.stderr.on('data', addOutput);

  let hasExited = false;
  let exitCode = null;
  child.on('exit', (code) => {
    hasExited = true;
    exitCode = code;
  });

  const baseUrl = `http://127.0.0.1:${port}`;
  const startTime = Date.now();

  try {
    let ready = false;
    while (!ready) {
      if (hasExited) {
        throw new Error(`Next.js server exited prematurely with code ${exitCode}`);
      }
      if (Date.now() - startTime > timeoutMs) {
        throw new Error(`Timeout waiting for Next.js server on ${baseUrl} after ${timeoutMs}ms`);
      }
      try {
        const res = await fetch(`${baseUrl}/robots.txt`, { method: 'GET' });
        if (res.status === 200) {
          ready = true;
          break;
        }
      } catch {
        // server not ready yet
      }
      await new Promise((resolve) => setTimeout(resolve, 500));
    }

    return await fn(baseUrl);
  } catch (err) {
    console.error('[sec5-server] Failure. Last 20 lines of server output:');
    console.error(recentLines.slice(-20).join('\n'));
    throw err;
  } finally {
    if (!hasExited && child.pid) {
      if (process.platform === 'win32') {
        try {
          execSync(`taskkill /pid ${child.pid} /T /F`, { stdio: 'ignore' });
        } catch {
          // Process already ended
        }
      } else {
        child.kill('SIGTERM');
        await new Promise((resolve) => setTimeout(resolve, 3000));
        if (!hasExited) {
          child.kill('SIGKILL');
        }
      }
    }
  }
}
