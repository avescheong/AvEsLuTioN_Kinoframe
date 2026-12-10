import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

interface StoredVideo {
  buffer: Buffer;
  mimeType: string;
  createdAt: number;
}

const MAX_STORED_VIDEOS = 16;
const videoStore = new Map<string, StoredVideo>();

function saveVideoToStore(buffer: Buffer, mimeType: string): string {
  const id = crypto.randomUUID();
  videoStore.set(id, { buffer, mimeType, createdAt: Date.now() });

  if (videoStore.size > MAX_STORED_VIDEOS) {
    let oldestKey: string | null = null;
    let oldestTime = Infinity;
    for (const [key, value] of videoStore.entries()) {
      if (value.createdAt < oldestTime) {
        oldestTime = value.createdAt;
        oldestKey = key;
      }
    }
    if (oldestKey) {
      videoStore.delete(oldestKey);
    }
  }

  return id;
}

function getGenAIClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Add a billing-enabled Gemini API key in Settings > Secrets to generate AI videos with gemini-omni-1.2-flash.'
    );
  }
  return new GoogleGenAI({ apiKey });
}

interface InputImagePayload {
  data: string;
  mimeType: string;
}

function stripDataUrlPrefix(data: string): string {
  const commaIdx = data.indexOf(',');
  if (data.startsWith('data:') && commaIdx !== -1) {
    return data.slice(commaIdx + 1);
  }
  return data;
}

function formatGeminiError(err: unknown): { status: number; message: string; code?: string } {
  const rawMessage = err instanceof Error ? err.message : String(err);
  const statusCandidate =
    typeof err === 'object' && err !== null && 'status' in err && typeof (err as { status?: unknown }).status === 'number'
      ? (err as { status: number }).status
      : undefined;

  if (
    statusCandidate === 403 ||
    /PERMISSION_DENIED|API_KEY_INVALID|API key not valid/i.test(rawMessage)
  ) {
    return {
      status: 403,
      code: 'PERMISSION_DENIED',
      message:
        'Access denied for gemini-omni-1.2-flash. Check or select a billing-enabled API key in Settings > Secrets.',
    };
  }

  if (
    statusCandidate === 429 ||
    /RESOURCE_EXHAUSTED|quota|billing|paid/i.test(rawMessage)
  ) {
    return {
      status: 429,
      code: 'RESOURCE_EXHAUSTED',
      message:
        'Quota exceeded or billing required for gemini-omni-1.2-flash. This model requires a paid API key in Settings > Secrets, or you can use Browser Motion for free local rendering.',
    };
  }

  if (statusCandidate === 400 || /INVALID_ARGUMENT/i.test(rawMessage)) {
    return {
      status: 400,
      code: 'INVALID_ARGUMENT',
      message: rawMessage || 'Invalid video generation request parameters.',
    };
  }

  if (statusCandidate === 404 || /NOT_FOUND/i.test(rawMessage)) {
    return {
      status: 404,
      code: 'NOT_FOUND',
      message:
        'The requested model or previous interaction was not found. Verify your API key access to gemini-omni-1.2-flash.',
    };
  }

  return {
    status: statusCandidate && statusCandidate >= 400 && statusCandidate < 600 ? statusCandidate : 500,
    message: rawMessage || 'Video generation failed unexpectedly.',
  };
}

interface ExtractedVideo {
  data?: string;
  uri?: string;
  mime_type?: string;
}

function extractVideoFromInteraction(interaction: Record<string, unknown>): ExtractedVideo | null {
  const direct = interaction.output_video as ExtractedVideo | null | undefined;
  if (direct && (direct.data || direct.uri)) {
    return direct;
  }

  const steps = Array.isArray(interaction.steps) ? interaction.steps : [];
  for (let i = steps.length - 1; i >= 0; i--) {
    const step = steps[i] as { type?: string; content?: Array<Record<string, unknown>> };
    if (step?.type === 'model_output' && Array.isArray(step.content)) {
      const videoPart = step.content.find((c) => c?.type === 'video');
      if (videoPart && (typeof videoPart.data === 'string' || typeof videoPart.uri === 'string')) {
        return {
          data: typeof videoPart.data === 'string' ? videoPart.data : undefined,
          uri: typeof videoPart.uri === 'string' ? videoPart.uri : undefined,
          mime_type: typeof videoPart.mime_type === 'string' ? videoPart.mime_type : 'video/mp4',
        };
      }
    }
  }

  return null;
}

