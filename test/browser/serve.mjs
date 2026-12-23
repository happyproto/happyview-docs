// Serves dist/ with `astro preview` for the browser checks. --ignore-lock keeps
// the server in the foreground, so killing it stops it.
import { spawn } from 'node:child_process';

export const port = Number(process.env.TEST_PORT ?? 4399);
export const base = `http://localhost:${port}`;

export async function serve() {
  const server = spawn('node_modules/.bin/astro', ['preview', '--port', String(port), '--ignore-lock'], {
    stdio: 'ignore',
  });
  for (let i = 0; ; i++) {
    const up = await fetch(base).then((res) => res.ok, () => false);
    if (up) break;
    if (i === 60) {
      server.kill();
      throw new Error('the preview server did not start');
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  const stop = () => server.kill();
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGALRM']) {
    process.once(signal, () => {
      stop();
      process.exit(1);
    });
  }
  return stop;
}
