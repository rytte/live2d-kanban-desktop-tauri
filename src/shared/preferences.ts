import { convertFileSrc } from "@tauri-apps/api/core";

export const SETTINGS_CHANGE_EVENT = "deskpet:settings-change";
export const SCHEDULE_CHANGE_EVENT = "deskpet:schedule-change";

const LOCAL_MODEL_DEFAULTS_MIGRATION_KEY = "deskpet:local-model-defaults-v2";
const TOOLBAR_VISIBILITY_MIGRATION_KEY = "deskpet:toolbar-visibility-default-v2";
const LEGACY_DEFAULT_LOCAL_MODEL_SOURCE_PATH =
  "C:\\Users\\iask\\Desktop\\live\\assets\\live2d\\model\\mao_pro.model3.json";
const LEGACY_DEFAULT_LOCAL_MODEL_PATH = convertFileSrc(
  LEGACY_DEFAULT_LOCAL_MODEL_SOURCE_PATH,
);

export interface DeskPetSettings {
  AImodel: string;
  CalendarAlert: boolean;
  ChatGPTFunc: boolean;
  ChatgptKey: string;
  NLPChange: "NLP" | "Search";
  OpenRouterFunc: boolean;
  OpenRouterKey: string;
  alwaysOnTop: boolean;
  clickThrough: boolean;
  customAPI: string;
  customSearch: string;
  enableAutoalign: boolean;
  fileInfoAudioPath: string;
  localBubblePath: string;
  localModelLoad: boolean;
  localModelPath: string;
  localModelSourcePath: string;
  localModelV2Scale: string;
  localModelV3Scale: string;
  localModelV3Xaxis: string;
  localModelV3Yaxis: string;
  modelId: string;
  modelRandSwitch: boolean;
  modelTexturesId: string;
  noHideToolbar: boolean;
  openURL: string;
  prompt: string;
  showHitokoto: boolean;
  showHitokotoSwitch: boolean;
  showMinimum: boolean;
  showModelSwitch: boolean;
  showNightmode: boolean;
  showScreenShot: boolean;
  showTextureSwitch: boolean;
  showToolbar: boolean;
  showWelcome: boolean;
  textureRandSwitch: boolean;
  unlimitedDrag: boolean;
}

export interface DeskPetSchedule {
  title: string;
  triggerAt: string;
}

const booleanKeys = [
  "CalendarAlert",
  "ChatGPTFunc",
  "OpenRouterFunc",
  "alwaysOnTop",
  "clickThrough",
  "enableAutoalign",
  "localModelLoad",
  "modelRandSwitch",
  "noHideToolbar",
  "showHitokoto",
  "showHitokotoSwitch",
  "showMinimum",
  "showModelSwitch",
  "showNightmode",
  "showScreenShot",
  "showTextureSwitch",
  "showToolbar",
  "showWelcome",
  "textureRandSwitch",
  "unlimitedDrag",
] as const satisfies ReadonlyArray<keyof DeskPetSettings>;

const stringKeys = [
  "AImodel",
  "ChatgptKey",
  "OpenRouterKey",
  "customAPI",
  "customSearch",
  "fileInfoAudioPath",
  "localBubblePath",
  "localModelPath",
  "localModelSourcePath",
  "localModelV2Scale",
  "localModelV3Scale",
  "localModelV3Xaxis",
  "localModelV3Yaxis",
  "modelId",
  "modelTexturesId",
  "openURL",
  "prompt",
] as const satisfies ReadonlyArray<keyof DeskPetSettings>;

export const DEFAULT_SETTINGS: DeskPetSettings = {
  AImodel: "gpt-4.1-mini",
  CalendarAlert: false,
  ChatGPTFunc: false,
  ChatgptKey: "",
  NLPChange: "Search",
  OpenRouterFunc: false,
  OpenRouterKey: "",
  alwaysOnTop: true,
  clickThrough: false,
  customAPI: "https://waifuapi.zerolite.cn/live2d-api/",
  customSearch: "https://www.bing.com/search?q=",
  enableAutoalign: true,
  fileInfoAudioPath: "",
  localBubblePath: "",
  localModelLoad: false,
  localModelPath: "",
  localModelSourcePath: "",
  localModelV2Scale: "100",
  localModelV3Scale: "100",
  localModelV3Xaxis: "0",
  localModelV3Yaxis: "40",
  modelId: "3",
  modelRandSwitch: false,
  modelTexturesId: "58",
  noHideToolbar: false,
  openURL: "https://api.openai.com",
  prompt:
    "你是一名温柔的桌宠助手。请用简洁、友好的中文回答用户的问题，并尽量鼓励用户继续完成当前任务。",
  showHitokoto: true,
  showHitokotoSwitch: true,
  showMinimum: true,
  showModelSwitch: true,
  showNightmode: true,
  showScreenShot: true,
  showTextureSwitch: true,
  showToolbar: true,
  showWelcome: true,
  textureRandSwitch: true,
  unlimitedDrag: true,
};

export const DEFAULT_SCHEDULE: DeskPetSchedule = {
  title: "",
  triggerAt: "",
};

const settingKeys = Object.keys(DEFAULT_SETTINGS) as Array<keyof DeskPetSettings>;

