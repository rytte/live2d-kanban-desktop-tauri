import { invoke } from "@tauri-apps/api/core";
import {
  LogicalPosition,
  LogicalSize,
  currentMonitor,
  getCurrentWindow,
} from "@tauri-apps/api/window";
import { WebviewWindow } from "@tauri-apps/api/webviewWindow";
import type { DeskPetSettings } from "./preferences";

const MAIN_SIZE = { height: 480, width: 330 };
const BUBBLE_SIZE = { height: 72, width: 72 };
const SETTINGS_MIN_SIZE = { height: 320, width: 470 };
const SETTINGS_FALLBACK_SIZE = { height: 810, width: 675 };

type WindowSize = { height: number; width: number };
type SettingsLayout = {
  areaHeight: number;
  areaWidth: number;
  originX: number;
  originY: number;
  size: WindowSize;
};

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

async function resolveWindow(label: "bubble" | "main" | "settings") {
  return WebviewWindow.getByLabel(label);
}

async function getBottomRightPosition(size: { height: number; width: number }) {
  const monitor = await currentMonitor();

  if (!monitor) {
    return new LogicalPosition(40, 40);
  }

  return new LogicalPosition(
    monitor.position.x + monitor.size.width - size.width - 28,
    monitor.position.y + monitor.size.height - size.height - 56,
  );
}

async function getSettingsLayout(): Promise<SettingsLayout> {
  const monitor = await currentMonitor();

  if (!monitor) {
    return {
      areaHeight: SETTINGS_FALLBACK_SIZE.height,
      areaWidth: SETTINGS_FALLBACK_SIZE.width,
      originX: 60,
      originY: 60,
      size: SETTINGS_FALLBACK_SIZE,
    };
  }

  const scaleFactor = monitor.scaleFactor || 1;
  const areaWidth = Math.round(monitor.workArea.size.width / scaleFactor);
  const areaHeight = Math.round(monitor.workArea.size.height / scaleFactor);
  const originX = Math.round(monitor.workArea.position.x / scaleFactor);
  const originY = Math.round(monitor.workArea.position.y / scaleFactor);

  return {
    areaHeight,
    areaWidth,
    originX,
    originY,
    size: {
      width: clamp(
        Math.round((areaHeight * 5) / 8),
        SETTINGS_MIN_SIZE.width,
        areaWidth,
      ),
      height: clamp(
        Math.round((areaHeight * 3) / 4),
        SETTINGS_MIN_SIZE.height,
        areaHeight,
      ),
    },
  };
}

function getCenteredSettingsPosition(layout: SettingsLayout) {
  return new LogicalPosition(
    layout.originX + Math.round((layout.areaWidth - layout.size.width) / 2),
    layout.originY + Math.round((layout.areaHeight - layout.size.height) / 2),
  );
}

export async function placeMainWindow() {
  const windowInstance = getCurrentWindow();
  await windowInstance.setSize(new LogicalSize(MAIN_SIZE.width, MAIN_SIZE.height));
  await windowInstance.setPosition(await getBottomRightPosition(MAIN_SIZE));
}

export async function showSettingsWindow() {
  try {
    const settingsWindow = await resolveWindow("settings");
    if (!settingsWindow) {
      throw new Error("settings window handle unavailable");
    }
    const layout = await getSettingsLayout();

    await settingsWindow.setMinSize(
      new LogicalSize(SETTINGS_MIN_SIZE.width, SETTINGS_MIN_SIZE.height),
    );
    await settingsWindow.setSize(
      new LogicalSize(layout.size.width, layout.size.height),
    );
    await settingsWindow.setPosition(getCenteredSettingsPosition(layout));
    await settingsWindow.show();
    await settingsWindow.setFocus();
    return;
  } catch {
    // Fall back to the Rust-side controller when the frontend cannot resolve or manipulate the window.
  }

  await invoke("show_settings_window_command");
}

export async function hideSettingsWindow() {
  try {
    const currentWindow = getCurrentWindow();
    if (currentWindow.label === "settings") {
      await currentWindow.hide();
      return;
    }

    const settingsWindow = await resolveWindow("settings");
    if (settingsWindow) {
      await settingsWindow.hide();
      return;
    }
  } catch {
    // Fall through to the Rust-side window controller when the frontend handle is unavailable.
  }

  await invoke("hide_settings_window");
}

export async function minimizeToBubble() {
  try {
    const bubbleWindow = await resolveWindow("bubble");
    if (!bubbleWindow) {
      throw new Error("bubble window handle unavailable");
    }

    await bubbleWindow.setSize(
      new LogicalSize(BUBBLE_SIZE.width, BUBBLE_SIZE.height),
    );
    await bubbleWindow.setPosition(await getBottomRightPosition(BUBBLE_SIZE));
    await bubbleWindow.setShadow(false);
    await bubbleWindow.show();
    await getCurrentWindow().hide();
    return;
  } catch {
    // Fall back to the Rust-side controller when the frontend cannot resolve or manipulate the window.
  }

  await invoke("minimize_to_bubble_command");
}

export async function restoreFromBubble() {
  try {
    const bubbleWindow = await resolveWindow("bubble");
    if (bubbleWindow) {
      await bubbleWindow.hide();
    }

    const mainWindow = await resolveWindow("main");
    if (!mainWindow) {
      throw new Error("main window handle unavailable");
    }

    await mainWindow.show();
    await mainWindow.setFocus();
    return;
  } catch {
    // Fall back to the Rust-side controller when the frontend cannot resolve or manipulate the window.
  }

  await invoke("restore_from_bubble_command");
}

export async function showMainWindow() {
  try {
    const bubbleWindow = await resolveWindow("bubble");
    if (bubbleWindow) {
      await bubbleWindow.hide();
    }

    const mainWindow = await resolveWindow("main");
    if (!mainWindow) {
      throw new Error("main window handle unavailable");
    }

    await mainWindow.show();
    await mainWindow.setFocus();
    return;
  } catch {
    // Fall back to the Rust-side controller when the frontend cannot resolve or manipulate the window.
  }

  await invoke("show_main_window_command");
}

export async function applyWindowBehavior(settings: DeskPetSettings) {
  const mainWindow = await resolveWindow("main");
  const bubbleWindow = await resolveWindow("bubble");

  if (mainWindow) {
    await mainWindow.setAlwaysOnTop(settings.alwaysOnTop);
    await mainWindow.setIgnoreCursorEvents(settings.clickThrough);
  }

  if (bubbleWindow) {
    await bubbleWindow.setAlwaysOnTop(true);
    await bubbleWindow.setShadow(false);
  }
}

export async function quitApplication() {
  const settingsWindow = await resolveWindow("settings");
  const bubbleWindow = await resolveWindow("bubble");
  const mainWindow = await resolveWindow("main");

  await settingsWindow?.close();
  await bubbleWindow?.close();
  await mainWindow?.close();
}

export async function openAllDevtools() {
  await invoke("open_all_devtools");
}
