import { readFileSync, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import type { LevelData } from './src/core/types';
import {
  deleteStage,
  sortStagesById,
  upsertStage,
  validateLevelData,
} from './src/levels/stageStore';

function readJsonBody(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolvePromise, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf-8');
        resolvePromise(raw ? JSON.parse(raw) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(body));
}

function devStageApiPlugin(): Plugin {
  const stagesFilePath = resolve(__dirname, 'src/levels/stages.json');

  const readStages = (): LevelData[] => {
    const raw = readFileSync(stagesFilePath, 'utf-8');
    return JSON.parse(raw) as LevelData[];
  };

  const writeStages = (stages: LevelData[]): void => {
    writeFileSync(stagesFilePath, JSON.stringify(stages, null, 2) + '\n', 'utf-8');
  };

  return {
    name: 'dev-stage-api',
    apply: 'serve', // Dev server ONLY — never included in production build
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (!req.url || !req.url.startsWith('/__dev/stages')) {
          next();
          return;
        }

        const urlPath = req.url.split('?')[0];

        try {
          if (req.method === 'GET' && urlPath === '/__dev/stages') {
            sendJson(res, 200, { stages: sortStagesById(readStages()) });
            return;
          }

          if (req.method === 'POST' && urlPath === '/__dev/stages/upsert') {
            const body = (await readJsonBody(req)) as {
              level?: unknown;
              targetId?: string | null;
            };
            if (!validateLevelData(body.level)) {
              sendJson(res, 400, { error: 'ステージデータの形式が不正です。' });
              return;
            }
            const result = upsertStage(readStages(), body.level, body.targetId);
            writeStages(result.stages);
            sendJson(res, 200, result);
            return;
          }

          if (req.method === 'POST' && urlPath === '/__dev/stages/delete') {
            const body = (await readJsonBody(req)) as { id?: string };
            if (!body.id) {
              sendJson(res, 400, { error: '削除するステージ ID を指定してください。' });
              return;
            }
            const stages = deleteStage(readStages(), body.id);
            writeStages(stages);
            sendJson(res, 200, { deleted: true, stages });
            return;
          }

          sendJson(res, 404, { error: 'Unknown dev stage endpoint' });
        } catch (err) {
          sendJson(res, 400, {
            error: err instanceof Error ? err.message : '保存処理でエラーが発生しました。',
          });
        }
      });
    },
  };
}

export default defineConfig({
  // Use relative paths so GitHub Pages works under any repository name
  base: './',
  plugins: [devStageApiPlugin()],
  build: {
    // Only bundle index.html for production (keep editor.html dev-only)
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
      },
    },
  },
  worker: {
    format: 'es',
  },
});