async function resolveVideoBuffer(videoPart: ExtractedVideo): Promise<{ buffer: Buffer; mimeType: string }> {
  const mimeType = videoPart.mime_type || 'video/mp4';

  if (videoPart.data) {
    return {
      buffer: Buffer.from(videoPart.data, 'base64'),
      mimeType,
    };
  }

  if (videoPart.uri) {
    const apiKey = process.env.GEMINI_API_KEY?.trim() || '';
    const fetchUrl = videoPart.uri.includes('key=')
      ? videoPart.uri
      : `${videoPart.uri}${videoPart.uri.includes('?') ? '&' : '?'}key=${encodeURIComponent(apiKey)}`;

    const upstream = await fetch(fetchUrl, {
      headers: apiKey ? { 'x-goog-api-key': apiKey } : undefined,
    });

    if (!upstream.ok) {
      throw new Error(`Failed to fetch generated video artifact (${upstream.status}).`);
    }

    const arrayBuffer = await upstream.arrayBuffer();
    return {
      buffer: Buffer.from(arrayBuffer),
      mimeType: upstream.headers.get('content-type') || mimeType,
    };
  }

  throw new Error('Interaction completed without returning video data.');
}

const VALID_ASPECT_RATIOS = new Set(['16:9', '9:16']);
const VALID_RESOLUTIONS = new Set(['360p', '720p', '1080p', '4k']);
const VALID_DURATIONS = new Set([
  '3s', '4s', '5s', '6s', '7s', '8s', '9s', '10s', '11s', '12s', '13s', '14s', '15s',
]);

