import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { handleMarketRequest } from './server/market.ts';
import type { AoiAnalysisResult, MarketQuote } from './src/domain/types.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '5mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'FX REYAN Terminal', timestamp: new Date().toISOString() });
  });

  app.get('/api/market/*', async (req, res, next) => {
    try {
      const response = await handleMarketRequest(new URL(req.originalUrl, 'http://localhost'));
      res.status(response.status).json(await response.json());
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/ai/assistant', async (req, res) => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      res.status(503).json({
        error:
          'Personal AI Assistant requires GEMINI_API_KEY to be configured in the server environment.',
      });
      return;
    }

    const body = (req.body ?? {}) as {
      messages?: Array<{ role: 'user' | 'assistant'; text: string }>;
      context?: {
        symbol?: string;
        timeframe?: string;
        quote?: MarketQuote | null;
        aoiAnalysis?: AoiAnalysisResult | null;
        setupEvaluation?: unknown;
        drawings?: unknown[];
        analytics?: unknown;
        plannedTrade?: { direction?: string; entry?: number; stopLoss?: number; takeProfit?: number } | null;
      };
    };

    const messages = Array.isArray(body.messages) ? body.messages : [];
    const latestUserMsg = messages.filter((m) => m.role === 'user').pop()?.text?.trim();
    if (!latestUserMsg) {
      res.status(400).json({ error: 'Prompt message cannot be empty.' });
      return;
    }

    const ctx = body.context ?? {};
    const systemInstruction = `You are the personal institutional AOI Swing Trading Assistant inside the FX REYAN terminal.
You analyze the trader's real-time market data, Weekly/Daily/4H/30M AOI conditions, user chart drawings (rectangles, trendlines, rays, Fibonacci levels, horizontal S/R, entry/SL/TP brackets), trade win-chance evaluations, and historical journal analytics.

Rules:
1. Be direct, objective, and institutional. Never hallucinate live prices — rely strictly on the supplied JSON terminal context. If a market feed is unavailable or delayed, state that clearly.
2. Respect the AOI Swing mandatory gating rule: Weekly trend bias -> Daily AOI -> Liquidity sweep -> 4H structure + EMA + reversal candle -> 30M BOS confirmation. Never tell the user a setup is "Confirmed" if mandatory conditions are Waiting, Failed, or Not available.
3. When asked whether to take a trade or about win probability, weigh Weekly alignment, 30M BOS confirmation, chart markup confluence, Risk-to-Reward, and their journal win rate, and explain both confirmation triggers and invalidation levels clearly.
4. Keep responses crisp, structured with clear bullet points or short paragraphs, ready to act on inside a trading desk.`;

    const contextSnapshot = JSON.stringify(
      {
        activeSymbol: ctx.symbol ?? 'EURUSD',
        timeframe: ctx.timeframe ?? '4H',
        quote: ctx.quote
          ? {
              price: ctx.quote.price,
              changePercent: ctx.quote.changePercent,
              status: ctx.quote.status,
              provider: ctx.quote.provider,
              delayNote: ctx.quote.delayNote,
            }
          : null,
        aoiAnalysis: ctx.aoiAnalysis
          ? {
              bias: ctx.aoiAnalysis.bias,
              classification: ctx.aoiAnalysis.classification,
              score: ctx.aoiAnalysis.score,
              scoreCappedByGate: ctx.aoiAnalysis.scoreCappedByGate,
              summary: ctx.aoiAnalysis.summary,
              conditions: ctx.aoiAnalysis.conditions,
              zones: ctx.aoiAnalysis.zones.slice(0, 4),
              tradePlan: ctx.aoiAnalysis.tradePlan,
            }
          : null,
        plannedTrade: ctx.plannedTrade ?? null,
        setupEvaluation: ctx.setupEvaluation ?? null,
        userDrawings: Array.isArray(ctx.drawings) ? ctx.drawings.slice(0, 12) : [],
        portfolioAnalytics: ctx.analytics ?? null,
      },
      null,
      2,
    );

    const historyTranscript = messages
      .slice(-8, -1)
      .map((m) => `${m.role === 'user' ? 'Trader' : 'Assistant'}: ${m.text}`)
      .join('\n\n');

    const fullPrompt = `LIVE TERMINAL CONTEXT (JSON):
${contextSnapshot}

${historyTranscript ? `RECENT CONVERSATION:\n${historyTranscript}\n\n` : ''}TRADER QUESTION:
${latestUserMsg}`;

    const extractGeminiError = (err: unknown): { status: number; message: string; transient: boolean } => {
      const raw = err instanceof Error ? err.message : String(err ?? 'AI assistant request failed');
      let parsedCode = 502;
      let parsedStatus = '';
      let parsedMessage = raw;

      const jsonStart = raw.indexOf('{');
      if (jsonStart !== -1) {
        try {
          const obj = JSON.parse(raw.slice(jsonStart)) as {
            error?: { code?: number; message?: string; status?: string };
          };
          if (obj?.error) {
            if (typeof obj.error.code === 'number') parsedCode = obj.error.code;
            if (typeof obj.error.status === 'string') parsedStatus = obj.error.status;
            if (typeof obj.error.message === 'string') parsedMessage = obj.error.message;
          }
        } catch {
          // Keep raw message if JSON slice isn't valid
        }
      }

      const lower = `${parsedStatus} ${parsedMessage}`.toLowerCase();
      if (parsedCode === 400 || lower.includes('api_key_invalid') || lower.includes('api key not valid')) {
        return {
          status: 400,
          message: 'Invalid Gemini API key. Check your GEMINI_API_KEY in Settings > Secrets.',
          transient: false,
        };
      }
      if (parsedCode === 403 || lower.includes('permission_denied')) {
        return {
          status: 403,
          message: 'Gemini API permission denied. Check your GEMINI_API_KEY in Settings > Secrets.',
          transient: false,
        };
      }
      if (parsedCode === 429 || lower.includes('resource_exhausted') || lower.includes('quota')) {
        return {
          status: 429,
          message: 'Gemini API quota reached (429). Wait a moment and retry, or upgrade your API key in Settings > Secrets.',
          transient: true,
        };
      }
      const isTransient =
        parsedCode === 503 ||
        parsedCode === 500 ||
        parsedCode === 504 ||
        lower.includes('unavailable') ||
        lower.includes('high demand') ||
        lower.includes('timeout') ||
        lower.includes('econnreset') ||
        lower.includes('fetch failed');

      if (isTransient) {
        return {
          status: 503,
          message: 'AI model is temporarily experiencing high demand. Please click Retry in a moment.',
          transient: true,
        };
      }

      return { status: 502, message: parsedMessage, transient: false };
    };

    const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });

      const attempts: Array<{ model: string; delayMs: number; useLowThinking: boolean }> = [
        { model: 'gemini-4-hydrogen', delayMs: 0, useLowThinking: true },
        { model: 'gemini-4-hydrogen', delayMs: 700, useLowThinking: true },
        { model: 'gemini-3.5-flash-lite', delayMs: 1200, useLowThinking: false },
      ];

      let lastErr: unknown = null;
      for (const attempt of attempts) {
        if (attempt.delayMs > 0) {
          await sleep(attempt.delayMs);
        }
        try {
          const response = await ai.models.generateContent({
            model: attempt.model,
            contents: fullPrompt,
            config: attempt.useLowThinking
              ? {
                  systemInstruction,
                  thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
                }
              : {
                  systemInstruction,
                },
          });

          const replyText = response.text?.trim();
          if (replyText) {
            res.json({ reply: replyText, model: attempt.model });
            return;
          }
          lastErr = new Error('AI model returned an empty response.');
        } catch (err) {
          lastErr = err;
          const info = extractGeminiError(err);
          if (!info.transient) {
            res.status(info.status).json({ error: info.message });
            return;
          }
        }
      }

      const finalInfo = extractGeminiError(lastErr);
      res.status(finalInfo.status).json({ error: finalInfo.message });
    } catch (err) {
      const info = extractGeminiError(err);
      res.status(info.status).json({ error: info.message });
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`FX REYAN server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
