import AsyncStorage from '@react-native-async-storage/async-storage';

// Local LLM bridge (OpenAI-compatible /chat/completions, e.g. Ollama qwen3:4b).
// All AI features degrade gracefully: without a configured, reachable endpoint
// the UI hides every AI entry point. Pure JS/TS, no native deps, OTA-friendly.

const AI_CONFIG_KEY = 'tripmates:ai-config:v1';

export const DEFAULT_AI_MODEL = 'qwen3:4b';

// qwen3 (and similar hybrid-reasoning models) served through Ollama can be
// forced to skip the <think> phase by pre-filling the assistant turn so the
// answer starts immediately. We open with a closing </think> tag (neutralises
// the template's forced <think>) and the first JSON brace. See impl notes.
export const JSON_PREFILL = '</think>\n\n{';

// Stop sequence paired with JSON_PREFILL: the model emits a second '</think>'
// once it finishes the JSON, so stopping there prevents a slow trailing ramble.
export const JSON_STOP = ['</think>'];

export type AiConfig = {
  baseUrl: string;
  model: string;
  apiKey?: string;
};

export type ChatRole = 'system' | 'user' | 'assistant';

export type ChatMessage = {
  role: ChatRole;
  content: string;
};

export type ChatOptions = {
  timeoutMs?: number;
  maxTokens?: number;
  temperature?: number;
  // Seed text placed in a trailing assistant turn; the model continues from it.
  // The returned text includes this prefill so JSON stays reconstructable.
  assistantPrefill?: string;
  // Stop sequences. For the JSON prefill trick, '</think>' cuts the model off
  // right after the JSON so it can't ramble into a second reasoning block.
  stop?: string[];
  signal?: AbortSignal;
};

export type ProbeResult = {
  ok: boolean;
  latencyMs: number;
  error?: string;
};

type ChatCompletionResponse = {
  choices?: Array<{
    message?: { content?: string | null; reasoning?: string | null };
  }>;
};

function normalizeBaseUrl(baseUrl: string): string {
  return baseUrl.trim().replace(/\/+$/, '');
}

export function isAiConfigUsable(config: AiConfig | null): config is AiConfig {
  return Boolean(config && config.baseUrl.trim() && config.model.trim());
}

export async function loadAiConfig(): Promise<AiConfig | null> {
  const stored = await AsyncStorage.getItem(AI_CONFIG_KEY);

  if (!stored) {
    return null;
  }

  try {
    const parsed = JSON.parse(stored) as Partial<AiConfig>;
    const baseUrl = typeof parsed.baseUrl === 'string' ? parsed.baseUrl : '';
    const model = typeof parsed.model === 'string' && parsed.model.length > 0 ? parsed.model : DEFAULT_AI_MODEL;
    const apiKey = typeof parsed.apiKey === 'string' && parsed.apiKey.length > 0 ? parsed.apiKey : undefined;

    if (!baseUrl) {
      return null;
    }

    return { baseUrl, model, apiKey };
  } catch {
    return null;
  }
}

export async function saveAiConfig(config: AiConfig): Promise<void> {
  const payload: AiConfig = {
    baseUrl: normalizeBaseUrl(config.baseUrl),
    model: config.model.trim() || DEFAULT_AI_MODEL,
    apiKey: config.apiKey?.trim() ? config.apiKey.trim() : undefined,
  };

  await AsyncStorage.setItem(AI_CONFIG_KEY, JSON.stringify(payload));
}

export async function clearAiConfig(): Promise<void> {
  await AsyncStorage.removeItem(AI_CONFIG_KEY);
}

function buildHeaders(config: AiConfig): Record<string, string> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };

  if (config.apiKey?.trim()) {
    headers.Authorization = `Bearer ${config.apiKey.trim()}`;
  }

  return headers;
}

// Remove <think>...</think> reasoning that some servers inline into content.
// OpenAI-compatible Ollama already splits reasoning into a separate field, so
// this is a defensive fallback plus cleanup of stray tags from the prefill.
export function stripThink(text: string): string {
  let out = text.replace(/<think>[\s\S]*?<\/think>/gi, '');
  // A dangling, never-closed reasoning block: drop everything from it onward.
  out = out.replace(/<think>[\s\S]*$/i, '');
  // Stray closing tags (e.g. from the assistant prefill seed).
  out = out.replace(/<\/think>/gi, '');
  return out.trim();
}