async function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });
  app.use(express.json({ limit: '50mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.post('/api/video/generate', async (req: Request, res: Response) => {
    try {
      const {
        prompt,
        images,
        aspectRatio = '16:9',
        duration = '10s',
        resolution = '720p',
      } = req.body as {
        prompt?: string;
        images?: InputImagePayload[];
        aspectRatio?: string;
        duration?: string;
        resolution?: string;
      };

      const cleanPrompt = typeof prompt === 'string' ? prompt.trim() : '';
      const validImages = Array.isArray(images)
        ? images.filter((img) => img && typeof img.data === 'string' && img.data.length > 0).slice(0, 6)
        : [];

      if (validImages.length === 0 && !cleanPrompt) {
        res.status(400).json({ error: 'Provide at least one image or a motion prompt.' });
        return;
      }

      if (!VALID_ASPECT_RATIOS.has(aspectRatio)) {
        res.status(400).json({ error: 'Aspect ratio must be 16:9 or 9:16.' });
        return;
      }

      const safeDuration = VALID_DURATIONS.has(duration) ? duration : '10s';
      const safeResolution = VALID_RESOLUTIONS.has(resolution) ? resolution : '720p';

      const ai = getGenAIClient();

      const inputParts: Array<Record<string, unknown>> = [];
      for (const img of validImages) {
        inputParts.push({
          type: 'image',
          mime_type: img.mimeType || 'image/jpeg',
          data: stripDataUrlPrefix(img.data),
        });
      }

      inputParts.push({
        type: 'text',
        text:
          cleanPrompt ||
          'Bring this scene to life with subtle, cinematic camera movement, atmospheric motion, and natural lighting.',
      });

      const interaction = await ai.interactions.create(
        {
          model: 'gemini-omni-1.2-flash',
          input: inputParts as never,
          background: false,
          store: true,
          stream: false,
          response_format: {
            type: 'video',
            aspect_ratio: aspectRatio as '16:9' | '9:16',
            duration: safeDuration,
            resolution: safeResolution,
          } as never,
        },
        { timeout: 300000 }
      );

      const videoPart = extractVideoFromInteraction(interaction as unknown as Record<string, unknown>);
      if (!videoPart) {
        res.status(502).json({
          error: 'gemini-omni-1.2-flash returned a response without video output.',
        });
        return;
      }

      const { buffer, mimeType } = await resolveVideoBuffer(videoPart);
      const clipId = saveVideoToStore(buffer, mimeType);

      res.json({
        clipId,
        interactionId: interaction.id,
        videoUrl: `/api/video/file/${clipId}`,
        mimeType,
        aspectRatio,
        duration: safeDuration,
        resolution: safeResolution,
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message, code: formatted.code });
    }
  });

  app.post('/api/video/edit', async (req: Request, res: Response) => {
    try {
      const { previousInteractionId, prompt, aspectRatio = '16:9' } = req.body as {
        previousInteractionId?: string;
        prompt?: string;
        aspectRatio?: string;
      };

      if (!previousInteractionId || !prompt?.trim()) {
        res.status(400).json({ error: 'previousInteractionId and an edit instruction are required.' });
        return;
      }

      const ai = getGenAIClient();
      const interaction = await ai.interactions.create(
        {
          model: 'gemini-omni-1.2-flash',
          previous_interaction_id: previousInteractionId,
          input: prompt.trim(),
          background: false,
          store: true,
          stream: false,
          response_format: {
            type: 'video',
            aspect_ratio: VALID_ASPECT_RATIOS.has(aspectRatio) ? aspectRatio : '16:9',
          } as never,
        },
        { timeout: 300000 }
      );

      const videoPart = extractVideoFromInteraction(interaction as unknown as Record<string, unknown>);
      if (!videoPart) {
        res.status(502).json({ error: 'No video returned from edit interaction.' });
        return;
      }

      const { buffer, mimeType } = await resolveVideoBuffer(videoPart);
      const clipId = saveVideoToStore(buffer, mimeType);

      res.json({
        clipId,
        interactionId: interaction.id,
        videoUrl: `/api/video/file/${clipId}`,
        mimeType,
        aspectRatio,
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message, code: formatted.code });
    }
  });

  app.post('/api/video/extend', async (req: Request, res: Response) => {
    try {
      const {
        previousInteractionId,
        prompt,
        duration = '5s',
        aspectRatio = '16:9',
      } = req.body as {
        previousInteractionId?: string;
        prompt?: string;
        duration?: string;
        aspectRatio?: string;
      };

      if (!previousInteractionId) {
        res.status(400).json({ error: 'previousInteractionId is required to extend a clip.' });
        return;
      }

      const safeDuration = VALID_DURATIONS.has(duration) ? duration : '5s';
      const ai = getGenAIClient();

      const interaction = await ai.interactions.create(
        {
          model: 'gemini-omni-1.2-flash',
          previous_interaction_id: previousInteractionId,
          input:
            prompt?.trim() ||
            'Continue the scene smoothly, keeping the character, lighting, and camera motion consistent.',
          background: false,
          store: true,
          stream: false,
          response_format: {
            type: 'video',
            duration: safeDuration,
            aspect_ratio: VALID_ASPECT_RATIOS.has(aspectRatio) ? aspectRatio : '16:9',
          } as never,
        },
        { timeout: 300000 }
      );

      const videoPart = extractVideoFromInteraction(interaction as unknown as Record<string, unknown>);
      if (!videoPart) {
        res.status(502).json({ error: 'No video returned from extend interaction.' });
        return;
      }

      const { buffer, mimeType } = await resolveVideoBuffer(videoPart);
      const clipId = saveVideoToStore(buffer, mimeType);

      res.json({
        clipId,
        interactionId: interaction.id,
        videoUrl: `/api/video/file/${clipId}`,
        mimeType,
        duration: safeDuration,
        aspectRatio,
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message, code: formatted.code });
    }
  });

  app.get('/api/video/file/:id', (req: Request, res: Response) => {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const item = videoStore.get(id);
    if (!item) {
      res.status(404).json({ error: 'Video clip not found or expired.' });
      return;
    }

    const total = item.buffer.length;
    const range = req.headers.range;

    if (range) {
      const match = /bytes=(\d+)-(\d*)/.exec(range);
      if (match) {
        const start = Number(match[1]);
        const end = match[2] ? Math.min(Number(match[2]), total - 1) : total - 1;
        if (start >= total || start > end) {
          res.status(416).setHeader('Content-Range', `bytes */${total}`).end();
          return;
        }
        const chunk = item.buffer.subarray(start, end + 1);
        res.writeHead(206, {
          'Content-Range': `bytes ${start}-${end}/${total}`,
          'Accept-Ranges': 'bytes',
          'Content-Length': chunk.length,
          'Content-Type': item.mimeType,
        });
        res.end(chunk);
        return;
      }
    }

    res.writeHead(200, {
      'Content-Length': total,
      'Accept-Ranges': 'bytes',
      'Content-Type': item.mimeType,
      'Cache-Control': 'private, max-age=3600',
    });
    res.end(item.buffer);
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    const publicDir = path.resolve(__dirname, 'public');
    if (fs.existsSync(publicDir)) {
      app.use(express.static(publicDir, { maxAge: '7d' }));
    }
    app.use(
      '/assets',
      express.static(path.join(distDir, 'assets'), {
        maxAge: '1y',
        immutable: true,
      })
    );
    app.use(express.static(distDir, { maxAge: '1h' }));
    app.get('/{*splat}', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Kinoframe studio listening on http://0.0.0.0:${PORT}`);
  });
}

createApp().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
