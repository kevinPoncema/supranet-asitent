import { spawn } from 'node:child_process';

const children = [
  spawn('npm', ['--prefix', 'backend', 'run', 'dev'], { stdio: 'inherit' }),
  spawn('npm', ['--prefix', 'frontend', 'run', 'dev'], { stdio: 'inherit' }),
];

let exiting = false;

function shutdown(signal) {
  if (exiting) return;
  exiting = true;
  for (const child of children) {
    if (!child.killed) {
      child.kill(signal);
    }
  }
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

for (const child of children) {
  child.on('exit', (code) => {
    if (!exiting && code && code !== 0) {
      shutdown('SIGTERM');
      process.exitCode = code;
    }
  });
}
