import { spawn } from 'node:child_process';
import http from 'node:http';

console.log('Testing next dev --webpack startup...');
const child = spawn('cmd.exe', ['/c', 'npx', 'next', 'dev', '--webpack', '--hostname', '127.0.0.1', '--port', '3000'], {
  stdio: 'pipe',
});

child.stdout.on('data', (d) => process.stdout.write(d));
child.stderr.on('data', (d) => process.stderr.write(d));

const timer = setInterval(() => {
  http.get('http://127.0.0.1:3000/ko/login', (res) => {
    console.log('\nReceived HTTP response:', res.statusCode);
    clearInterval(timer);
    child.kill('SIGINT');
    process.exit(0);
  }).on('error', () => {
    process.stdout.write('.');
  });
}, 1000);

setTimeout(() => {
  console.log('\nTimeout reached');
  child.kill();
  process.exit(1);
}, 30000);
