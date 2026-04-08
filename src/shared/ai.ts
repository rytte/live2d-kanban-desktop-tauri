import { openUrl } from "@tauri-apps/plugin-opener";
import type { DeskPetSettings } from "./preferences";

export interface ChatTurn {
  content: string;
  role: "assistant" | "system" | "user";
}

function normalizeEndpoint(baseUrl: string) {
  const trimmed = baseUrl.trim().replace(/\/+$/, "");

  if (!trimmed) {
    return "https://api.openai.com/v1/chat/completions";
  }

  if (trimmed.endsWith("/chat/completions")) {
    return trimmed;
  }

  if (trimmed.endsWith("/v1")) {
    return `${trimmed}/chat/completions`;
  }

  return `${trimmed}/v1/chat/completions`;
}

function toOpenRouterModel(modelName: string) {
  const trimmed = modelName.trim();
  return trimmed || "openai/gpt-4.1-mini";
}

export async function openSearchResult(
  query: string,
  settings: Pick<DeskPetSettings, "customSearch">,
) {
  const searchUrl = settings.customSearch.trim() || "https://www.bing.com/search?q=";
  const target = `${searchUrl}${encodeURIComponent(query.trim())}`;
  await openUrl(target);
}

export async function runDeskPetConversation(
  query: string,
  settings: DeskPetSettings,
  history: ChatTurn[],
) {
  if (settings.OpenRouterFunc) {
    return runOpenRouter(query, settings);
  }

  if (settings.ChatGPTFunc) {
    return runOpenAiCompatible(settings, history);
  }

  throw new Error("请先在设置页启用一个 AI 服务，或者把输入模式切换成搜索。");
}

async function runOpenAiCompatible(
  settings: DeskPetSettings,
  history: ChatTurn[],
) {
  if (!settings.ChatgptKey.trim()) {
    throw new Error("ChatGPT API Key 还是空的。");
  }

  const endpoint = normalizeEndpoint(settings.openURL);
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${settings.ChatgptKey.trim()}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messages: history,
      model: settings.AImodel.trim() || "gpt-4.1-mini",
      stream: false,
    }),
  });

  const payload = await response.json();

  if (!response.ok) {
    throw new Error(payload?.error?.message ?? "对话请求失败了。");
  }

  return String(payload?.choices?.[0]?.message?.content ?? "").trim();
}

async function runOpenRouter(query: string, settings: DeskPetSettings) {
  if (!settings.OpenRouterKey.trim()) {
    throw new Error("OpenRouter API Key 还是空的。");
  }

  const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${settings.OpenRouterKey.trim()}`,
      "Content-Type": "application/json",
      "HTTP-Referer": "https://github.com/rytte/live2d-kanban-desktop-tauri",
      "X-Title": "live2d-kanban-desktop",
    },
    body: JSON.stringify({
      messages: [
        {
          content: settings.prompt.trim() || "请用中文回答。",
          role: "system",
        },
        {
          content: query,
          role: "user",
        },
      ],
      model: toOpenRouterModel(settings.AImodel),
      stream: false,
    }),
  });

  const payload = await response.json();

  if (!response.ok) {
    throw new Error(payload?.error?.message ?? "OpenRouter 请求失败了。");
  }

  return String(payload?.choices?.[0]?.message?.content ?? "").trim();
}