export async function chatCompletion(
  config: AiConfig,
  messages: ChatMessage[],
  opts: ChatOptions = {},
): Promise<string> {
  const timeoutMs = opts.timeoutMs ?? 20000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  if (opts.signal) {
    if (opts.signal.aborted) {
      controller.abort();
    } else {
      opts.signal.addEventListener('abort', () => controller.abort());
    }
  }

  const outgoing: ChatMessage[] = opts.assistantPrefill
    ? [...messages, { role: 'assistant', content: opts.assistantPrefill }]
    : messages;

  const body: Record<string, unknown> = {
    model: config.model,
    messages: outgoing,
    stream: false,
    temperature: opts.temperature ?? 0,
  };

  if (typeof opts.maxTokens === 'number') {
    body.max_tokens = opts.maxTokens;
  }

  if (opts.stop && opts.stop.length > 0) {
    body.stop = opts.stop;
  }

  try {
    const response = await fetch(`${normalizeBaseUrl(config.baseUrl)}/chat/completions`, {
      method: 'POST',
      headers: buildHeaders(config),
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(`AI 服务返回 ${response.status}`);
    }

    const data = (await response.json()) as ChatCompletionResponse;
    const raw = data.choices?.[0]?.message?.content ?? '';
    const cleaned = stripThink(raw);
    // Re-attach the prefill so callers can reconstruct the full JSON payload.
    return opts.assistantPrefill ? `${opts.assistantPrefill}${cleaned}` : cleaned;
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error('AI 请求超时');
    }

    throw error instanceof Error ? error : new Error('AI 请求失败');
  } finally {
    clearTimeout(timer);
  }
}

// Robustly pull the first JSON value out of a model response. Tolerates
// markdown code fences, leading prose, and trailing junk / duplicated objects.
export function extractJson<T>(text: string): T | null {
  if (!text) {
    return null;
  }

  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const source = fenced ? fenced[1] : text;

  const objectStart = source.indexOf('{');
  const arrayStart = source.indexOf('[');

  let start = -1;
  let open = '{';
  let close = '}';

  if (objectStart >= 0 && (arrayStart < 0 || objectStart < arrayStart)) {
    start = objectStart;
    open = '{';
    close = '}';
  } else if (arrayStart >= 0) {
    start = arrayStart;
    open = '[';
    close = ']';
  }

  if (start < 0) {
    return null;
  }

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = start; i < source.length; i += 1) {
    const ch = source[i];

    if (escaped) {
      escaped = false;
      continue;
    }

    if (ch === '\\') {
      escaped = true;
      continue;
    }

    if (ch === '"') {
      inString = !inString;
      continue;
    }

    if (inString) {
      continue;
    }

    if (ch === open) {
      depth += 1;
    } else if (ch === close) {
      depth -= 1;

      if (depth === 0) {
        const slice = source.slice(start, i + 1);

        try {
          return JSON.parse(slice) as T;
        } catch {
          return null;
        }
      }
    }
  }

  return null;
}

// Lightweight liveness check (GET {baseUrl}/models) used to decide whether to
// show AI entry points at all. Short timeout so the UI never stalls.
export async function probe(config: AiConfig, timeoutMs = 3000): Promise<ProbeResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const startedAt = Date.now();

  try {
    const response = await fetch(`${normalizeBaseUrl(config.baseUrl)}/models`, {
      method: 'GET',
      headers: buildHeaders(config),
      signal: controller.signal,
    });

    const latencyMs = Date.now() - startedAt;

    if (!response.ok) {
      return { ok: false, latencyMs, error: `HTTP ${response.status}` };
    }

    return { ok: true, latencyMs };
  } catch (error) {
    const latencyMs = Date.now() - startedAt;
    const message =
      error instanceof Error && error.name === 'AbortError'
        ? '连接超时'
        : error instanceof Error
          ? error.message
          : '无法连接';

    return { ok: false, latencyMs, error: message };
  } finally {
    clearTimeout(timer);
  }
}
