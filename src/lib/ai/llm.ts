import fsp from "node:fs/promises";
import path from "node:path";
import { getAiCacheDir } from "@/lib/cache/paths";

export interface LlmMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface LlmConfig {
  apiKey: string;
  baseUrl: string;
  model: string;
}

export interface LlmRequestOptions {
  timeoutMs?: number;
  maxRetries?: number;
  temperature?: number;
  maxTokens?: number;
}

export interface AiCacheEntry<T = string> {
  cacheKey: string;
  model: string;
  createdAt: string;
  value: T;
}

const DEFAULT_BASE_URL = "https://openrouter.ai/api/v1";
const DEFAULT_MODEL = "openai/gpt-4o-mini";
const DEFAULT_TIMEOUT_MS = 25_000;
const DEFAULT_MAX_RETRIES = 2;
const MAX_CONCURRENT_REQUESTS = 3;

/**
 * Simple in-process concurrency semaphore to cap simultaneous LLM requests.
 */
class ConcurrencyLimiter {
  private active = 0;
  private queue: Array<() => void> = [];

  constructor(private readonly maxConcurrent: number) {}

  async run<T>(task: () => Promise<T>): Promise<T> {
    if (this.active >= this.maxConcurrent) {
      await new Promise<void>((resolve) => {
        this.queue.push(resolve);
      });
    }
    this.active += 1;
    try {
      return await task();
    } finally {
      this.active -= 1;
      const next = this.queue.shift();
      if (next) next();
    }
  }
}

const llmLimiter = new ConcurrencyLimiter(MAX_CONCURRENT_REQUESTS);

/**
 * Reads LLM configuration from environment variables.
 */
export function getLlmConfig(): LlmConfig {
  const apiKey = (process.env.LLM_API_KEY ?? "").trim();
  const baseUrl = (process.env.LLM_BASE_URL ?? DEFAULT_BASE_URL)
    .trim()
    .replace(/\/+$/, "");
  const model = (process.env.LLM_MODEL ?? "").trim() || DEFAULT_MODEL;

  return { apiKey, baseUrl, model };
}

/**
 * Returns true when an API key is configured for live LLM requests.
 */
export function isLlmConfigured(): boolean {
  return getLlmConfig().apiKey.length > 0;
}

/**
 * Builds a filesystem-safe cache key combining target scope (commit or range) and model name.
 */
export function buildAiCacheKey(scopeKey: string, model: string): string {
  const raw = `${scopeKey}__${model}`;
  return raw.replace(/[^A-Za-z0-9_.-]/g, "_");
}

/**
 * Reads a cached AI response from `.cache/ai/`.
 */
export async function readAiCache<T = string>(
  scopeKey: string,
  model: string,
  cacheDir = getAiCacheDir()
): Promise<AiCacheEntry<T> | null> {
  const safeKey = buildAiCacheKey(scopeKey, model);
  try {
    const raw = await fsp.readFile(path.join(cacheDir, `${safeKey}.json`), "utf8");
    return JSON.parse(raw) as AiCacheEntry<T>;
  } catch {
    return null;
  }
}

/**
 * Persists an AI response to `.cache/ai/`.
 */
export async function writeAiCache<T = string>(
  scopeKey: string,
  model: string,
  value: T,
  cacheDir = getAiCacheDir()
): Promise<void> {
  const safeKey = buildAiCacheKey(scopeKey, model);
  try {
    await fsp.mkdir(cacheDir, { recursive: true });
    const entry: AiCacheEntry<T> = {
      cacheKey: safeKey,
      model,
      createdAt: new Date().toISOString(),
      value,
    };
    await fsp.writeFile(
      path.join(cacheDir, `${safeKey}.json`),
      JSON.stringify(entry, null, 2),
      "utf8"
    );
  } catch {
    // Best-effort AI disk cache; ignore write failures on read-only environments.
  }
}

