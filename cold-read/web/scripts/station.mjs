/**
 * One command for demo day: starts the server, the web app and the ngrok
 * tunnel together, then prints the address to open. Ctrl+C stops all three.
 *
 *   cd cold-read/web && npm run station
 */
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const web = path.resolve(here, '..');
const server = path.resolve(web, '../server');
const children = [];

function start(name, cmd, args, cwd, quiet = false) {
  const child = spawn(cmd, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
  const print = (buf) => {
    if (quiet) return;
    for (const line of buf.toString().split('\n')) if (line.trim()) console.log(`[${name}] ${line}`);
  };
  child.stdout.on('data', print);
  child.stderr.on('data', print);
  child.on('exit', (code) => {
    console.log(`[${name}] stopped${code ? ` (exit ${code})` : ''}`);
    if (!stopping && name !== 'tunnel') shutdown(1);
  });
  child.on('error', (e) => console.log(`[${name}] could not start: ${e.message}`));
  children.push(child);
}

let stopping = false;
function shutdown(code = 0) {
  if (stopping) return;
  stopping = true;
  children.forEach((c) => c.kill('SIGTERM'));
  setTimeout(() => process.exit(code), 500);
}
process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

// "dev" restarts the server by itself when its code changes.
start('server', 'npm', ['run', 'dev'], server);
start('web', 'npx', ['vite'], web);
setTimeout(() => start('tunnel', 'ngrok', ['http', 'https://localhost:5173', '--log', 'stdout'], web, true), 2500);

// Wait for the tunnel, then print where to go.
const deadline = Date.now() + 30_000;
(async function poll() {
  try {
    const res = await fetch('http://127.0.0.1:4040/api/tunnels');
    const { tunnels } = await res.json();
    const t = tunnels.find((x) => x.public_url?.startsWith('https://'));
    if (t) {
      console.log('\n  Ready.');
      console.log(`  Station (this laptop): ${t.public_url}`);
      console.log('  Phone: click the phone icon on the station and scan the QR code.\n');
      return;
    }
  } catch {
    /* not up yet */
  }
  if (Date.now() < deadline) setTimeout(poll, 1000);
  else console.log('\n  The tunnel did not start. Station still works at https://localhost:5173 (phone pairing needs the tunnel).\n');
})();
