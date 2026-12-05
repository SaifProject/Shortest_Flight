import express from 'express';
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const PORT = Number(process.env.PORT || 3000);
const CPP_PORT = Number(process.env.AEROROUTE_CPP_PORT || 18080);
const ROOT_DIR = process.cwd();
const CPP_BIN = path.join(ROOT_DIR, 'build', 'aeroroute_server');
const FRONTEND_DIR = path.join(ROOT_DIR, 'route_visualizer');

let cppProcess: ChildProcess | null = null;

function ensureCppServerBuilt(): void {
  if (!fs.existsSync(CPP_BIN)) {
    execFileSync('make', ['web'], { cwd: ROOT_DIR, stdio: 'inherit' });
  }
}

function waitForCppHealth(retries = 25, delayMs = 150): Promise<void> {
  return new Promise((resolve, reject) => {
    let attempts = 0;
    const probe = () => {
      attempts += 1;
      const req = http.get(`http://127.0.0.1:${CPP_PORT}/api/health`, (res) => {
        let body = '';
        res.on('data', (chunk) => {
          body += chunk;
        });
        res.on('end', () => {
          if (res.statusCode === 200 && body.includes('AeroRoute C++ Backend')) {
            resolve();
          } else if (attempts < retries) {
            setTimeout(probe, delayMs);
          } else {
            reject(new Error(`C++ backend returned unexpected health response (${res.statusCode})`));
          }
        });
      });
      req.on('error', () => {
        if (attempts < retries) {
          setTimeout(probe, delayMs);
        } else {
          reject(new Error('C++ backend failed to respond in time'));
        }
      });
    };
    probe();
  });
}

async function startCppBackend(): Promise<void> {
  ensureCppServerBuilt();
  cppProcess = spawn(CPP_BIN, [String(CPP_PORT), 'data/airports.csv', 'route_visualizer'], {
    cwd: ROOT_DIR,
    stdio: 'inherit',
  });
  cppProcess.on('exit', (code) => {
    if (code !== null && code !== 0) {
      console.error(`C++ AeroRoute backend exited with code ${code}`);
    }
  });
  await waitForCppHealth();
}

function stopCppBackend(): void {
  if (cppProcess && !cppProcess.killed) {
    cppProcess.kill('SIGTERM');
    cppProcess = null;
  }
}

async function main(): Promise<void> {
  await startCppBackend();

  const app = express();

  // Proxy /api/* directly to the compiled C++ AeroRoute backend
  app.use('/api', (req, res) => {
    const targetUrl = `/api${req.url}`;
    const proxyReq = http.request(
      {
        hostname: '127.0.0.1',
        port: CPP_PORT,
        path: targetUrl,
        method: req.method,
        headers: {
          ...req.headers,
          host: `127.0.0.1:${CPP_PORT}`,
        },
      },
      (proxyRes) => {
        res.status(proxyRes.statusCode || 502);
        Object.entries(proxyRes.headers).forEach(([key, val]) => {
          if (val !== undefined) {
            res.setHeader(key, val);
          }
        });
        proxyRes.pipe(res);
      }
    );

    proxyReq.on('error', (err) => {
      res.status(502).json({
        error: `C++ backend unreachable: ${err.message}`,
        code: 'BACKEND_UNREACHABLE',
      });
    });

    req.pipe(proxyReq);
  });

  // Serve the pure HTML / CSS / Vanilla JS frontend
  app.use(express.static(FRONTEND_DIR));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(FRONTEND_DIR, 'index.html'));
  });

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`AeroRoute preview gateway listening on http://localhost:${PORT} (proxying API to C++ on :${CPP_PORT})`);
  });

  const shutdown = () => {
    stopCppBackend();
    server.close(() => process.exit(0));
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('Failed to start AeroRoute server:', err);
  stopCppBackend();
  process.exit(1);
});