function isRetryableStatus(status: number): boolean {
  return status === 429 || (status >= 500 && status <= 599);
}

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchWithRetry(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  maxRetries: number
): Promise<Response> {
  let lastError: unknown;

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(url, {
        ...init,
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (response.ok) {
        return response;
      }

      const bodyText = await response.text().catch(() => "");
      if (!isRetryableStatus(response.status) || attempt === maxRetries) {
        throw new Error(
          `LLM API error (${response.status}): ${bodyText || response.statusText}`
        );
      }
    } catch (err) {
      clearTimeout(timer);
      lastError = err;
      if (attempt === maxRetries) {
        throw err instanceof Error ? err : new Error(String(err));
      }
    }

    await sleep(300 * 2 ** attempt);
  }

  throw lastError instanceof Error ? lastError : new Error("LLM request failed");
}

function buildHeaders(apiKey: string): Record<string, string> {
  return {
    "Content-Type": "application/json",
    Authorization: `Bearer ${apiKey}`,
    "X-Title": "Git History Explorer",
  };
}

/**
 * Executes a non-streaming OpenAI/OpenRouter-compatible chat completion.
 */
export async function completeChat(
  messages: LlmMessage[],
  options: LlmRequestOptions = {}
): Promise<{ content: string; model: string }> {
  const config = getLlmConfig();
  if (!config.apiKey) {
    throw new Error("LLM_API_KEY is not configured.");
  }

  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxRetries = options.maxRetries ?? DEFAULT_MAX_RETRIES;

  return llmLimiter.run(async () => {
    const response = await fetchWithRetry(
      `${config.baseUrl}/chat/completions`,
      {
        method: "POST",
        headers: buildHeaders(config.apiKey),
        body: JSON.stringify({
          model: config.model,
          messages,
          temperature: options.temperature ?? 0.1,
          max_tokens: options.maxTokens ?? 900,
          stream: false,
        }),
      },
      timeoutMs,
      maxRetries
    );

    const payload = (await response.json()) as {
      model?: string;
      choices?: Array<{ message?: { content?: string } }>;
    };

    const content = payload.choices?.[0]?.message?.content?.trim() ?? "";
    if (!content) {
      throw new Error("LLM returned an empty response.");
    }

    return {
      content,
      model: payload.model ?? config.model,
    };
  });
}

/**
 * Executes a streaming OpenAI/OpenRouter-compatible chat completion,
 * invoking `onChunk` for each delta token and returning the full concatenated text.
 */
export async function streamChat(
  messages: LlmMessage[],
  onChunk: (delta: string) => void,
  options: LlmRequestOptions = {}
): Promise<{ content: string; model: string }> {
  const config = getLlmConfig();
  if (!config.apiKey) {
    throw new Error("LLM_API_KEY is not configured.");
  }

  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxRetries = options.maxRetries ?? DEFAULT_MAX_RETRIES;

  return llmLimiter.run(async () => {
    const response = await fetchWithRetry(
      `${config.baseUrl}/chat/completions`,
      {
        method: "POST",
        headers: buildHeaders(config.apiKey),
        body: JSON.stringify({
          model: config.model,
          messages,
          temperature: options.temperature ?? 0.1,
          max_tokens: options.maxTokens ?? 900,
          stream: true,
        }),
      },
      timeoutMs,
      maxRetries
    );

    if (!response.body) {
      throw new Error("LLM streaming response body is empty.");
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let fullContent = "";
    let resolvedModel = config.model;

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? "";

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith("data:")) continue;
        const dataStr = trimmed.slice(5).trim();
        if (dataStr === "[DONE]") continue;

        try {
          const parsed = JSON.parse(dataStr) as {
            model?: string;
            choices?: Array<{ delta?: { content?: string } }>;
          };
          if (parsed.model) resolvedModel = parsed.model;
          const delta = parsed.choices?.[0]?.delta?.content;
          if (delta) {
            fullContent += delta;
            onChunk(delta);
          }
        } catch {
          // Ignore malformed partial SSE frames.
        }
      }
    }

    return {
      content: fullContent.trim(),
      model: resolvedModel,
    };
  });
}
