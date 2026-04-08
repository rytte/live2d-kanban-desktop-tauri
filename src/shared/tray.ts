import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { DeskPetSettings } from "./preferences";
import { readSettings } from "./preferences";

const TRAY_SETTING_CHANGED_EVENT = "deskpet://tray-setting-changed";

export interface TrayActions {
  openSettings: () => Promise<void>;
  quit: () => Promise<void>;
  showMain: () => Promise<void>;
  toggleAlwaysOnTop: () => Promise<void>;
  toggleClickThrough: () => Promise<void>;
}

interface TrayStatePayload {
  alwaysOnTop: boolean;
  clickThrough: boolean;
}

interface TraySettingChangedPayload {
  key: "alwaysOnTop" | "clickThrough";
  value: boolean;
}

let latestTrayActions: TrayActions | null = null;
let trayListenerPromise: Promise<void> | null = null;

async function handleTraySettingChanged(payload: TraySettingChangedPayload) {
  const trayActions = latestTrayActions;

  if (!trayActions) {
    return;
  }

  const currentSettings = readSettings();

  if (payload.key === "alwaysOnTop") {
    if (currentSettings.alwaysOnTop !== payload.value) {
      await trayActions.toggleAlwaysOnTop();
    }
    return;
  }

  if (currentSettings.clickThrough !== payload.value) {
    await trayActions.toggleClickThrough();
  }
}

export async function ensureTray(
  _settings: DeskPetSettings,
  actions: TrayActions,
) {
  latestTrayActions = actions;

  if (!trayListenerPromise) {
    trayListenerPromise = listen<TraySettingChangedPayload>(
      TRAY_SETTING_CHANGED_EVENT,
      async (event) => {
        if (event.payload) {
          await handleTraySettingChanged(event.payload);
        }
      },
    ).then(() => undefined);
  }

  await trayListenerPromise;
}

export async function syncTrayState(settings: DeskPetSettings) {
  const payload: TrayStatePayload = {
    alwaysOnTop: settings.alwaysOnTop,
    clickThrough: settings.clickThrough,
  };

  await invoke("sync_tray_state", { payload });
}
