import type { AppSettings } from '../types';
import { getApiBaseUrl, getStoredToken } from './api';

export type AIProviderId = AppSettings['aiProvider'];

export interface ModelPreset {
  id: string;
  label: string;
  note: string;
}

export interface ProviderMeta {
  id: Exclude<AIProviderId, 'local'>;
  name: string;
  shortName: string;
  defaultModel: string;
  baseUrl?: string;
  requiresKey: boolean;
  keyUrl?: string;
  keyPlaceholder: string;
  presets: ModelPreset[];
  note: string;
}

export const AI_PROVIDER_META: Record<Exclude<AIProviderId, 'local'>, ProviderMeta> = {
  gemini: {
    id: 'gemini',
    name: 'Google Gemini API (Free Tier)',
    shortName: 'Gemini',
    defaultModel: 'gemini-3.8-flash',
    requiresKey: true,
    keyUrl: 'https://aistudio.google.com/apikey',
    keyPlaceholder: 'Paste your Google AI Studio API key...',
    presets: [
      { id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash', note: 'Fast, accurate, recommended' },
      { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite', note: 'Fastest & highest free quota' },
      { id: 'gemini-3.1-pro-preview', label: 'Gemini 3.1 Pro (Preview)', note: 'Deepest reasoning' },
      { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash', note: 'Alias → 3.5 Flash-Lite' },
      { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro', note: 'Alias → 3.8 Flash' },
    ],
    note: 'Free tier (no credit card). Antigravity’s internal "Gemini Helium" name is not a public REST API model ID — use gemini-3.8-flash or gemini-3.5-flash-lite.',
  },
  groq: {
    id: 'groq',
    name: 'Groq API (Free Tier — Ultra-Fast)',
    shortName: 'Groq',
    defaultModel: 'openai/gpt-oss-120b',
    baseUrl: 'https://api.groq.com/openai/v1',
    requiresKey: true,
    keyUrl: 'https://console.groq.com/keys',
    keyPlaceholder: 'Paste your gsk_... Groq API key...',
    presets: [
      { id: 'openai/gpt-oss-120b', label: 'GPT-OSS 120B', note: 'Best reasoning on Groq free tier' },
      { id: 'openai/gpt-oss-20b', label: 'GPT-OSS 20B', note: 'Fastest & lighter token usage' },
      { id: 'qwen/qwen3.8-27b', label: 'Qwen 3.8 27B', note: 'Strong logic & structured JSON' },
    ],
    note: 'Free tier (no credit card). Very fast inference; tight tokens-per-minute cap on huge PDFs.',
  },
  openrouter: {
    id: 'openrouter',
    name: 'OpenRouter API (Free :free Models)',
    shortName: 'OpenRouter',
    defaultModel: 'openrouter/free',
    baseUrl: 'https://openrouter.ai/api/v1',
    requiresKey: true,
    keyUrl: 'https://openrouter.ai/keys',
    keyPlaceholder: 'Paste your sk-or-... OpenRouter API key...',
    presets: [
      { id: 'openrouter/free', label: 'Auto Free Router', note: 'Routes to best live :free model automatically' },
      { id: 'z-ai/glm-5.3:free', label: 'GLM 5.3 (:free)', note: 'High-context reasoning' },
      { id: 'nvidia/nemotron-3.5-lightning:free', label: 'Nemotron 3.5 Lightning (:free)', note: 'Fast lightweight JSON' },
      { id: 'prime-intellect/intellect-4:free', label: 'Intellect 4 (:free)', note: 'General logic & QA' },
    ],
    note: 'Free tier (no credit card): 20 RPM, 50 req/day (1,000/day after adding $10 credit). Model availability rotates.',
  },
  openai: {
    id: 'openai',
    name: 'OpenAI API',
    shortName: 'OpenAI',
    defaultModel: 'gpt-4o-mini',
    baseUrl: 'https://api.openai.com/v1',
    requiresKey: true,
    keyUrl: 'https://platform.openai.com/api-keys',
    keyPlaceholder: 'Paste your sk-... OpenAI API key...',
    presets: [
      { id: 'gpt-4o-mini', label: 'GPT-4o mini', note: 'Fast & affordable' },
      { id: 'gpt-4.1-mini', label: 'GPT-4.1 mini', note: 'Strong structured output' },
    ],
    note: 'Requires OpenAI API billing balance.',
  },
  custom: {
    id: 'custom',
    name: 'Custom / FreeLLMAPI (OpenAI-Compatible)',
    shortName: 'Custom AI',
    defaultModel: 'auto',
    baseUrl: 'http://localhost:3002/v1',
    requiresKey: false,
    keyPlaceholder: 'Optional API key (leave blank if keyless)...',
    presets: [
      { id: 'auto', label: 'auto (FreeLLMAPI router)', note: 'Automatic failover across your free keys' },
      { id: 'gemini-3.8-flash', label: 'gemini-3.8-flash', note: 'Via local proxy' },
      { id: 'openai/gpt-oss-120b', label: 'openai/gpt-oss-120b', note: 'Via local proxy' },
    ],
    note: 'Connect any self-hosted OpenAI-compatible router like FreeLLMAPI (open-source GitHub: tashfeenahmed/freellmapi), Ollama, or LM Studio. Note: RecallIQ uses port 3001, so run FreeLLMAPI on another port (e.g. http://localhost:3002/v1).',
  },
};

export function isAIConfigured(settings: AppSettings): boolean {
  if (settings.aiProvider === 'local') return false;
  const meta = AI_PROVIDER_META[settings.aiProvider];
  if (!meta) return false;
  if (settings.aiProvider === 'custom') {
    return Boolean((settings.aiBaseUrl || '').trim());
  }
  return Boolean(settings.aiApiKey.trim());
}

export function getActiveProviderLabel(settings: AppSettings): string {
  if (settings.aiProvider === 'local') return 'Local Engine';
  return AI_PROVIDER_META[settings.aiProvider]?.shortName ?? 'AI';
}

function normalizeOpenAIEndpoint(baseUrl: string): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, '');
  if (/\/chat\/completions$/i.test(trimmed)) return trimmed;
  if (/\/v1$/i.test(trimmed)) return `${trimmed}/chat/completions`;
  return `${trimmed}/v1/chat/completions`;
}

export interface AICallResult {
  text: string | null;
  error?: string;
}

export async function callConfiguredAI(
  prompt: string,
  settings: AppSettings,
  options?: { jsonObject?: boolean; temperature?: number }
): Promise<AICallResult> {
  if (settings.aiProvider === 'local') {
    return { text: null, error: 'Select an AI provider in Settings → AI Integration first.' };
  }

  const meta = AI_PROVIDER_META[settings.aiProvider];
  const apiKey = settings.aiApiKey.trim();
  const model = (settings.aiModel || meta.defaultModel).trim();
  const temperature = options?.temperature ?? 0.25;

  if (meta.requiresKey && !apiKey) {
    return {
      text: null,
      error: `Add your ${meta.shortName} API key in Settings → AI Integration (stored strictly on this device).`,
    };
  }

  try {
    if (settings.aiProvider === 'gemini') {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature,
          },
        }),
      });
      if (!res.ok) {
        const body = await res.text().catch(() => '');
        return { text: null, error: `Gemini HTTP ${res.status}: ${body.slice(0, 140)}` };
      }
      const data = await res.json();
      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
      return text ? { text } : { text: null, error: 'Gemini returned an empty response.' };
    }

    // OpenAI-compatible path: Groq, OpenRouter, OpenAI, Custom / FreeLLMAPI
    const rawBase =
      settings.aiProvider === 'custom'
        ? (settings.aiBaseUrl || meta.baseUrl || '').trim()
        : (meta.baseUrl || '').trim();
    if (!rawBase) {
      return {
        text: null,
        error: 'Enter your Custom / FreeLLMAPI Base URL in Settings (e.g. http://localhost:3002/v1).',
      };
    }

    const endpoint = normalizeOpenAIEndpoint(rawBase);
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
    if (settings.aiProvider === 'openrouter') {
      headers['X-Title'] = 'RecallIQ';
    }

    const payload: Record<string, unknown> = {
      model,
      messages: [{ role: 'user', content: prompt }],
      temperature,
    };
    if (options?.jsonObject && settings.aiProvider !== 'openrouter') {
      payload.response_format = { type: 'json_object' };
    }

    // Helper: route through RecallIQ's same-origin backend proxy (avoids browser CORS errors
    // on local FreeLLMAPI / Ollama / LM Studio and gives clear ECONNREFUSED diagnostics!)
    const tryViaLocalProxy = async (): Promise<AICallResult | null> => {
      if (typeof window === 'undefined') return null;
      const token = getStoredToken();
      if (!token) return null;
      try {
        const proxyRes = await fetch(`${getApiBaseUrl()}/api/ai/proxy`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ endpoint, apiKey, payload }),
        });
        const bodyText = await proxyRes.text();
        if (!proxyRes.ok) {
          let errMsg = `${meta.shortName} HTTP ${proxyRes.status}: ${bodyText.slice(0, 180)}`;
          try {
            const parsedErr = JSON.parse(bodyText) as { error?: string };
            if (parsedErr?.error) errMsg = parsedErr.error;
          } catch {
            // keep raw
          }
          return { text: null, error: errMsg };
        }
        const data = JSON.parse(bodyText);
        const content = data?.choices?.[0]?.message?.content;
        const text =
          typeof content === 'string'
            ? content
            : Array.isArray(content)
              ? content.map((p: { text?: string }) => p?.text || '').join('')
              : '';
        return text ? { text } : { text: null, error: `${meta.shortName} returned an empty response.` };
      } catch {
        return null;
      }
    };

    // For Custom / FreeLLMAPI local endpoints, always prefer the backend proxy first to avoid CORS blocks
    if (settings.aiProvider === 'custom') {
      const proxied = await tryViaLocalProxy();
      if (proxied) return proxied;
    }

    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const body = await res.text().catch(() => '');
        return { text: null, error: `${meta.shortName} HTTP ${res.status}: ${body.slice(0, 160)}` };
      }
      const data = await res.json();
      const content = data?.choices?.[0]?.message?.content;
      const text =
        typeof content === 'string'
          ? content
          : Array.isArray(content)
            ? content.map((p: { text?: string }) => p?.text || '').join('')
            : '';
      return text ? { text } : { text: null, error: `${meta.shortName} returned an empty response.` };
    } catch (directErr) {
      // Retry via same-origin proxy on browser CORS/network failure
      if (settings.aiProvider !== 'custom') {
        const proxied = await tryViaLocalProxy();
        if (proxied) return proxied;
      }
      const baseHint =
        settings.aiProvider === 'custom'
          ? ` Could not reach ${endpoint} — make sure FreeLLMAPI / your local proxy is running on that port (not 3001, which RecallIQ uses), or switch to Google Gemini / Groq directly.`
          : '';
      return {
        text: null,
        error: `${meta.shortName} request failed: ${directErr instanceof Error ? directErr.message : 'network error'}.${baseHint}`,
      };
    }
  } catch (err) {
    return {
      text: null,
      error: `${meta.shortName} request failed: ${err instanceof Error ? err.message : 'network error'}`,
    };
  }
}

/**
 * Safely parses JSON returned by any LLM (even open-weight free models that wrap
 * JSON in markdown fences or add a brief intro sentence before `{` or `[`).
 */
export function parseJsonFromLLM<T>(raw: string): T | null {
  const stripped = raw
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```\s*$/, '')
    .trim();

  try {
    return JSON.parse(stripped) as T;
  } catch {
    // Fallback: extract outermost JSON object or array
    const firstObj = stripped.indexOf('{');
    const lastObj = stripped.lastIndexOf('}');
    const firstArr = stripped.indexOf('[');
    const lastArr = stripped.lastIndexOf(']');

    const candidates: string[] = [];
    if (firstObj >= 0 && lastObj > firstObj) {
      candidates.push(stripped.slice(firstObj, lastObj + 1));
    }
    if (firstArr >= 0 && lastArr > firstArr) {
      candidates.push(stripped.slice(firstArr, lastArr + 1));
    }
    candidates.sort((a, b) => b.length - a.length);

    for (const c of candidates) {
      try {
        return JSON.parse(c) as T;
      } catch {
        continue;
      }
    }
    return null;
  }
}
