import { getVersion } from "@tauri-apps/api/app";
import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { confirm, open } from "@tauri-apps/plugin-dialog";
import { openUrl } from "@tauri-apps/plugin-opener";
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import ReactDOM from "react-dom/client";
import "./settings.css";
import {
  DEFAULT_SETTINGS,
  readSettings,
  restoreDefaultSettings,
  type DeskPetSettings,
  updateSettings,
} from "./shared/preferences";
import { hideSettingsWindow, openAllDevtools } from "./shared/windows";

type SettingsTab = "function" | "info" | "personalize" | "trial";

const RELEASE_API =
  "https://api.github.com/repos/rytte/live2d-kanban-desktop-tauri/releases/latest";
const RELEASE_PAGE =
  "https://github.com/rytte/live2d-kanban-desktop-tauri/releases/latest";
const WIKI_PAGE = "https://github.com/rytte/live2d-kanban-desktop-tauri/wiki";
const OPENROUTER_ACCOUNT = "https://openrouter.ai/account";
const CUBISM_CORE_URL =
  "https://cubism.live2d.com/sdk-web/cubismcore/live2dcubismcore.min.js";
const SHOW_LOCAL_MODEL_CORE_NOTICE = import.meta.env.DEV;

const HIGHLIGHT_STYLE: Record<SettingsTab, CSSProperties> = {
  function: {
    right: 293,
    width: 70,
  },
  personalize: {
    right: 187,
    width: 70,
  },
  trial: {
    right: 82,
    width: 70,
  },
  info: {
    right: 28,
    width: 17,
  },
};

function ToggleBrick(props: {
  checked: boolean;
  disabled?: boolean;
  label: string;
  onChange?: (checked: boolean) => void;
  subtitle?: string;
}) {
  return (
    <div className="brickContainer">
      <div>
        {props.label}
        {props.subtitle ? <br /> : null}
        {props.subtitle ? <a className="brickSubtitle">{props.subtitle}</a> : null}
      </div>
      <label className="switch">
        <input
          checked={props.checked}
          className="input"
          disabled={props.disabled}
          onChange={(event) => props.onChange?.(event.currentTarget.checked)}
          type="checkbox"
        />
        <div className="slider" />
      </label>
    </div>
  );
}

function TextBrick(props: {
  label: string;
  onChange: (value: string) => void;
  placeholder?: string;
  subtitle?: string;
  value: string;
}) {
  return (
    <div className="brickContainer">
      <div>
        {props.label}
        {props.subtitle ? <br /> : null}
        {props.subtitle ? <a className="brickSubtitle">{props.subtitle}</a> : null}
      </div>
      <input
        className="inputText"
        onChange={(event) => props.onChange(event.currentTarget.value)}
        placeholder={props.placeholder}
        type="text"
        value={props.value}
      />
    </div>
  );
}

function StepperBrick(props: {
  label: string;
  minusLabel: string;
  onChange: (value: string) => void;
  onStep: (delta: number) => void;
  plusLabel: string;
  placeholder: string;
  value: string;
}) {
  return (
    <div className="brickContainer">
      {props.label}
      <button
        className="button settings-step-button"
        onClick={() => props.onStep(-1)}
        style={{ right: 125, width: 30 }}
        type="button"
      >
        {props.minusLabel}
      </button>
      <input
        className="inputText settings-step-input"
        onChange={(event) => props.onChange(event.currentTarget.value)}
        placeholder={props.placeholder}
        type="text"
        value={props.value}
      />
      <button
        className="button settings-step-button"
        onClick={() => props.onStep(1)}
        style={{ right: 20, width: 30 }}
        type="button"
      >
        {props.plusLabel}
      </button>
    </div>
  );
}

function InfoBrick(props: {
  action?: {
    label: string;
    onClick: () => void;
  };
  className?: string;
  label: string;
  value: string;
}) {
  return (
    <div className={`brickContainer${props.className ? ` ${props.className}` : ""}`}>
      {props.action ? (
        <div className="settings-info-content">
          <div>{props.label}</div>
          <div className="settings-inline-message">{props.value}</div>
        </div>
      ) : null}
      {props.action ? (
        <button className="button" onClick={props.action.onClick} type="button">
          {props.action.label}
        </button>
      ) : (
        <>
          {props.label}
          <span className="brickRightText">{props.value}</span>
        </>
      )}
    </div>
  );
}