function readBoolean(key: keyof DeskPetSettings, fallback: boolean) {
  const rawValue = localStorage.getItem(key);
  if (rawValue === null) {
    return fallback;
  }

  return rawValue === "true";
}

function readString(key: keyof DeskPetSettings, fallback: string) {
  return localStorage.getItem(key) ?? fallback;
}

function emitWindowEvent(eventName: string) {
  window.dispatchEvent(new CustomEvent(eventName));
}

function migrateDefaultLocalModelSettings() {
  if (localStorage.getItem(LOCAL_MODEL_DEFAULTS_MIGRATION_KEY) === "true") {
    return;
  }

  const existingLocalModelSourcePath = localStorage.getItem("localModelSourcePath");
  const existingLocalModelPath = localStorage.getItem("localModelPath");
  const shouldClearLegacyDefault =
    existingLocalModelSourcePath === LEGACY_DEFAULT_LOCAL_MODEL_SOURCE_PATH ||
    existingLocalModelPath === LEGACY_DEFAULT_LOCAL_MODEL_PATH;

  if (shouldClearLegacyDefault) {
    localStorage.setItem("localModelLoad", String(DEFAULT_SETTINGS.localModelLoad));
    localStorage.setItem("localModelPath", DEFAULT_SETTINGS.localModelPath);
    localStorage.setItem("localModelSourcePath", DEFAULT_SETTINGS.localModelSourcePath);
  }

  localStorage.setItem(LOCAL_MODEL_DEFAULTS_MIGRATION_KEY, "true");
}

function migrateToolbarVisibilitySettings() {
  if (localStorage.getItem(TOOLBAR_VISIBILITY_MIGRATION_KEY) === "true") {
    return;
  }

  localStorage.setItem("noHideToolbar", String(DEFAULT_SETTINGS.noHideToolbar));
  localStorage.setItem(TOOLBAR_VISIBILITY_MIGRATION_KEY, "true");
}

export function readSettings(): DeskPetSettings {
  migrateDefaultLocalModelSettings();
  migrateToolbarVisibilitySettings();

  const nextSettings = { ...DEFAULT_SETTINGS };

  for (const key of booleanKeys) {
    nextSettings[key] = readBoolean(key, DEFAULT_SETTINGS[key]);
  }

  for (const key of stringKeys) {
    nextSettings[key] = readString(key, DEFAULT_SETTINGS[key]);
  }

  nextSettings.NLPChange =
    readString("NLPChange", DEFAULT_SETTINGS.NLPChange) === "NLP"
      ? "NLP"
      : "Search";

  return nextSettings;
}

export function updateSettings(partial: Partial<DeskPetSettings>) {
  for (const [key, value] of Object.entries(partial) as Array<
    [keyof DeskPetSettings, DeskPetSettings[keyof DeskPetSettings]]
  >) {
    localStorage.setItem(key, String(value));
  }

  emitWindowEvent(SETTINGS_CHANGE_EVENT);
}

export function restoreDefaultSettings() {
  for (const key of settingKeys) {
    localStorage.setItem(key, String(DEFAULT_SETTINGS[key]));
  }

  emitWindowEvent(SETTINGS_CHANGE_EVENT);
}

export function subscribeSettings(listener: (settings: DeskPetSettings) => void) {
  const customHandler = () => listener(readSettings());
  const storageHandler = (event: StorageEvent) => {
    if (!event.key || settingKeys.includes(event.key as keyof DeskPetSettings)) {
      listener(readSettings());
    }
  };

  window.addEventListener(SETTINGS_CHANGE_EVENT, customHandler);
  window.addEventListener("storage", storageHandler);

  return () => {
    window.removeEventListener(SETTINGS_CHANGE_EVENT, customHandler);
    window.removeEventListener("storage", storageHandler);
  };
}

export function readSchedule(): DeskPetSchedule {
  return {
    title: localStorage.getItem("scheduleTitle") ?? DEFAULT_SCHEDULE.title,
    triggerAt: localStorage.getItem("scheduleTriggerAt") ?? DEFAULT_SCHEDULE.triggerAt,
  };
}

export function updateSchedule(partial: Partial<DeskPetSchedule>) {
  const nextSchedule = { ...readSchedule(), ...partial };
  localStorage.setItem("scheduleTitle", nextSchedule.title);
  localStorage.setItem("scheduleTriggerAt", nextSchedule.triggerAt);
  emitWindowEvent(SCHEDULE_CHANGE_EVENT);
}

export function clearSchedule() {
  localStorage.removeItem("scheduleTitle");
  localStorage.removeItem("scheduleTriggerAt");
  emitWindowEvent(SCHEDULE_CHANGE_EVENT);
}

export function subscribeSchedule(listener: (schedule: DeskPetSchedule) => void) {
  const customHandler = () => listener(readSchedule());
  const storageHandler = (event: StorageEvent) => {
    if (
      !event.key ||
      event.key === "scheduleTitle" ||
      event.key === "scheduleTriggerAt"
    ) {
      listener(readSchedule());
    }
  };

  window.addEventListener(SCHEDULE_CHANGE_EVENT, customHandler);
  window.addEventListener("storage", storageHandler);

  return () => {
    window.removeEventListener(SCHEDULE_CHANGE_EVENT, customHandler);
    window.removeEventListener("storage", storageHandler);
  };
}
