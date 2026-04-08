import { convertFileSrc } from "@tauri-apps/api/core";
import {
  isPermissionGranted,
  requestPermission,
} from "@tauri-apps/plugin-notification";
import flatpickr from "flatpickr";
import type { Instance as FlatpickrInstance } from "flatpickr/dist/types/instance";
import type { CustomLocale } from "flatpickr/dist/types/locale";
import {
  startTransition,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type FormEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import "flatpickr/dist/flatpickr.min.css";
import "flatpickr/dist/themes/dark.css";
import "./App.css";
import {
  type ChatTurn,
  openSearchResult,
  runDeskPetConversation,
} from "./shared/ai";
import {
  captureLive2d,
  fetchHitokoto,
  getNextRemoteModel,
  getNextRemoteTexture,
  loadConfiguredModel,
} from "./shared/live2d";
import {
  clearSchedule,
  readSchedule,
  readSettings,
  subscribeSchedule,
  subscribeSettings,
  type DeskPetSchedule,
  type DeskPetSettings,
  updateSchedule,
  updateSettings,
} from "./shared/preferences";
import { ensureTray, syncTrayState } from "./shared/tray";
import {
  applyWindowBehavior,
  minimizeToBubble,
  placeMainWindow,
  quitApplication,
  showMainWindow,
  showSettingsWindow,
} from "./shared/windows";

const MODEL_TOUCH_LINES = [
  "轻一点啦，我还在认真站岗。",
  "今天也要一起把事情做完。",
  "需要我陪你冲刺一会儿吗？",
  "已经注意到你啦，别再戳了。",
  "如果累了，就先休息五分钟吧。",
];

const MODEL_HOVER_LINES = [
  "干嘛呢你，快把手拿开。",
  "我要生气了哦。",
  "鼠标放错地方了！",
  "跟我聊天吧~",
  "你要干嘛呀。",
  "别摸我，有什么好摸的。",
];

const HOVER_TIP_DURATION = 3000;
const HOVER_TIP_COOLDOWN_MS = 600;
const WINDOW_ENTER_TIP_COOLDOWN_MS = 1500;
const MINIMIZE_FAREWELL_DURATION = 1300;
const MINIMIZE_FAREWELL_MESSAGE = "我们还能再见面的吧…";
const HITOKOTO_IDLE_THRESHOLD_MS = 1000;
const HITOKOTO_IDLE_REQUEST_INTERVAL_MS = 30000;
const LLM_PENDING_MESSAGE = "我去帮你想想，马上回来告诉你哦……";
const WAIFU_DRAG_THRESHOLD_PX = 4;
const WAIFU_DRAG_SUPPRESS_CLICK_MS = 120;

const DEFAULT_REMINDER_ALERT_COUNT = 6;
const SCHEDULE_PICKER_STORAGE_FORMAT = "Y-m-d\\TH:i";

const SCHEDULE_PICKER_LOCALE: CustomLocale = {
  weekdays: {
    shorthand: ["日", "一", "二", "三", "四", "五", "六"],
    longhand: [
      "星期日",
      "星期一",
      "星期二",
      "星期三",
      "星期四",
      "星期五",
      "星期六",
    ],
  },
  months: {
    shorthand: [
      "1月",
      "2月",
      "3月",
      "4月",
      "5月",
      "6月",
      "7月",
      "8月",
      "9月",
      "10月",
      "11月",
      "12月",
    ],
    longhand: [
      "1月",
      "2月",
      "3月",
      "4月",
      "5月",
      "6月",
      "7月",
      "8月",
      "9月",
      "10月",
      "11月",
      "12月",
    ],
  },
  firstDayOfWeek: 1,
  ordinal: () => "",
  rangeSeparator: " 至 ",
  weekAbbreviation: "周",
  scrollTitle: "滚动切换",
  toggleTitle: "点击切换 12/24 小时制",
  yearAriaLabel: "年份",
  monthAriaLabel: "月份",
  hourAriaLabel: "小时",
  minuteAriaLabel: "分钟",
  amPM: ["上午", "下午"],
  time_24hr: true,
};

function getGreeting() {
  const hour = new Date().getHours();

  if (hour >= 5 && hour < 9) {
    return "早上好，先把今天最重要的一件事做掉吧。";
  }

  if (hour >= 9 && hour < 12) {
    return "上午状态正好，适合推进最难的任务。";
  }

  if (hour >= 12 && hour < 14) {
    return "中午啦，记得先吃饭，别空着肚子硬撑。";
  }

  if (hour >= 14 && hour < 18) {
    return "下午容易分神，我来陪你盯一眼进度。";
  }

  if (hour >= 18 && hour < 22) {
    return "晚上好，做完这一轮就可以安心放松了。";
  }

  return "已经很晚了，别忘了给自己留一点休息时间。";
}

function formatScheduleMoment(timestamp: number) {
  const targetDate = new Date(timestamp);
  const month = targetDate.getMonth() + 1;
  const day = targetDate.getDate();
  const hours = String(targetDate.getHours()).padStart(2, "0");
  const minutes = String(targetDate.getMinutes()).padStart(2, "0");

  return `${month}月${day}日${hours}:${minutes}`;
}

function formatScheduleText(schedule: DeskPetSchedule, now: number) {
  if (!schedule.title || !schedule.triggerAt) {
    return "当前没有安排的日程";
  }

  const triggerAt = new Date(schedule.triggerAt).getTime();

  if (!Number.isFinite(triggerAt)) {
    return "当前没有安排的日程";
  }

  const remainingMinutes = (triggerAt - now) / 60000;

  if (remainingMinutes > 0) {
    return `距日程提醒剩余 ${remainingMinutes.toFixed(1)} 分钟`;
  }

  return `日程将在${formatScheduleMoment(triggerAt)}提醒`;
}

function clampNightOpacity(value: number) {
  return Math.max(0, Math.min(0.95, Number(value.toFixed(2))));
}

function App() {
  const [settings, setSettings] = useState<DeskPetSettings>(() => readSettings());
  const [schedule, setSchedule] = useState<DeskPetSchedule>(() => readSchedule());
  const [message, setMessage] = useState("");
  const [messagePinned, setMessagePinned] = useState(false);
  const [toolboxOpen, setToolboxOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [isBusy, setIsBusy] = useState(false);
  const [answerText] = useState("");
  const [showAnswer, setShowAnswer] = useState(false);
  const [showSchedulePanel, setShowSchedulePanel] = useState(false);
  const [scheduleDraft, setScheduleDraft] = useState<DeskPetSchedule>(() =>
    readSchedule(),
  );
  const [conversation, setConversation] = useState<ChatTurn[]>([]);
  const [nightOpacity, setNightOpacity] = useState(0);
  const [dragHintVisible, setDragHintVisible] = useState(false);
  const [scheduleNow, setScheduleNow] = useState(() => Date.now());
  const [waifuDragging, setWaifuDragging] = useState(false);

  const messageTimerRef = useRef<number | null>(null);
  const messagePinnedRef = useRef(false);
  const reminderTimerRef = useRef<number | null>(null);
  const dragHintTimerRef = useRef<number | null>(null);
  const minimizeFarewellTimerRef = useRef<number | null>(null);
  const hitokotoAutoTimerRef = useRef<number | null>(null);
  const hitokotoLastActivityAtRef = useRef(Date.now());
  const reminderAudioRef = useRef<HTMLAudioElement | null>(null);
  const reminderNotificationRef = useRef<Notification | null>(null);
  const scheduleTitleInputRef = useRef<HTMLInputElement | null>(null);
  const scheduleTimeDisplayRef = useRef<HTMLInputElement | null>(null);
  const schedulePickerRef = useRef<FlatpickrInstance | null>(null);
  const waifuRef = useRef<HTMLDivElement | null>(null);
  const waifuDragStateRef = useRef({
    active: false,
    pointerId: -1,
    startX: 0,
    startY: 0,
  });
  const waifuDragSuppressClickUntilRef = useRef(0);
  const hoverTipStateRef = useRef({
    key: "",
    at: 0,
  });
  const windowEnterTipAtRef = useRef(0);

  const scheduleDescription = formatScheduleText(schedule, scheduleNow);
  const toolPanelVisible = toolboxOpen;

  const dismissMessage = useEffectEvent(() => {
    if (messageTimerRef.current) {
      window.clearTimeout(messageTimerRef.current);
      messageTimerRef.current = null;
    }

    messagePinnedRef.current = false;
    setMessagePinned(false);
    setMessage("");
  });

  const showMessage = useEffectEvent(
    (nextMessage: string, duration = 4200, locked = false) => {
      if (!locked && messagePinnedRef.current) {
        return;
      }

      if (messageTimerRef.current) {
        window.clearTimeout(messageTimerRef.current);
        messageTimerRef.current = null;
      }

      setMessage(nextMessage);

      if (locked) {
        messagePinnedRef.current = true;
        setMessagePinned(true);
        return;
      }

      messagePinnedRef.current = false;
      setMessagePinned(false);
      messageTimerRef.current = window.setTimeout(() => {
        messagePinnedRef.current = false;
        setMessagePinned(false);
        setMessage("");
        messageTimerRef.current = null;
      }, duration);
    },
  );

  const revealDragHint = useEffectEvent(() => {
    if (dragHintTimerRef.current) {
      window.clearTimeout(dragHintTimerRef.current);
    }

    setDragHintVisible(true);
    dragHintTimerRef.current = window.setTimeout(() => {
      setDragHintVisible(false);
    }, 3000);
  });

  const setWaifuDragOffset = useEffectEvent((x: number, y: number) => {
    const waifuElement = waifuRef.current;

    if (!waifuElement) {
      return;
    }

    waifuElement.style.setProperty("--waifu-drag-x", `${x}px`);
    waifuElement.style.setProperty("--waifu-drag-y", `${y}px`);
  });

  const resetWaifuDrag = useEffectEvent(() => {
    waifuDragStateRef.current = {
      active: false,
      pointerId: -1,
      startX: 0,
      startY: 0,
    };
    setWaifuDragging(false);
    setWaifuDragOffset(0, 0);
  });

  const handleWaifuPointerDown = useEffectEvent(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (!settings.unlimitedDrag || event.button !== 0) {
        return;
      }

      const target = event.target as HTMLElement | null;

      if (
        target?.closest(
          "button, input, textarea, select, form, #GlobalDragLine, #NLPAnswerBox, #NLPInfinite, #NLPAsk, .waifu-tool-stack",
        )
      ) {
        return;
      }

      waifuDragStateRef.current = {
        active: false,
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
      };
    },
  );

  const handleWaifuPointerMove = useEffectEvent(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (waifuDragStateRef.current.pointerId !== event.pointerId) {
        return;
      }

      const offsetX = event.clientX - waifuDragStateRef.current.startX;
      const offsetY = event.clientY - waifuDragStateRef.current.startY;

      if (
        !waifuDragStateRef.current.active &&
        Math.hypot(offsetX, offsetY) < WAIFU_DRAG_THRESHOLD_PX
      ) {
        return;
      }

      if (!waifuDragStateRef.current.active) {
        waifuDragStateRef.current.active = true;
        setWaifuDragging(true);
        if (!event.currentTarget.hasPointerCapture(event.pointerId)) {
          event.currentTarget.setPointerCapture(event.pointerId);
        }
      }

      setWaifuDragOffset(offsetX, offsetY);
      event.preventDefault();
    },
  );

  const handleWaifuPointerUp = useEffectEvent(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (waifuDragStateRef.current.pointerId !== event.pointerId) {
        return;
      }

      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }

      if (waifuDragStateRef.current.active) {
        waifuDragSuppressClickUntilRef.current =
          Date.now() + WAIFU_DRAG_SUPPRESS_CLICK_MS;
      }

      resetWaifuDrag();
    },
  );

  const showHoverTip = useEffectEvent(
    (key: string, tip: string | string[], duration = HOVER_TIP_DURATION) => {
      const now = Date.now();

      if (
        hoverTipStateRef.current.key === key &&
        now - hoverTipStateRef.current.at < HOVER_TIP_COOLDOWN_MS
      ) {
        return;
      }

      hoverTipStateRef.current = {
        key,
        at: now,
      };

      const text = Array.isArray(tip)
        ? tip[Math.floor(Math.random() * tip.length)]
        : tip;

      showMessage(text, duration);
    },
  );

  const handleWindowMouseEnter = useEffectEvent(() => {
    if (!settings.showWelcome) {
      return;
    }

    const now = Date.now();

    if (now - windowEnterTipAtRef.current < WINDOW_ENTER_TIP_COOLDOWN_MS) {
      return;
    }

    windowEnterTipAtRef.current = now;
    showMessage(getGreeting(), 4200);
  });

  const stopReminderAudio = useEffectEvent(() => {
    const activeAudio = reminderAudioRef.current;

    if (!activeAudio) {
      return;
    }

    activeAudio.pause();
    activeAudio.currentTime = 0;
    reminderAudioRef.current = null;
  });

  const closeReminderNotification = useEffectEvent(() => {
    const activeNotification = reminderNotificationRef.current;

    if (!activeNotification) {
      return;
    }

    reminderNotificationRef.current = null;
    activeNotification.onclick = null;
    activeNotification.onclose = null;
    activeNotification.close();
  });

  const stopReminderFeedback = useEffectEvent(() => {
    closeReminderNotification();
    stopReminderAudio();
  });

  const playReminderSound = useEffectEvent(async () => {
    const audioCandidates = [
      ...(settings.CalendarAlert && settings.fileInfoAudioPath.trim()
        ? [convertFileSrc(settings.fileInfoAudioPath.trim())]
        : []),
      `/legacy/alerts/alert${Math.floor(Math.random() * DEFAULT_REMINDER_ALERT_COUNT)}.mp3`,
    ];

    for (const source of audioCandidates) {
      const audio = new Audio(source);
      reminderAudioRef.current = audio;
      audio.onended = () => {
        if (reminderAudioRef.current === audio) {
          reminderAudioRef.current = null;
        }
      };

      try {
        await audio.play();
        return;
      } catch {
        if (reminderAudioRef.current === audio) {
          reminderAudioRef.current = null;
        }
      }
    }
  });
  const notifyReminder = useEffectEvent(async (title: string) => {
    let granted = await isPermissionGranted();

    if (!granted) {
      const permission = await requestPermission();
      granted = permission === "granted";
    }

    if (!granted || typeof Notification === "undefined") {
      return;
    }

    closeReminderNotification();

    const notification = new Notification("桌宠提醒", {
      body: title,
    });

    notification.onclick = () => {
      if (reminderNotificationRef.current === notification) {
        reminderNotificationRef.current = null;
      }
      notification.onclose = null;
      stopReminderAudio();
      void showMainWindow();
      notification.close();
    };

    notification.onclose = () => {
      if (reminderNotificationRef.current === notification) {
        reminderNotificationRef.current = null;
      }
      stopReminderAudio();
    };

    reminderNotificationRef.current = notification;
  });
  const triggerReminder = useEffectEvent(async (nextSchedule: DeskPetSchedule) => {
    if (!nextSchedule.title) {
      return;
    }

    showMessage(`提醒你一下：${nextSchedule.title}`, 6000);
    stopReminderFeedback();
    await playReminderSound();
    await notifyReminder(nextSchedule.title);
    clearSchedule();
  });

  const scheduleReminder = useEffectEvent((nextSchedule: DeskPetSchedule) => {
    if (reminderTimerRef.current) {
      window.clearTimeout(reminderTimerRef.current);
    }

    if (!nextSchedule.triggerAt || !nextSchedule.title) {
      return;
    }

    const triggerAt = new Date(nextSchedule.triggerAt).getTime();
    const delay = triggerAt - Date.now();

    if (delay <= 0) {
      void triggerReminder(nextSchedule);
      return;
    }

    reminderTimerRef.current = window.setTimeout(() => {
      void triggerReminder(nextSchedule);
    }, delay);
  });

  const handleNightHotkey = useEffectEvent((event: KeyboardEvent) => {
    if (!event.altKey) {
      return;
    }

    if (event.key === "x" || event.key === "X") {
      if (nightOpacity > 0) {
        setNightOpacity(0);
        showMessage("感觉一切都亮起来了。", 2600);
      }
      return;
    }

    if (event.key === "ArrowUp") {
      setNightOpacity((current) => clampNightOpacity(current - 0.05));
      return;
    }

    if (event.key === "ArrowDown") {
      setNightOpacity((current) => clampNightOpacity(current + 0.05));
    }
  });

  const handleMinimizeToBubble = useEffectEvent(() => {
    if (minimizeFarewellTimerRef.current) {
      return;
    }

    showMessage(MINIMIZE_FAREWELL_MESSAGE, MINIMIZE_FAREWELL_DURATION);
    minimizeFarewellTimerRef.current = window.setTimeout(() => {
      minimizeFarewellTimerRef.current = null;
      void minimizeToBubble();
    }, MINIMIZE_FAREWELL_DURATION);
  });

  useEffect(() => {
    const unsubscribeSettings = subscribeSettings((nextSettings) => {
      startTransition(() => {
        setSettings(nextSettings);
      });
    });

    const unsubscribeSchedule = subscribeSchedule((nextSchedule) => {
      setSchedule(nextSchedule);
      setScheduleDraft(nextSchedule);
      scheduleReminder(nextSchedule);
    });

    scheduleReminder(readSchedule());

    return () => {
      unsubscribeSettings();
      unsubscribeSchedule();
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
    if (!schedule.triggerAt) {
      return;
    }

    setScheduleNow(Date.now());

    const timer = window.setInterval(() => {
      setScheduleNow(Date.now());
    }, 30000);

    return () => {
      window.clearInterval(timer);
    };
  }, [schedule.triggerAt]);

  useEffect(() => {
    if (!showSchedulePanel) {
      return;
    }

    scheduleTitleInputRef.current?.focus();
  }, [showSchedulePanel]);

  useEffect(() => {
    const scheduleInput = scheduleTimeDisplayRef.current;

    if (!scheduleInput) {
      return;
    }

    const picker = flatpickr(scheduleInput, {
      allowInput: false,
      ariaDateFormat: "Y年m月d日 H:i",
      clickOpens: true,
      dateFormat: "Y-m-d H:i",
      disableMobile: true,
      enableTime: true,
      locale: SCHEDULE_PICKER_LOCALE,
      minDate: "today",
      minuteIncrement: 1,
      monthSelectorType: "static",
      time_24hr: true,
      onChange: (selectedDates, _dateStr, instance) => {
        const nextTriggerAt = selectedDates[0]
          ? instance.formatDate(selectedDates[0], SCHEDULE_PICKER_STORAGE_FORMAT)
          : "";

        setScheduleDraft((current) =>
          current.triggerAt === nextTriggerAt
            ? current
            : {
                ...current,
                triggerAt: nextTriggerAt,
              },
        );
      },
      onReady: (_selectedDates, _dateStr, instance) => {
        instance.calendarContainer.classList.add("schedule-picker-calendar");
      },
    });

    schedulePickerRef.current = picker;

    return () => {
      picker.destroy();
      if (schedulePickerRef.current === picker) {
        schedulePickerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    const picker = schedulePickerRef.current;

    if (!picker) {
      return;
    }

    if (!scheduleDraft.triggerAt) {
      picker.clear(false);
      return;
    }

    picker.setDate(
      scheduleDraft.triggerAt,
      false,
      SCHEDULE_PICKER_STORAGE_FORMAT,
    );
  }, [scheduleDraft.triggerAt]);

  useEffect(() => {
    void placeMainWindow();
    if (readSettings().showWelcome) {
      showMessage(getGreeting(), 5200);
    }
  }, []);

  useEffect(() => {
    void applyWindowBehavior(settings);
    void syncTrayState(settings);
  }, [settings.alwaysOnTop, settings.clickThrough]);

  useEffect(() => {
    const trayActions = {
      openSettings: async () => {
        await showSettingsWindow();
      },
      quit: async () => {
        await quitApplication();
      },
      showMain: async () => {
        await showMainWindow();
      },
      toggleAlwaysOnTop: async () => {
        updateSettings({ alwaysOnTop: !readSettings().alwaysOnTop });
      },
      toggleClickThrough: async () => {
        updateSettings({ clickThrough: !readSettings().clickThrough });
      },
    };

    void ensureTray(settings, trayActions);
  }, [settings.alwaysOnTop, settings.clickThrough]);

  useEffect(() => {
    let cancelled = false;

    setIsBusy(true);

    void loadConfiguredModel(settings)
      .then(() => {
        if (!cancelled && settings.showWelcome) {
          showMessage(
            settings.localModelLoad && settings.localModelSourcePath
              ? `已加载本地模型：${settings.localModelSourcePath.split(/[\\/]/).pop()}`
              : "模型已经就位，可以开始今天的工作了。",
            3600,
          );
        }
      })
      .catch((error) => {
        if (!cancelled) {
          showMessage(
            error instanceof Error ? error.message : "模型加载失败了。",
            5600,
          );
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsBusy(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    settings.customAPI,
    settings.localModelLoad,
    settings.localModelPath,
    settings.localModelSourcePath,
    settings.localModelV2Scale,
    settings.localModelV3Scale,
    settings.localModelV3Xaxis,
    settings.localModelV3Yaxis,
    settings.modelId,
    settings.modelTexturesId,
    settings.showWelcome,
  ]);

  const requestAutoHitokoto = useEffectEvent(() => {
    if (document.visibilityState === "visible" && !message) {
      void fetchHitokoto()
        .then((text) => {
          showMessage(text, 5200);
        })
        .catch(() => {
        });
    }
  });

  useEffect(() => {
    if (!settings.showHitokoto) {
      return;
    }

    const stopAutoHitokoto = () => {
      if (hitokotoAutoTimerRef.current) {
        window.clearInterval(hitokotoAutoTimerRef.current);
        hitokotoAutoTimerRef.current = null;
      }
    };

    const recordActivity = () => {
      hitokotoLastActivityAtRef.current = Date.now();
      stopAutoHitokoto();
    };

    hitokotoLastActivityAtRef.current = Date.now();

    const idleCheckTimer = window.setInterval(() => {
      const idleFor = Date.now() - hitokotoLastActivityAtRef.current;

      if (
        idleFor >= HITOKOTO_IDLE_THRESHOLD_MS &&
        !hitokotoAutoTimerRef.current
      ) {
        hitokotoAutoTimerRef.current = window.setInterval(
          requestAutoHitokoto,
          HITOKOTO_IDLE_REQUEST_INTERVAL_MS,
        );
      }
    }, 1000);

    window.addEventListener("mousemove", recordActivity);
    window.addEventListener("keydown", recordActivity);

    return () => {
      window.removeEventListener("mousemove", recordActivity);
      window.removeEventListener("keydown", recordActivity);
      window.clearInterval(idleCheckTimer);
      stopAutoHitokoto();
    };
  }, [settings.showHitokoto]);

  useEffect(() => {
    const listener = (event: KeyboardEvent) => {
      handleNightHotkey(event);
    };

    window.addEventListener("keydown", listener);
    return () => {
      window.removeEventListener("keydown", listener);
    };
  }, []);

  useEffect(() => {
    return () => {
      if (messageTimerRef.current) {
        window.clearTimeout(messageTimerRef.current);
      }
      if (reminderTimerRef.current) {
        window.clearTimeout(reminderTimerRef.current);
      }
      if (dragHintTimerRef.current) {
        window.clearTimeout(dragHintTimerRef.current);
      }
      if (minimizeFarewellTimerRef.current) {
        window.clearTimeout(minimizeFarewellTimerRef.current);
      }
      if (reminderAudioRef.current) {
        reminderAudioRef.current.pause();
        reminderAudioRef.current.currentTime = 0;
        reminderAudioRef.current = null;
      }
      if (reminderNotificationRef.current) {
        reminderNotificationRef.current.onclick = null;
        reminderNotificationRef.current.onclose = null;
        reminderNotificationRef.current.close();
        reminderNotificationRef.current = null;
      }
    };
  }, []);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedQuery = query.trim();

    if (!trimmedQuery || isBusy) {
      return;
    }

    setIsBusy(true);
    setQuery("");

    try {
      if (settings.NLPChange === "Search") {
        await openSearchResult(trimmedQuery, settings);
        showMessage(`已经帮你打开搜索：${trimmedQuery}`, 3200);
        setShowAnswer(false);
        return;
      }

      if (!settings.ChatGPTFunc && !settings.OpenRouterFunc) {
        showMessage("当前是对话模式，但还没在设置页启用 AI 服务。", 4200);
        return;
      }

      const nextConversation: ChatTurn[] = [
        ...(conversation.length
          ? conversation
          : [
              {
                content: settings.prompt,
                role: "system" as const,
              } satisfies ChatTurn,
            ]),
        {
          content: trimmedQuery,
          role: "user" as const,
        } satisfies ChatTurn,
      ];

      showMessage(LLM_PENDING_MESSAGE, 4200, true);

      const reply = await runDeskPetConversation(
        trimmedQuery,
        settings,
        nextConversation,
      );

      setConversation([
        ...nextConversation,
        {
          content: reply,
          role: "assistant" as const,
        } satisfies ChatTurn,
      ]);
      setShowAnswer(false);
      showMessage(reply, 5200, true);
    } catch (error) {
      showMessage(
        error instanceof Error ? error.message : "这次请求没有成功。",
        5200,
        true,
      );
    } finally {
      setIsBusy(false);
    }
  };

  const handleToggleMode = () => {
    updateSettings({
      NLPChange: settings.NLPChange === "Search" ? "NLP" : "Search",
    });
    showMessage(
      settings.NLPChange === "Search"
        ? "已经切回对话模式。"
        : "已经切到搜索模式。",
      2400,
    );
  };

  const handleSwitchModel = async () => {
    setIsBusy(true);
    try {
      const nextModel = await getNextRemoteModel(settings);
      updateSettings({
        localModelLoad: false,
        modelId: nextModel.modelId,
        modelTexturesId: nextModel.textureId,
      });
      showMessage(nextModel.message, 3400);
    } catch (error) {
      showMessage(
        error instanceof Error ? error.message : "模型切换失败了。",
        4200,
      );
    } finally {
      setIsBusy(false);
    }
  };

  const handleSwitchTexture = async () => {
    setIsBusy(true);
    try {
      const nextTexture = await getNextRemoteTexture(settings);
      updateSettings({
        localModelLoad: false,
        modelTexturesId: nextTexture.textureId,
      });
      showMessage(nextTexture.message, 3200);
    } catch (error) {
      showMessage(
        error instanceof Error ? error.message : "外观切换失败了。",
        4200,
      );
    } finally {
      setIsBusy(false);
    }
  };

  const handleHitokoto = async () => {
    try {
      showMessage(await fetchHitokoto(), 5200);
    } catch (error) {
      showMessage(
        error instanceof Error ? error.message : "一言加载失败了。",
        3600,
      );
    }
  };

  const handleScreenshot = () => {
    try {
      captureLive2d("kanban.png");
      showMessage("截图请求已经发出啦。", 2600);
    } catch (error) {
      showMessage(
        error instanceof Error ? error.message : "截图失败了。",
        3200,
      );
    }
  };

  const handleScheduleSave = () => {
    if (!scheduleDraft.title.trim() || !scheduleDraft.triggerAt.trim()) {
      showMessage("提醒内容和时间都要填一下。", 2600);
      return;
    }

    const triggerAt = new Date(scheduleDraft.triggerAt).getTime();

    if (!Number.isFinite(triggerAt) || triggerAt <= Date.now()) {
      showMessage("请输入有效的时间！", 2600);
      return;
    }

    updateSchedule({
      title: scheduleDraft.title.trim(),
      triggerAt: scheduleDraft.triggerAt,
    });
    setShowSchedulePanel(false);
    showMessage(`日程将在${formatScheduleMoment(triggerAt)}提醒`, 3200);
  };

  const handleScheduleClear = () => {
    clearSchedule();
    setScheduleDraft({
      title: "",
      triggerAt: "",
    });
    showMessage("提醒已经清掉了。", 2400);
  };

  const openSchedulePicker = () => {
    schedulePickerRef.current?.open();
  };

  const handleNightMode = () => {
    if (nightOpacity > 0) {
      setNightOpacity(0);
      showMessage("夜间模式已关闭。", 2600);
      return;
    }

    setNightOpacity(0.3);
    showMessage(
      "夜间模式已开启，按 Alt+上 提高亮度，Alt+下 降低亮度，Alt+X 关闭。",
      5200,
    );
  };

  return (
    <main className="main-shell" onMouseEnter={handleWindowMouseEnter}>
      <div
        className={`global-drag-line${dragHintVisible ? " is-visible" : ""}${
          settings.unlimitedDrag ? "" : " is-hidden"
        }`}
        data-tauri-drag-region
        id="GlobalDragLine"
        onMouseEnter={revealDragHint}
      >
        <div className="GlobalDragLine" />
      </div>

      <div className="night-cover" style={{ opacity: nightOpacity }} />

      <div
        className={`waifu${settings.unlimitedDrag ? " is-draggable" : ""}${
          waifuDragging ? " is-dragging" : ""
        }`}
        id="NLP0"
        onPointerCancel={handleWaifuPointerUp}
        onPointerDown={handleWaifuPointerDown}
        onPointerMove={handleWaifuPointerMove}
        onPointerUp={handleWaifuPointerUp}
        ref={waifuRef}
      >
        <div
          className={`waifu-tips${message ? " is-visible" : " is-hidden"}${messagePinned ? " is-pinned" : ""}`}
          id="NLPAnswerBox"
        >
          {messagePinned ? (
            <button
              aria-label="关闭对话气泡"
              className="waifu-tips-close fui-cross"
              onClick={dismissMessage}
              type="button"
            />
          ) : null}
          <div className="waifu-tips-content">{message || "\u00a0"}</div>
        </div>

        <div id="live2ds">
          <canvas
            className="live2d"
            height={720}
            id="live2d"
            onMouseEnter={() => {
              showHoverTip("live2d-canvas", MODEL_HOVER_LINES, 2600);
            }}
            onClick={() => {
              if (Date.now() < waifuDragSuppressClickUntilRef.current) {
                return;
              }

              const randomLine =
                MODEL_TOUCH_LINES[
                  Math.floor(Math.random() * MODEL_TOUCH_LINES.length)
                ];
              showMessage(randomLine, 2600);
            }}
            width={600}
          />
        </div>

        <div
          className="NLPInfinite"
          id="NLPInfinite"
          style={{ display: showSchedulePanel ? "block" : "none" }}
        >
          <button
            aria-label="关闭提醒面板"
            className="legacy-close-button"
            onMouseEnter={() => {
              showHoverTip("schedule-close", "先把提醒面板收起来吗？");
            }}
            onClick={() => setShowSchedulePanel(false)}
            type="button"
          >
            <svg
              aria-hidden="true"
              height="22"
              viewBox="0 0 1024 1024"
              width="22"
            >
              <path
                d="M785.92 361.984H517.12V243.2c0-27.136-36.864-65.536-76.8-30.208-39.936 34.816-220.672 225.28-245.248 249.344-28.672 28.672-21.504 76.288 0 98.304 24.064 24.576 205.312 215.552 245.248 250.368 39.936 35.328 76.8-3.072 76.8-30.208v-118.784h268.8c33.792 0 61.44-27.648 61.44-61.44V423.424c0-33.792-27.136-61.44-61.44-61.44z"
                fill="#ffffff"
              />
            </svg>
          </button>

          <div className="legacy-schedule-panel">
            <div id="timesetHeader" />
            <div id="TimeDisplay">{scheduleDescription}</div>
            <input
              className="timeset"
              id="contextset"
              ref={scheduleTitleInputRef}
              onMouseEnter={() => {
                showHoverTip("schedule-title", "认真记下来，我会按时提醒你。");
              }}
              onChange={(event) =>
                setScheduleDraft((current) => ({
                  ...current,
                  title: event.currentTarget.value,
                }))
              }
              placeholder="输入你的日程内容"
              type="text"
              value={scheduleDraft.title}
            />
            <div className="timeset-picker">
              <input
                aria-label="选择提醒时间"
                className="timeset timeset--display"
                id="timeset"
                onMouseEnter={() => {
                  showHoverTip("schedule-time", "在这里选提醒时间。");
                }}
                onClick={openSchedulePicker}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    openSchedulePicker();
                  }
                }}
                placeholder="输入你想提示的时间"
                readOnly
                ref={scheduleTimeDisplayRef}
                type="text"
              />
              <button
                aria-label="打开日期时间选择器"
                className="timeset-picker-button"
                onMouseEnter={() => {
                  showHoverTip("schedule-time-picker", "点这里挑个提醒时间。");
                }}
                onClick={openSchedulePicker}
                type="button"
              >
                <svg
                  aria-hidden="true"
                  height="14"
                  viewBox="0 0 1024 1024"
                  width="14"
                >
                  <path
                    d="M725.333333 128v42.666667H298.666667V128h-85.333334v42.666667H128v725.333333h768V170.666667h-85.333333V128h-85.333334zM810.666667 810.666667H213.333333V384h597.333334v426.666667zM298.666667 298.666667V256h426.666666v42.666667H298.666667z"
                    fill="currentColor"
                  />
                </svg>
              </button>
            </div>
            <div className="legacy-schedule-actions">
              <button
                aria-label="保存提醒"
                className="timesetButton"
                id="timesetButton"
                onMouseEnter={() => {
                  showHoverTip("schedule-save", "确认后我会按时提醒你。");
                }}
                onClick={handleScheduleSave}
                type="button"
              />
              <button
                aria-label="清空提醒"
                className="timeresetButton"
                id="timeresetButton"
                onMouseEnter={() => {
                  showHoverTip("schedule-clear", "要把当前提醒清掉吗？");
                }}
                onClick={handleScheduleClear}
                type="button"
              />
            </div>
          </div>
        </div>

        <div
          className={`NLPask${showAnswer ? " is-open" : ""}`}
          id="NLPask"
          style={{ display: showAnswer ? "block" : "none" }}
        >
          <button
            aria-label="鍏抽棴鍥炵瓟"
            className="legacy-answer-close fui-cross"
            onMouseEnter={() => {
              showHoverTip("answer-close", "先把这条回答收起来吗？");
            }}
            onClick={() => setShowAnswer(false)}
            type="button"
          />
          <div className="legacy-answer-body">{answerText}</div>
        </div>

        <div className="NLPAsk" id="NLPx">
          <form className="AskBox legacy-ask-form" id="AskBox" onSubmit={handleSubmit}>
            <input
              autoComplete="off"
              id="nlp"
              onMouseEnter={() => {
                showHoverTip(
                  "nlp-input",
                  settings.NLPChange === "Search"
                    ? "找不到想看的内容？搜索看看吧。"
                    : "与我聊天吧ヾ(•ω•`)o",
                );
              }}
              onChange={(event) => setQuery(event.currentTarget.value)}
              placeholder={
                settings.NLPChange === "Search"
                  ? "输入你想搜索的内容"
                  : "输入你想说的话"
              }
              value={query}
            />
            <button
              aria-label={
                settings.NLPChange === "Search" ? "切换到对话模式" : "切换到搜索模式"
              }
              className={`legacy-mode-toggle ${
                settings.NLPChange === "Search" ? "fui-home" : "fui-ask"
              }`}
              onMouseEnter={() => {
                showHoverTip(
                  "mode-toggle",
                  settings.NLPChange === "Search"
                    ? "要切回对话模式吗？"
                    : "想切到搜索模式看看吗？",
                );
              }}
              onClick={handleToggleMode}
              type="button"
            />
            <button className="legacy-hidden-submit" disabled={isBusy} type="submit" />
          </form>
        </div>

        {settings.showToolbar ? (
          <div
            className={`waifu-tool-stack${
              settings.noHideToolbar ? " is-persistent" : ""
            }`}
          >
            <div className="waifu-tool waifu-tool--dock" id="WAIFUTOOL ICON">
              <button
                aria-label={toolPanelVisible ? "收起工具栏" : "展开工具栏"}
                className="legacy-tool-button fui-toolicon"
                onMouseEnter={() => {
                  showHoverTip("tool-toggle", "看看有什么小工具吧！");
                }}
                onClick={() => setToolboxOpen((current) => !current)}
                type="button"
              />
              <button
                aria-label="打开提醒面板"
                className="legacy-tool-button fui-eyeProtInfo"
                onMouseEnter={() => {
                  showHoverTip("schedule-panel-open", "让我提醒你的预定日程吧！");
                }}
                onClick={() => setShowSchedulePanel(true)}
                type="button"
              />
              {settings.showMinimum ? (
                <button
                  aria-label="最小化到气泡"
                  className="legacy-tool-button fui-cross"
                  onMouseEnter={() => {
                    showHoverTip(
                      "minimize-to-bubble",
                      "(o゜▽゜)o☆要进入专注模式吗？专注模式下，看板娘会缩到右下角悬浮球，避免挡住屏幕~",
                      3600,
                    );
                  }}
                  onClick={() => {
                    handleMinimizeToBubble();
                  }}
                  type="button"
                />
              ) : null}
            </div>

            <div
              className={`waifu-tool waifu-tool--panel${
                toolPanelVisible ? " is-open" : ""
              }`}
              id="NLP2"
            >
              {settings.showHitokotoSwitch ? (
                <button
                  aria-label="鏄剧ず涓€瑷€"
                  className="legacy-tool-button fui-chat"
                  onMouseEnter={() => {
                    showHoverTip(
                      "tool-hitokoto",
                      "一言一语，一颦一笑。一字一句，一颗赛艇。",
                    );
                  }}
                  onClick={() => {
                    void handleHitokoto();
                  }}
                  type="button"
                />
              ) : null}
              {settings.showModelSwitch ? (
                <button
                  aria-label="鍒囨崲妯″瀷"
                  className="legacy-tool-button fui-eye"
                  onMouseEnter={() => {
                    showHoverTip("tool-model", "嗯··· 要切换看板娘吗？");
                  }}
                  onClick={() => {
                    void handleSwitchModel();
                  }}
                  type="button"
                />
              ) : null}
              {settings.showTextureSwitch ? (
                <button
                  aria-label="鍒囨崲鏉愯川"
                  className="legacy-tool-button fui-user"
                  onMouseEnter={() => {
                    showHoverTip("tool-texture", "喜欢换装 Play 吗？");
                  }}
                  onClick={() => {
                    void handleSwitchTexture();
                  }}
                  type="button"
                />
              ) : null}
              {settings.showScreenShot ? (
                <button
                  aria-label="鎴浘"
                  className="legacy-tool-button fui-photo"
                  onMouseEnter={() => {
                    showHoverTip("tool-screenshot", "要拍张纪念照片吗？");
                  }}
                  onClick={handleScreenshot}
                  type="button"
                />
              ) : null}
              {settings.showNightmode ? (
                <button
                  aria-label={nightOpacity > 0 ? "关闭夜间模式" : "开启夜间模式"}
                  className="legacy-tool-button fui-moon"
                  onMouseEnter={() => {
                    showHoverTip(
                      "tool-night",
                      nightOpacity > 0
                        ? "夜间模式已经开着了，再点一次就关闭。"
                        : "深夜时要爱护眼睛呀，点击开启夜间模式~",
                    );
                  }}
                  onClick={handleNightMode}
                  type="button"
                />
              ) : null}
              <button
                aria-label="鎵撳紑璁剧疆"
                className="legacy-tool-button fui-Set"
                onMouseEnter={() => {
                  showHoverTip("tool-settings", "要打开设置吗？");
                }}
                onClick={() => {
                  void showSettingsWindow();
                }}
                type="button"
              />
            </div>
          </div>
        ) : null}
      </div>
    </main>
  );
}

export default App;