function SettingsApp() {
  const [activeTab, setActiveTab] = useState<SettingsTab>("function");
  const [draft, setDraft] = useState<DeskPetSettings>(() => readSettings());
  const [appVersion, setAppVersion] = useState<string | null>(null);
  const [, setStatusText] = useState("等待应用新的设置");
  const [updateText, setUpdateText] = useState("正在检查更新...");
  const [hasUpdate, setHasUpdate] = useState(false);
  const [isWindowMaximized, setIsWindowMaximized] = useState(false);
  const packageInfo = { version: appVersion ?? "Loading..." };

  const chromeVersion = useMemo(() => {
    const result = navigator.userAgent.match(/Chrome\/([^\s]+)/);
    return result?.[1] ?? "Unknown";
  }, []);

  const patchDraft = (partial: Partial<DeskPetSettings>) => {
    setDraft((current) => ({
      ...current,
      ...partial,
    }));
  };

  const pickSingleFile = async (extensions: string[]) => {
    const selected = await open({
      directory: false,
      filters: [
        {
          extensions,
          name: "File",
        },
      ],
      multiple: false,
    });

    return typeof selected === "string" ? selected : null;
  };

  const handleMinimizeWindow = async () => {
    try {
      await invoke("minimize_settings_window_command");
    } catch (error) {
      setStatusText(error instanceof Error ? error.message : "最小化设置窗口失败。");
    }
  };

  const handleToggleWindowMaximize = async () => {
    try {
      const maximized = await invoke<boolean>("toggle_settings_window_maximize_command");
      setIsWindowMaximized(maximized);
    } catch (error) {
      setStatusText(error instanceof Error ? error.message : "切换设置窗口最大化失败。");
    }
  };

  const saveSettings = () => {
    const payload = {
      ...draft,
      customAPI: draft.customAPI.trim() || DEFAULT_SETTINGS.customAPI,
      customSearch: draft.customSearch.trim() || DEFAULT_SETTINGS.customSearch,
      openURL: draft.openURL.trim() || DEFAULT_SETTINGS.openURL,
      prompt: draft.prompt.trim() || DEFAULT_SETTINGS.prompt,
    };

    updateSettings(payload);
    setDraft(readSettings());
    setStatusText("已保存并应用，主界面会立即读取最新设置。");
  };

  const handleRestoreDefaults = async () => {
    const confirmed = await confirm("确定要恢复默认设置吗？当前所有设置项将被重置。", {
      cancelLabel: "取消",
      kind: "warning",
      okLabel: "恢复默认",
      title: "恢复默认设置",
    });

    if (!confirmed) {
      return;
    }

    restoreDefaultSettings();
    setDraft(readSettings());
    setStatusText("已经恢复默认设置。");
  };

  const handleClearData = () => {
    localStorage.clear();
    restoreDefaultSettings();
    setDraft(readSettings());
    setStatusText("本地数据已清除。");
  };

  const handleOpenDevtools = async () => {
    try {
      await openAllDevtools();
      setStatusText("开发者工具已打开。");
    } catch (error) {
      setStatusText(
        error instanceof Error ? error.message : "开发者工具打开失败。",
      );
    }
  };

  const stepNumberField = (
    key:
      | "localModelV2Scale"
      | "localModelV3Scale"
      | "localModelV3Xaxis"
      | "localModelV3Yaxis",
    delta: number,
  ) => {
    const currentValue = Number.parseFloat(draft[key] || "0");
    const safeValue = Number.isFinite(currentValue) ? currentValue : 0;
    patchDraft({
      [key]: String(safeValue + delta),
    } satisfies Partial<DeskPetSettings>);
  };

  useEffect(() => {
    const currentWindow = getCurrentWindow();
    let cancelled = false;
    let unlisten: (() => void) | undefined;

    const syncMaximizedState = async () => {
      try {
        const maximized = await invoke<boolean>("is_settings_window_maximized_command");

        if (!cancelled) {
          setIsWindowMaximized(maximized);
        }
      } catch {
        if (!cancelled) {
          setIsWindowMaximized(false);
        }
      }
    };

    void syncMaximizedState();
    void currentWindow
      .onResized(() => {
        void syncMaximizedState();
      })
      .then((dispose) => {
        if (cancelled) {
          dispose();
          return;
        }

        unlisten = dispose;
      })
      .catch(() => {
        // Window resize listener is optional for the custom titlebar state.
      });

    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, []);

  useEffect(() => {
    const preventContextMenu = (event: MouseEvent) => {
      event.preventDefault();
    };

    window.addEventListener("contextmenu", preventContextMenu);

    return () => {
      window.removeEventListener("contextmenu", preventContextMenu);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    void getVersion()
      .then((version) => {
        if (!cancelled) {
          setAppVersion(version);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setAppVersion("Unknown");
          setUpdateText("Failed to read current version");
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!appVersion || appVersion === "Unknown") {
      return;
    }

    let cancelled = false;

    void fetch(RELEASE_API)
      .then(async (response) => {
        if (!response.ok) {
          throw new Error("无法获取更新数据");
        }

        return response.json();
      })
      .then((payload) => {
        if (cancelled) {
          return;
        }

        const latestTag = String(payload?.tag_name ?? "");
        const currentTag = `v${appVersion}`;
        const matched = latestTag === currentTag;

        setHasUpdate(!matched);
        setUpdateText(
          matched ? "当前是最新版本" : `有新版本：${latestTag || "未知版本"}`,
        );
      })
      .catch(() => {
        if (!cancelled) {
          setUpdateText("无法检测到版本更新数据");
        }
      });

    return () => {
      cancelled = true;
    };
  }, [appVersion]);

  return (
    <div className="container" id="container">
      <div className="TitleBar">
        <div
          className="settings-titlebar-drag"
          data-tauri-drag-region
          onDoubleClick={() => {
            void handleToggleWindowMaximize();
          }}
        >
          <img
            alt="app"
            className="settings-titlebar-legacy-icon"
            height="25"
            src="/legacy/assets/app.png"
            width="25"
          />
          <a className="settings-titlebar-legacy-title" id="Title">
            Kanban Desktop
          </a>
        </div>
        <div className="settings-window-controls">
          <button
            aria-label="最小化"
            className="settings-window-control"
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              void handleMinimizeWindow();
            }}
            type="button"
          >
            <svg
              aria-hidden="true"
              className="settings-window-control-icon"
              viewBox="0 0 10 10"
            >
              <path d="M1 5.5h8" />
            </svg>
          </button>
          <button
            aria-label={isWindowMaximized ? "还原" : "最大化"}
            className="settings-window-control"
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              void handleToggleWindowMaximize();
            }}
            type="button"
          >
            {isWindowMaximized ? (
              <svg
                aria-hidden="true"
                className="settings-window-control-icon settings-window-control-icon--restore"
                viewBox="0 0 10 10"
              >
                <path d="M3 1.5h5.5v5.5" />
                <path d="M1.5 3h5.5v5.5H1.5z" />
              </svg>
            ) : (
              <svg
                aria-hidden="true"
                className="settings-window-control-icon"
                viewBox="0 0 10 10"
              >
                <rect height="7" width="7" x="1.5" y="1.5" />
              </svg>
            )}
          </button>
          <button
            aria-label="关闭"
            className="settings-window-control settings-window-control--close"
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              void hideSettingsWindow();
            }}
            type="button"
          >
            <svg
              aria-hidden="true"
              className="settings-window-control-icon"
              viewBox="0 0 10 10"
            >
              <path d="M2 2l6 6" />
              <path d="M8 2L2 8" />
            </svg>
          </button>
        </div>
        <div className="settings-titlebar-actions">
          <button
            className="settings-titlebar-button"
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              handleRestoreDefaults();
            }}
            type="button"
          >
            恢复默认
          </button>
          <button
            className="settings-titlebar-button"
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              void hideSettingsWindow();
            }}
            type="button"
          >
            关闭
          </button>
        </div>
      </div>

      <button
        className="button settings-restore-floating"
        onClick={handleRestoreDefaults}
        type="button"
      >
        鎭㈠榛樿
      </button>

      <div className="setTab" id="setTab">
        <h3 style={{ marginLeft: 15, position: "absolute" }}>设置</h3>
        <div className="setTabBrickHighlight" id="setTabHighLight" style={HIGHLIGHT_STYLE[activeTab]} />
        <button
          className="setTabBrick"
          id="setTabA"
          onClick={() => setActiveTab("function")}
          style={{ right: 280 }}
          type="button"
        >
          <svg height="55%" viewBox="0 0 1024 1024">
            <path d="M682.666667 170.666667l21.333333 42.666666v320h128V213.333333l23.04-42.666666L832 64h-128l-21.333333 106.666667z" fill="#90A4AE" />
            <path d="M768 192c62.506667 0 64-128 64-128h-128s1.706667 128 64 128z" fill="#B0BEC5" />
            <path d="M680.746667 533.333333h174.506666l38.826667 183.253334a81.92 81.92 0 0 1 1.92 17.706666V874.666667a85.333333 85.333333 0 0 1-85.333333 85.333333h-85.333334a85.333333 85.333333 0 0 1-85.333333-85.333333v-140.373334a81.92 81.92 0 0 1 1.92-17.706666z" fill="#40A9FF" />
            <path d="M661.333333 448m21.333334 0l170.666666 0q21.333333 0 21.333334 21.333333l0 42.666667q0 21.333333-21.333334 21.333333l-170.666666 0q-21.333333 0-21.333334-21.333333l0-42.666667q0-21.333333 21.333334-21.333333Z" fill="#5C6BC0" />
            <path d="M234.666667 359.04V832a128 128 0 0 0 256 0V359.04zM362.666667 896a64 64 0 1 1 64-64 64 64 0 0 1-64 64z" fill="#FF9800" />
            <path d="M490.666667 410.666667H234.666667v45.44l256 87.893333v-133.333333z" fill="#EF6C00" />
            <path d="M466.986667 85.333333v209.92h-208.64V85.333333A234.666667 234.666667 0 0 0 128 294.186667 177.92 177.92 0 0 0 277.333333 469.333333a528 528 0 0 0 85.333334 7.253334 528 528 0 0 0 85.333333-7.253334 177.92 177.92 0 0 0 149.333333-175.36A234.666667 234.666667 0 0 0 466.986667 85.333333z" fill="#FF9800" />
          </svg>
          &nbsp;&nbsp;&nbsp;&nbsp;功能
        </button>
        <button
          className="setTabBrick"
          id="setTabB"
          onClick={() => setActiveTab("personalize")}
          style={{ right: 175 }}
          type="button"
        >
          <svg height="55%" viewBox="0 0 1024 1024">
            <path d="M114.0736 307.2l-1.4336 0.73728v418.33472L512 942.08V511.20128z" fill="#00000033" />
            <path d="M930.73408 302.72512L521.3184 92.16 128.50176 294.07232l-15.86176 8.2944L521.3184 501.76l4.79232-2.16064L931.84 303.45216v-0.3584l-1.10592-0.36864zM526.11072 499.6096L521.3184 501.76l4.79232-2.16064z" fill="#91D5FF" />
            <path d="M1006.40768 264.31488a68.21888 68.21888 0 0 0-29.04064-30.39232L548.00384 7.68a67.51232 67.51232 0 0 0-62.49472 0L56.50432 232.448a66.44736 66.44736 0 0 0-17.64352 15.74912 73.25696 73.25696 0 0 0-11.02848 14.27456A67.87072 67.87072 0 0 0 20.48 291.76832v439.33696a67.33824 67.33824 0 0 0 36.7616 59.31008l428.99456 224.79872c9.32864 5.29408 19.79392 8.31488 30.5152 8.78592h5.15072a64.53248 64.53248 0 0 0 26.10176-6.9632L976.9984 792.25856A67.33824 67.33824 0 0 0 1013.76 732.93824V291.76832a64.23552 64.23552 0 0 0-7.35232-27.45344z m-80.50688 39.90528l-404.3776 199.168-4.77184 2.56v427.25376L107.60192 719.02208V303.85152l15.81056-8.41728L516.75136 89.67168l408.04352 213.8112 1.10592 0.73728z" fill="#40A9FF" />
          </svg>
          &nbsp;&nbsp;&nbsp;个性化
        </button>
        <button
          className="setTabBrick"
          id="setTabC"
          onClick={() => setActiveTab("trial")}
          style={{ right: 70 }}
          type="button"
        >
          <svg height="55%" viewBox="0 0 1024 1024">
            <path d="M926.48448 781.15328l-272.97792-423.71072V160.03072h25.40544V92.16H350.1824v67.87072h25.43104v197.41184L102.62016 781.1584A97.792 97.792 0 0 0 184.9344 931.84h659.2512a97.76128 97.76128 0 0 0 82.29888-150.68672zM870.46656 848.384a29.33248 29.33248 0 0 1-26.28096 15.58528H184.9344a29.91104 29.91104 0 0 1-25.18016-46.08l283.8016-440.49408V160.03072h142.00832V377.3952l283.81184 440.48896a29.27104 29.27104 0 0 1 1.09056 30.49984z" fill="#5288F5" />
            <path d="M652.288 572.63104H376.832v-68.4544h275.456v68.4544z" fill="#F79C42" />
          </svg>
          &nbsp;&nbsp;&nbsp;实验室
        </button>
        <button
          className={`setTabBrickSmall${hasUpdate ? " has-update" : ""}`}
          id="setTabInfo"
          onClick={() => setActiveTab("info")}
          style={{ right: 20 }}
          type="button"
        >
          <svg height="55%" viewBox="0 0 1024 1024">
            <path
              d="M512 1024A512 512 0 1 1 512 0a512 512 0 0 1 0 1024zM448 448v384h128V448H448z m0-256v128h128V192H448z"
              fill={hasUpdate ? "#6ccb5f" : "#bbb"}
            />
          </svg>
        </button>
      </div>

      <div className="setpage" id="setpageA" style={{ display: activeTab === "function" ? "block" : "none" }}>
        <div className="setpageINNER">
          <h3>📱 工具栏设置</h3>
          <button className="button settings-save-button" onClick={saveSettings} type="button">
            保存并应用
          </button>
          <ToggleBrick checked={draft.showToolbar} label="显示工具栏" onChange={(checked) => patchDraft({ showToolbar: checked })} />
          <ToggleBrick checked={draft.noHideToolbar} label="不隐藏看板娘工具栏" onChange={(checked) => patchDraft({ noHideToolbar: checked })} />
          <ToggleBrick checked={draft.showMinimum} label="显示 最小化按钮" onChange={(checked) => patchDraft({ showMinimum: checked })} />
          <ToggleBrick checked={draft.showModelSwitch} label="显示 模型切换按钮" onChange={(checked) => patchDraft({ showModelSwitch: checked })} />
          <ToggleBrick checked={draft.showTextureSwitch} label="显示 材质切换按钮" onChange={(checked) => patchDraft({ showTextureSwitch: checked })} />
          <ToggleBrick checked={draft.showHitokotoSwitch} label="显示 一言切换按钮" onChange={(checked) => patchDraft({ showHitokotoSwitch: checked })} />
          <ToggleBrick checked={draft.showScreenShot} label="显示 看板娘截图按钮" onChange={(checked) => patchDraft({ showScreenShot: checked })} />
          <ToggleBrick checked={draft.showNightmode} label="显示 夜间模式按钮" onChange={(checked) => patchDraft({ showNightmode: checked })} />
          <ToggleBrick checked={draft.alwaysOnTop} label="窗口始终置顶" onChange={(checked) => patchDraft({ alwaysOnTop: checked })} />
          <ToggleBrick checked={draft.clickThrough} label="启用 点击穿透" subtitle="启用后需要通过托盘菜单关闭" onChange={(checked) => patchDraft({ clickThrough: checked })} />
        </div>
      </div>

      <div className="setpage" id="setpageB" style={{ display: activeTab === "personalize" ? "block" : "none" }}>
        <div className="setpageINNER">
          <h3>🧱 模型设置</h3>
          <button className="button settings-save-button" onClick={saveSettings} type="button">
            保存并应用
          </button>
          <ToggleBrick checked={draft.modelRandSwitch} label="模型随机切换" onChange={(checked) => patchDraft({ modelRandSwitch: checked })} />
          <ToggleBrick checked={draft.textureRandSwitch} label="材质随机切换" onChange={(checked) => patchDraft({ textureRandSwitch: checked })} />
          <ToggleBrick checked={draft.showHitokoto} label="显示一言" onChange={(checked) => patchDraft({ showHitokoto: checked })} />
          <ToggleBrick checked={draft.showWelcome} label="显示欢迎词" onChange={(checked) => patchDraft({ showWelcome: checked })} />
          <TextBrick label="自定义模型 API" onChange={(value) => patchDraft({ customAPI: value })} placeholder="输入自定义 API 地址" value={draft.customAPI} />

          <h3>🔮 悬浮球设置</h3>
          <div className="brickContainer settings-preview-brick">
            <div
              className="settings-bubble-preview"
              id="localBubbleCurrentPath"
              style={{
                backgroundImage: `url(${
                  draft.localBubblePath
                    ? convertFileSrc(draft.localBubblePath)
                    : "/legacy/assets/box.png"
                })`,
              }}
            />
            <button
              className="button"
              onClick={() => {
                void pickSingleFile(["png", "jpg", "jpeg", "webp"]).then((path) => {
                  if (path) {
                    patchDraft({ localBubblePath: path });
                  }
                });
              }}
              type="button"
            >
              选择文件
            </button>
          </div>
          <InfoBrick label="当前选定背景" value={draft.localBubblePath || "未选定"} />

          <h3>📢 日程通知设置</h3>
          <ToggleBrick checked={draft.CalendarAlert} label="启用自定义通知音" onChange={(checked) => patchDraft({ CalendarAlert: checked })} />
          <div className="brickContainer">
            已选择音频：
            <div className="fileInfo settings-audio-info" id="fileInfoAudioPath">
              {draft.fileInfoAudioPath || "未选择"}
            </div>
            <button
              className="button"
              onClick={() => {
                void pickSingleFile(["mp3", "wav", "ogg"]).then((path) => {
                  if (path) {
                    patchDraft({
                      CalendarAlert: true,
                      fileInfoAudioPath: path,
                    });
                  }
                });
              }}
              type="button"
            >
              选择音频
            </button>
          </div>

          <h3>
            📚 高级设置<a className="brickSubtitle settings-title-note"> 自定义更多高阶设置项</a>
          </h3>
          <TextBrick
            label="自定义搜索引擎"
            onChange={(value) => patchDraft({ customSearch: value })}
            placeholder="默认为 Bing"
            subtitle="输入搜索引擎 URL"
            value={draft.customSearch}
          />
          <ToggleBrick checked={true} disabled={true} label="高清晰度渲染" subtitle="使用 2x 放大后降采样使模型边缘更锐利" />
          <InfoBrick
            action={{
              label: "使用指南",
              onClick: () => {
                void openUrl(WIKI_PAGE);
              },
            }}
            label="编辑 waifu-tips 问候语"
            value="Tauri 版暂时保留原始配置，后续可接成内置编辑器"
          />
          <ToggleBrick checked={draft.enableAutoalign} label="启用看板娘自动回正" onChange={(checked) => patchDraft({ enableAutoalign: checked })} />
          <div className="brickContainer settings-danger-brick">
            <div>
              清除数据
              <br />
              <a className="brickSubtitle settings-danger-text">清除所有用户数据（谨慎操作）</a>
            </div>
            <button className="button_red settings-danger-button" onClick={handleClearData} type="button">
              清除所有数据
            </button>
          </div>
        </div>
      </div>

      <div className="setpage" id="setpageC" style={{ display: activeTab === "trial" ? "block" : "none" }}>
        <div className="setpageINNER">
          <h3>🧪 实验功能</h3>
          <button className="button settings-save-button" onClick={saveSettings} type="button">
            保存并应用
          </button>
          <div className="brickContainer settings-warning-brick">
            <svg height="20" viewBox="0 0 1024 1024" width="20">
              <path d="M510.032 93.09c-229.9 0-416.94 187.924-416.94 418.91 0 230.986 187.92 418.91 418.908 418.91 230.986 0 418.91-187.924 418.91-418.91 0-230.986-188.804-418.91-420.88-418.91z" fill="#fce100" />
              <path d="M558.546 723.78h-93.092v-93.09h93.092zM558.546 539.928h-93.092V302.546h93.092z" fill="#000" />
            </svg>
            <p style={{ fontSize: 15, fontWeight: "bold", marginLeft: 13 }}>这里的设置具有实验性</p>
          </div>
          <InfoBrick
            action={{
              label: "打开",
              onClick: () => {
                void handleOpenDevtools();
              },
            }}
            className="settings-note-brick"
            label="开发人员选项"
            value="打开主窗口、设置页和气泡窗的 DevTools"
          />
          <ToggleBrick checked={draft.unlimitedDrag} label="全屏任意拖拽" onChange={(checked) => patchDraft({ unlimitedDrag: checked })} />
          <ToggleBrick checked={draft.localModelLoad} label="启用本地模型文件加载" onChange={(checked) => patchDraft({ localModelLoad: checked })} />
          {SHOW_LOCAL_MODEL_CORE_NOTICE ? (
            <div className="brickContainer settings-note-brick settings-local-model-core-brick">
              <div className="settings-local-model-core-content">
                根据 Live2D Cubism EULA 许可，源码仓库默认不分发 Live2D Cubism Core 文件。若你需要在开发环境下加载
                Live2D V3 及以上本地模型，请前往
                <button
                  className="settings-inline-link"
                  onClick={() => {
                    void openUrl(CUBISM_CORE_URL);
                  }}
                  type="button"
                >
                  此链接
                </button>
                下载官方 JS 引擎文件，并放置到 public/legacy/cubism_v3/core/ 目录下。
              </div>
            </div>
          ) : null}
          <div className="brickContainer settings-model-file-brick">
            <div className="settings-model-file-content">
              选择本地模型文件
              <br />
              <a className="brickSubtitle settings-model-file-note">
                注意，请选择模型的 JSON 清单文件，如 model.json 或 xxx.model3.json
              </a>
            </div>
            <button
              className="button settings-model-file-button"
              onClick={() => {
                void pickSingleFile(["json"]).then((path) => {
                  if (path) {
                    patchDraft({
                      localModelLoad: true,
                      localModelPath: convertFileSrc(path),
                      localModelSourcePath: path,
                    });
                  }
                });
              }}
              type="button"
            >
              选择模型文件
            </button>
          </div>
          <div className="brickContainer">
            当前选定模型
            <div className="fileInfo settings-model-info">
              {draft.localModelSourcePath || "未选择"}
            </div>
          </div>
          <StepperBrick
            label="V3+ 模型缩放百分比"
            minusLabel="-"
            onChange={(value) => patchDraft({ localModelV3Scale: value })}
            onStep={(delta) => stepNumberField("localModelV3Scale", delta)}
            placeholder="输入缩放比率"
            plusLabel="+"
            value={draft.localModelV3Scale}
          />
          <StepperBrick
            label="V2 模型缩放百分比"
            minusLabel="-"
            onChange={(value) => patchDraft({ localModelV2Scale: value })}
            onStep={(delta) => stepNumberField("localModelV2Scale", delta)}
            placeholder="输入缩放比率"
            plusLabel="+"
            value={draft.localModelV2Scale}
          />
          <StepperBrick
            label="模型 X 轴偏移量"
            minusLabel="◀"
            onChange={(value) => patchDraft({ localModelV3Xaxis: value })}
            onStep={(delta) => stepNumberField("localModelV3Xaxis", delta)}
            placeholder="输入 X 轴偏移"
            plusLabel="▶"
            value={draft.localModelV3Xaxis}
          />
          <StepperBrick
            label="模型 Y 轴偏移量"
            minusLabel="▲"
            onChange={(value) => patchDraft({ localModelV3Yaxis: value })}
            onStep={(delta) => stepNumberField("localModelV3Yaxis", delta)}
            placeholder="输入 Y 轴偏移"
            plusLabel="▼"
            value={draft.localModelV3Yaxis}
          />

          <h3>💬 语言模型设置</h3>
          <ToggleBrick
            checked={draft.ChatGPTFunc}
            label="ChatGPT 对话支持"
            onChange={(checked) =>
              patchDraft({
                ChatGPTFunc: checked,
                OpenRouterFunc: checked ? false : draft.OpenRouterFunc,
              })
            }
            subtitle="启用后将优先使用 OpenAI 兼容接口"
          />
          <TextBrick label="ChatGPT API Key" onChange={(value) => patchDraft({ ChatgptKey: value })} placeholder="输入 API Key" value={draft.ChatgptKey} />
          <TextBrick
            label="ChatGPT API 地址"
            onChange={(value) => patchDraft({ openURL: value })}
            placeholder="若要自定义 API，请输入地址"
            subtitle="默认 API 地址为 OpenAI"
            value={draft.openURL}
          />
          <TextBrick
            label="GPT 模型名称"
            onChange={(value) => patchDraft({ AImodel: value })}
            placeholder="输入模型名称"
            subtitle="默认为 gpt-4.1-mini"
            value={draft.AImodel}
          />
          <TextBrick
            label="GPT 预置 Prompt"
            onChange={(value) => patchDraft({ prompt: value })}
            placeholder="输入初始 Prompt"
            subtitle="桌宠对话的系统提示词"
            value={draft.prompt}
          />
          <ToggleBrick
            checked={draft.OpenRouterFunc}
            label="OpenRouter AI 支持"
            onChange={(checked) =>
              patchDraft({
                ChatGPTFunc: checked ? false : draft.ChatGPTFunc,
                OpenRouterFunc: checked,
              })
            }
            subtitle="OpenRouter 启动将自动关闭 ChatGPT 支持"
          />
          <div className="brickContainer">
            <div>
              OpenRouter 控制台
              <br />
              <a className="brickSubtitle">了解并设置你的 OpenRouter 账户</a>
            </div>
            <button
              className="button"
              onClick={() => {
                void openUrl(OPENROUTER_ACCOUNT);
              }}
              style={{ right: 110, width: 80 }}
              type="button"
            >
              账号设置
            </button>
            <button
              className="button"
              onClick={() => {
                void openUrl(WIKI_PAGE);
              }}
              style={{ width: 80 }}
              type="button"
            >
              使用指南
            </button>
          </div>
          <TextBrick label="OpenRouter API Key" onChange={(value) => patchDraft({ OpenRouterKey: value })} placeholder="输入 API Key" value={draft.OpenRouterKey} />
        </div>
      </div>

      <div className="setpage" id="setpageInfo" style={{ display: activeTab === "info" ? "block" : "none" }}>
        <div className="setpageINNER">
          <h3>🚀 关于 Kanban Desktop</h3>
          <div style={{ textAlign: "center" }}>
            <img alt="App Info" height="84" src="/legacy/assets/app.png" width="84" />
          </div>
          <InfoBrick label="当前版本" value={`Kanban Desktop v${packageInfo.version}`} />
          <InfoBrick
            action={{
              label: "查看更新",
              onClick: () => {
                void openUrl(RELEASE_PAGE);
              },
            }}
            className={hasUpdate ? "settings-update-brick" : "settings-note-brick"}
            label="版本更新"
            value={updateText}
          />
          <InfoBrick label="Build Version" value="react-tauri2" />
          <InfoBrick label="Chromium 内核版本" value={chromeVersion} />
          <InfoBrick label="Original Project By" value="JimHan @ Zerolite Studio" />
          <InfoBrick label="Rebuilt with Tauri 2 By" value="rytte" />
          <div className="brickContainer settings-restore-brick">
            <div>
              恢复默认设置
              <br />
              <a className="brickSubtitle">将当前全部设置恢复为默认值</a>
            </div>
            <button
              className="button"
              onClick={() => {
                void handleRestoreDefaults();
              }}
              type="button"
            >
              恢复默认
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <SettingsApp />,
);
