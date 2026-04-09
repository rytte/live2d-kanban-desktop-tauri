import type { DeskPetSettings } from "./preferences";

const LEGACY_MODEL_API = "https://waifuapi.zerolite.cn/live2d-api/";
const loadedScripts = new Map<string, Promise<void>>();
let activeModelLoadKey = "";
let activeModelLoadPromise: Promise<void> | null = null;
let lastLoadedModelKey = "";
let lastLoadedRuntimeKind = "";

type ModelRuntimeKind = "remote" | "local-v2" | "local-v3";

function delay(ms: number) {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

function detectPlatform() {
  const agent = navigator.userAgent.toLowerCase();

  if (agent.includes("linux")) {
    return "linux";
  }

  if (agent.includes("mac")) {
    return "darwin";
  }

  return "win32";
}

function ensureProcessShim() {
  if (!window.process) {
    window.process = {
      platform: detectPlatform(),
    };
  }
}

function resetV3ContainerOffset() {
  const live2dContainer = document.getElementById("live2ds");

  if (!live2dContainer) {
    return;
  }

  live2dContainer.style.transform = "";
}

function getModelRuntimeKind(settings: DeskPetSettings): ModelRuntimeKind {
  if (!settings.localModelLoad || !settings.localModelSourcePath) {
    return "remote";
  }

  if (settings.localModelSourcePath.toLowerCase().endsWith("model3.json")) {
    return "local-v3";
  }

  return "local-v2";
}

function cleanupLegacyLive2dRuntime() {
  window.__deskpetStopLegacyLive2d?.();
}

function cleanupCubismV3Runtime() {
  window.__deskpetCleanupModelV3?.();
}

function getModelLoadKey(settings: DeskPetSettings) {
  if (settings.localModelLoad && settings.localModelPath) {
    return [
      "local",
      settings.localModelPath,
      settings.localModelSourcePath,
      settings.localModelV2Scale,
      settings.localModelV3Scale,
      settings.localModelV3Xaxis,
      settings.localModelV3Yaxis,
    ].join("|");
  }

  return [
    "remote",
    normalizeModelApi(settings.customAPI),
    settings.modelId,
    settings.modelTexturesId,
  ].join("|");
}

function reloadWindowForModelSwitch() {
  window.location.reload();
  return new Promise<void>(() => {
    // The page is about to reload. Keep the current load request pending.
  });
}

function shouldReloadForRuntimeSwitch(
  runtimeKind: ModelRuntimeKind,
  loadKey: string,
) {
  if (!lastLoadedModelKey || loadKey === lastLoadedModelKey) {
    return false;
  }

  return runtimeKind === "local-v3" || lastLoadedRuntimeKind === "local-v3";
}

function loadScript(src: string) {
  const cachedPromise = loadedScripts.get(src);
  if (cachedPromise) {
    return cachedPromise;
  }

  const nextPromise = new Promise<void>((resolve, reject) => {
    const existingScript = document.querySelector<HTMLScriptElement>(
      `script[data-deskpet-src="${src}"]`,
    );

    if (existingScript) {
      if (existingScript.dataset.loaded === "true") {
        resolve();
        return;
      }

      existingScript.addEventListener("load", () => resolve(), { once: true });
      existingScript.addEventListener(
        "error",
        () => reject(new Error(`脚本加载失败：${src}`)),
        { once: true },
      );
      return;
    }

    const script = document.createElement("script");
    script.async = true;
    script.src = src;
    script.dataset.deskpetSrc = src;
    script.addEventListener(
      "load",
      () => {
        script.dataset.loaded = "true";
        resolve();
      },
      { once: true },
    );
    script.addEventListener(
      "error",
      () => reject(new Error(`脚本加载失败：${src}`)),
      { once: true },
    );
    document.head.appendChild(script);
  });

  loadedScripts.set(src, nextPromise);
  return nextPromise;
}

async function ensureLive2dRuntime() {
  ensureProcessShim();
  await loadScript("/legacy/includes/live2d.js");
}

async function ensureCubismRuntime() {
  ensureProcessShim();
  await loadScript("/legacy/cubism_v3/pixi/pixi.min.js");
  await loadScript("/legacy/cubism_v3/core/live2dcubismcore.min.js");
  await loadScript("/legacy/cubism_v3/framework/live2dcubismframework.js");
  await loadScript("/legacy/cubism_v3/framework/live2dcubismpixi.js");
  await loadScript("/legacy/cubism_v3/loadModel.js");
}

export function normalizeModelApi(apiUrl: string) {
  const trimmed = apiUrl.trim();
  const fallback = LEGACY_MODEL_API;

  if (!trimmed) {
    return fallback;
  }

  if (trimmed.startsWith("//")) {
    return `https:${trimmed}`.replace(/\/?$/, "/");
  }

  if (!/^https?:\/\//i.test(trimmed)) {
    return `https://${trimmed}`.replace(/\/?$/, "/");
  }

  return trimmed.replace(/\/?$/, "/");
}

async function loadRemoteModel(settings: DeskPetSettings) {
  cleanupCubismV3Runtime();
  cleanupLegacyLive2dRuntime();
  resetV3ContainerOffset();
  await ensureLive2dRuntime();

  if (!window.loadlive2d) {
    throw new Error("Live2D 运行时没有正确注入。");
  }

  const apiUrl = normalizeModelApi(settings.customAPI);
  const modelUrl = `${apiUrl}get/?id=${settings.modelId}-${settings.modelTexturesId}`;

  // NOTE: The legacy loadlive2d SDK treats the 3rd argument as a scale value
  // (default 0.5), NOT a callback.  Passing a function would set the internal
  // scale to NaN, breaking mouse-coordinate calculations and potentially
  // causing the rendering loop to misbehave.  We therefore omit it and rely
  // on a polling check to detect when the model has been loaded.

  try {
    window.loadlive2d?.("live2d", modelUrl);
  } catch (error) {
    throw new Error("模型加载失败：" + String(error));
  }

  // Give the asynchronous model loader a reasonable window to finish.
  await delay(1500);
}

async function loadLocalModel(settings: DeskPetSettings) {
  if (!settings.localModelPath) {
    throw new Error("未找到本地模型路径。");
  }

  localStorage.setItem("localModelPath", settings.localModelPath);
  localStorage.setItem("localModelSourcePath", settings.localModelSourcePath);

  if (settings.localModelSourcePath.toLowerCase().endsWith("model3.json")) {
    cleanupLegacyLive2dRuntime();
    cleanupCubismV3Runtime();
    await ensureCubismRuntime();
    if (!window.loadModelV3) {
      throw new Error("Live2D V3 local loader was not injected.");
    }
    const loadResult = window.loadModelV3();
    if (loadResult && typeof loadResult.then === "function") {
      await loadResult;
    } else {
      await delay(800);
    }
    return;
  }

  cleanupCubismV3Runtime();
  cleanupLegacyLive2dRuntime();
  resetV3ContainerOffset();
  await ensureLive2dRuntime();

  if (!window.loadlive2d) {
    throw new Error("Live2D 运行时没有正确注入。");
  }

  // Same note as loadRemoteModel – 3rd arg is scale, not callback.
  try {
    window.loadlive2d?.("live2d", settings.localModelPath);
  } catch (error) {
    throw new Error("本地模型加载失败：" + String(error));
  }

  await delay(1500);
}

export async function loadConfiguredModel(settings: DeskPetSettings) {
  const loadKey = getModelLoadKey(settings);
  const runtimeKind = getModelRuntimeKind(settings);

  if (loadKey === lastLoadedModelKey) {
    return;
  }

  if (shouldReloadForRuntimeSwitch(runtimeKind, loadKey)) {
    await reloadWindowForModelSwitch();
    return;
  }

  if (activeModelLoadPromise && loadKey === activeModelLoadKey) {
    await activeModelLoadPromise;
    return;
  }

  const nextPromise = (async () => {
    if (settings.localModelLoad && settings.localModelPath) {
      await loadLocalModel(settings);
      return;
    }

    await loadRemoteModel(settings);
  })();

  activeModelLoadKey = loadKey;
  activeModelLoadPromise = nextPromise;

  try {
    await nextPromise;
    lastLoadedModelKey = loadKey;
    lastLoadedRuntimeKind = runtimeKind;
  } finally {
    if (activeModelLoadPromise === nextPromise) {
      activeModelLoadKey = "";
      activeModelLoadPromise = null;
    }
  }
}

async function fetchJson(url: string) {
  const response = await fetch(url);

  if (!response.ok) {
    throw new Error(`请求失败：${response.status}`);
  }

  return response.json();
}

export async function getNextRemoteModel(settings: DeskPetSettings) {
  const apiUrl = normalizeModelApi(settings.customAPI);
  const routeName = settings.modelRandSwitch ? "rand" : "switch";
  const payload = await fetchJson(`${apiUrl}${routeName}/?id=${settings.modelId}`);

  return {
    message:
      String(payload?.model?.message ?? "") || "已经切换到新的模型了。",
    modelId: String(payload?.model?.id ?? settings.modelId),
    textureId: "0",
  };
}

export async function getNextRemoteTexture(settings: DeskPetSettings) {
  const apiUrl = normalizeModelApi(settings.customAPI);
  const routeName = settings.textureRandSwitch ? "rand" : "switch";
  const payload = await fetchJson(
    `${apiUrl}${routeName}_textures/?id=${settings.modelId}-${settings.modelTexturesId}`,
  );

  return {
    textureId: String(payload?.textures?.id ?? settings.modelTexturesId),
    message:
      payload?.textures?.id === 1 &&
      (settings.modelTexturesId === "1" || settings.modelTexturesId === "0")
        ? "这个模型没有更多可切换的外观了。"
        : "已经换好新的外观了。",
  };
}

export async function fetchHitokoto() {
  const response = await fetch("https://v1.hitokoto.cn/?encode=json");

  if (!response.ok) {
    throw new Error("一言接口暂时不可用。");
  }

  const payload = await response.json();
  const source = payload?.from ? `《${payload.from}》` : "未知出处";

  return `${payload?.hitokoto ?? "今天也要加油。"}\n${source}`;
}

function legacyCaptureLive2d(filename = "kanban.png") {
  if (!window.Live2D) {
    throw new Error("当前模型暂不支持截图。");
  }

  window.Live2D.captureName = filename;
  window.Live2D.captureFrame = true;
}

export function captureLive2d(filename = "kanban.png") {
  type PixiExtractLike = {
    canvas: (target?: unknown) => HTMLCanvasElement;
  };

  type PixiAppLike = {
    render?: () => void;
    stage?: unknown;
    renderer?: {
      extract?: PixiExtractLike;
      plugins?: {
        extract?: PixiExtractLike;
      };
      render?: (target: unknown) => void;
    };
  };

  const triggerCanvasDownload = (canvas: HTMLCanvasElement) => {
    const downloadLink = document.createElement("a");
    downloadLink.setAttribute("type", "hidden");
    downloadLink.href = canvas.toDataURL("image/png");
    downloadLink.download = filename;
    document.body.appendChild(downloadLink);
    downloadLink.click();
    downloadLink.remove();
  };

  const pixiApp = (
    window as Window & {
      __deskpetPixiApp?: PixiAppLike;
    }
  ).__deskpetPixiApp;

  const pixiExtract =
    pixiApp?.renderer?.extract ?? pixiApp?.renderer?.plugins?.extract;

  if (pixiApp && pixiExtract && typeof pixiExtract.canvas === "function") {
    const extractionTargets = [pixiApp.stage, undefined];

    for (const target of extractionTargets) {
      try {
        if (typeof pixiApp.render === "function") {
          pixiApp.render();
        } else if (
          pixiApp.stage &&
          pixiApp.renderer &&
          typeof pixiApp.renderer.render === "function"
        ) {
          pixiApp.renderer.render(pixiApp.stage);
        }

        const extractedCanvas = pixiExtract.canvas(target);

        if (extractedCanvas.width > 0 && extractedCanvas.height > 0) {
          triggerCanvasDownload(extractedCanvas);
          return;
        }
      } catch (error) {
        console.warn("PIXI extract capture failed:", error);
      }
    }
  }

  const live2dCanvas = document.querySelector<HTMLCanvasElement>("#live2ds canvas");

  if (!live2dCanvas) {
    legacyCaptureLive2d(filename);
    return;
  }

  if (live2dCanvas.width === 0 || live2dCanvas.height === 0) {
    throw new Error("Live2D 画布还没有准备好，稍后再试一次。");
  }

  let dataUrl = "";

  try {
    dataUrl = live2dCanvas.toDataURL("image/png");
  } catch (error) {
    throw new Error(
      error instanceof Error ? error.message : "当前模型画布暂不支持截图。",
    );
  }

  const downloadLink = document.createElement("a");
  downloadLink.setAttribute("type", "hidden");
  downloadLink.href = dataUrl;
  downloadLink.download = filename;
  document.body.appendChild(downloadLink);
  downloadLink.click();
  downloadLink.remove();
}
