use serde::{Deserialize, Serialize};
use tauri::{
    image::Image,
    menu::{CheckMenuItem, IconMenuItem, MenuBuilder, MenuEvent},
    tray::{MouseButton, MouseButtonState, TrayIcon, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, State, Theme, WebviewUrl,
    WebviewWindowBuilder,
};
use tauri_plugin_dialog::{DialogExt, MessageDialogKind};
use tauri_plugin_opener::OpenerExt;

const TRAY_ID: &str = "deskpet-main-tray";
const TRAY_MENU_HEADER: &str = "tray-header";
const TRAY_MENU_OPEN_SETTINGS: &str = "tray-open-settings";
const TRAY_MENU_CHECK_UPDATES: &str = "tray-check-updates";
const TRAY_MENU_ABOUT: &str = "tray-about";
const TRAY_MENU_ALWAYS_ON_TOP: &str = "tray-always-on-top";
const TRAY_MENU_CLICK_THROUGH: &str = "tray-click-through";
const TRAY_MENU_QUIT: &str = "tray-quit";
const RELEASE_PAGE_URL: &str = "https://github.com/rytte/live2d-kanban-desktop-tauri/releases/latest";

const TRAY_SETTING_CHANGED_EVENT: &str = "deskpet://tray-setting-changed";
const TRAY_SETTING_ALWAYS_ON_TOP: &str = "alwaysOnTop";
const TRAY_SETTING_CLICK_THROUGH: &str = "clickThrough";
const MAIN_WINDOW_WIDTH: f64 = 330.0;
const MAIN_WINDOW_HEIGHT: f64 = 480.0;
const MAIN_WINDOW_MARGIN_RIGHT: f64 = 30.0;
const MAIN_WINDOW_MARGIN_BOTTOM: f64 = 10.0;
const BUBBLE_WIDTH: f64 = 72.0;
const BUBBLE_HEIGHT: f64 = 72.0;
const BUBBLE_MARGIN_RIGHT: f64 = 28.0;
const BUBBLE_MARGIN_BOTTOM: f64 = 56.0;
const SETTINGS_MIN_WIDTH: f64 = 500.0;
const SETTINGS_MIN_HEIGHT: f64 = 350.0;
const SETTINGS_FALLBACK_WIDTH: f64 = 675.0;
const SETTINGS_FALLBACK_HEIGHT: f64 = 810.0;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct TrayStatePayload {
    always_on_top: bool,
    click_through: bool,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct TraySettingChangedPayload {
    key: &'static str,
    value: bool,
}

struct TrayMenuState<R: tauri::Runtime> {
    always_on_top_item: CheckMenuItem<R>,
    click_through_item: CheckMenuItem<R>,
}

fn clamp_f64(value: f64, min: f64, max: f64) -> f64 {
    value.max(min).min(max)
}

fn resolve_settings_window_geometry<R: tauri::Runtime>(
    app: &AppHandle<R>,
) -> (LogicalSize<f64>, LogicalPosition<f64>) {
    if let Ok(Some(monitor)) = app.primary_monitor() {
        let work_area = monitor.work_area();
        let scale_factor = monitor.scale_factor();
        let area_width = (work_area.size.width as f64 / scale_factor).round();
        let area_height = (work_area.size.height as f64 / scale_factor).round();
        let origin_x = (work_area.position.x as f64 / scale_factor).round();
        let origin_y = (work_area.position.y as f64 / scale_factor).round();
        let width = clamp_f64((area_height * 5.0 / 8.0).round(), SETTINGS_MIN_WIDTH, area_width);
        let height = clamp_f64(
            (area_height * 3.0 / 4.0).round(),
            SETTINGS_MIN_HEIGHT,
            area_height,
        );

        return (
            LogicalSize::new(width, height),
            LogicalPosition::new(
                origin_x + ((area_width - width) / 2.0).round(),
                origin_y + ((area_height - height) / 2.0).round(),
            ),
        );
    }

    (
        LogicalSize::new(SETTINGS_FALLBACK_WIDTH, SETTINGS_FALLBACK_HEIGHT),
        LogicalPosition::new(60.0, 60.0),
    )
}

fn resolve_bottom_right_position<R: tauri::Runtime>(
    app: &AppHandle<R>,
    width: f64,
    height: f64,
) -> LogicalPosition<f64> {
    if let Ok(Some(monitor)) = app.primary_monitor() {
        let work_area = monitor.work_area();
        let scale_factor = monitor.scale_factor();
        let area_width = (work_area.size.width as f64 / scale_factor).round();
        let area_height = (work_area.size.height as f64 / scale_factor).round();
        let origin_x = (work_area.position.x as f64 / scale_factor).round();
        let origin_y = (work_area.position.y as f64 / scale_factor).round();

        return LogicalPosition::new(
            origin_x + area_width - width - BUBBLE_MARGIN_RIGHT,
            origin_y + area_height - height - BUBBLE_MARGIN_BOTTOM,
        );
    }

    LogicalPosition::new(40.0, 40.0)
}

fn resolve_main_window_position<R: tauri::Runtime>(app: &AppHandle<R>) -> LogicalPosition<f64> {
    if let Ok(Some(monitor)) = app.primary_monitor() {
        let work_area = monitor.work_area();
        let scale_factor = monitor.scale_factor();
        let area_width = (work_area.size.width as f64 / scale_factor).round();
        let area_height = (work_area.size.height as f64 / scale_factor).round();
        let origin_x = (work_area.position.x as f64 / scale_factor).round();
        let origin_y = (work_area.position.y as f64 / scale_factor).round();

        return LogicalPosition::new(
            origin_x + area_width - MAIN_WINDOW_WIDTH - MAIN_WINDOW_MARGIN_RIGHT,
            origin_y + area_height - MAIN_WINDOW_HEIGHT - MAIN_WINDOW_MARGIN_BOTTOM,
        );
    }

    LogicalPosition::new(40.0, 40.0)
}

fn show_main_window<R: tauri::Runtime>(app: &AppHandle<R>) {
    if let Some(bubble_window) = app.get_webview_window("bubble") {
        let _ = bubble_window.hide();
    }

    if let Some(main_window) = app.get_webview_window("main") {
        let _ = main_window.show();
        let _ = main_window.set_focus();
    }
}

fn minimize_to_bubble<R: tauri::Runtime>(app: &AppHandle<R>) -> Result<(), String> {
    let bubble_window = app
        .get_webview_window("bubble")
        .ok_or_else(|| "bubble window handle unavailable".to_string())?;

    bubble_window
        .set_size(LogicalSize::new(BUBBLE_WIDTH, BUBBLE_HEIGHT))
        .map_err(|error| error.to_string())?;
    bubble_window
        .set_position(resolve_bottom_right_position(app, BUBBLE_WIDTH, BUBBLE_HEIGHT))
        .map_err(|error| error.to_string())?;
    bubble_window
        .set_shadow(false)
        .map_err(|error| error.to_string())?;
    bubble_window.show().map_err(|error| error.to_string())?;
    bubble_window
        .set_always_on_top(true)
        .map_err(|error| error.to_string())?;

    if let Some(main_window) = app.get_webview_window("main") {
        main_window.hide().map_err(|error| error.to_string())?;
    }

    Ok(())
}

fn show_settings_window<R: tauri::Runtime>(app: &AppHandle<R>) {
    if let Some(settings_window) = app.get_webview_window("settings") {
        let (size, position) = resolve_settings_window_geometry(app);
        let _ = settings_window.set_min_size(Some(LogicalSize::new(
            SETTINGS_MIN_WIDTH,
            SETTINGS_MIN_HEIGHT,
        )));
        let _ = settings_window.set_size(size);
        let _ = settings_window.set_position(position);
        let _ = settings_window.show();
        let _ = settings_window.set_focus();
    }
}

fn open_release_page<R: tauri::Runtime>(app: &AppHandle<R>) {
    let _ = app.opener().open_url(RELEASE_PAGE_URL, None::<&str>);
}

fn show_about_dialog<R: tauri::Runtime>(app: &AppHandle<R>) {
    app.dialog()
        .message(format!(
            "Kanban Desktop v{}\nPowered by Tauri 2",
            env!("CARGO_PKG_VERSION")
        ))
        .title("关于")
        .kind(MessageDialogKind::Info)
        .show(|_| {});
}

fn apply_main_window_behavior<R: tauri::Runtime>(
    app: &AppHandle<R>,
    always_on_top: Option<bool>,
    click_through: Option<bool>,
) -> Result<(), String> {
    if let Some(main_window) = app.get_webview_window("main") {
        if let Some(always_on_top) = always_on_top {
            main_window
                .set_always_on_top(always_on_top)
                .map_err(|error| error.to_string())?;
        }

        if let Some(click_through) = click_through {
            main_window
                .set_ignore_cursor_events(click_through)
                .map_err(|error| error.to_string())?;
        }
    }

    Ok(())
}

fn emit_tray_setting_changed<R: tauri::Runtime>(
    app: &AppHandle<R>,
    key: &'static str,
    value: bool,
) {
    let _ = app.emit(
        TRAY_SETTING_CHANGED_EVENT,
        TraySettingChangedPayload { key, value },
    );
}

fn sync_tray_menu_state<R: tauri::Runtime>(
    tray_menu_state: &TrayMenuState<R>,
    payload: &TrayStatePayload,
) -> Result<(), String> {
    tray_menu_state
        .always_on_top_item
        .set_checked(payload.always_on_top)
        .map_err(|error| error.to_string())?;
    tray_menu_state
        .click_through_item
        .set_checked(payload.click_through)
        .map_err(|error| error.to_string())?;

    Ok(())
}

#[tauri::command]
fn hide_settings_window<R: tauri::Runtime>(app: AppHandle<R>) -> Result<(), String> {
    if let Some(settings_window) = app.get_webview_window("settings") {
        settings_window.hide().map_err(|error| error.to_string())?;
    }

    Ok(())
}

#[tauri::command]
fn minimize_settings_window_command<R: tauri::Runtime>(app: AppHandle<R>) -> Result<(), String> {
    let settings_window = app
        .get_webview_window("settings")
        .ok_or_else(|| "settings window handle unavailable".to_string())?;

    settings_window
        .minimize()
        .map_err(|error| error.to_string())
}

#[tauri::command]
fn toggle_settings_window_maximize_command<R: tauri::Runtime>(
    app: AppHandle<R>,
) -> Result<bool, String> {
    let settings_window = app
        .get_webview_window("settings")
        .ok_or_else(|| "settings window handle unavailable".to_string())?;

    let is_maximized = settings_window
        .is_maximized()
        .map_err(|error| error.to_string())?;

    if is_maximized {
        settings_window
            .unmaximize()
            .map_err(|error| error.to_string())?;
        Ok(false)
    } else {
        settings_window
            .maximize()
            .map_err(|error| error.to_string())?;
        Ok(true)
    }
}

#[tauri::command]
fn is_settings_window_maximized_command<R: tauri::Runtime>(
    app: AppHandle<R>,
) -> Result<bool, String> {
    let settings_window = app
        .get_webview_window("settings")
        .ok_or_else(|| "settings window handle unavailable".to_string())?;

    settings_window
        .is_maximized()
        .map_err(|error| error.to_string())
}

#[tauri::command]
fn show_settings_window_command<R: tauri::Runtime>(app: AppHandle<R>) -> Result<(), String> {
    show_settings_window(&app);
    Ok(())
}

#[tauri::command]
fn show_main_window_command<R: tauri::Runtime>(app: AppHandle<R>) -> Result<(), String> {
    show_main_window(&app);
    Ok(())
}

#[tauri::command]
fn minimize_to_bubble_command<R: tauri::Runtime>(app: AppHandle<R>) -> Result<(), String> {
    minimize_to_bubble(&app)
}

#[tauri::command]
fn restore_from_bubble_command<R: tauri::Runtime>(app: AppHandle<R>) -> Result<(), String> {
    show_main_window(&app);
    Ok(())
}

#[tauri::command]
fn sync_tray_state<R: tauri::Runtime>(
    app: AppHandle<R>,
    payload: TrayStatePayload,
    tray_menu_state: State<'_, TrayMenuState<R>>,
) -> Result<(), String> {
    sync_tray_menu_state(&tray_menu_state, &payload)?;
    apply_main_window_behavior(
        &app,
        Some(payload.always_on_top),
        Some(payload.click_through),
    )?;
    Ok(())
}

#[tauri::command]
fn open_all_devtools<R: tauri::Runtime>(app: AppHandle<R>) -> Result<(), String> {
    for label in ["main", "settings", "bubble"] {
        if let Some(window) = app.get_webview_window(label) {
            window.open_devtools();
        }
    }

    Ok(())
}

fn resolve_tray_icon<R: tauri::Runtime>(app: &AppHandle<R>) -> tauri::Result<Image<'static>> {
    Image::from_bytes(include_bytes!(
        "../../public/legacy/assets/applogo256.png"
    ))
    .or_else(|_| {
        if let Some(icon) = app.default_window_icon().cloned().map(Image::to_owned) {
            Ok(icon)
        } else {
            Image::from_bytes(include_bytes!("../icons/32x32.png"))
        }
    })
}

fn resolve_settings_window_icon<R: tauri::Runtime>(
    app: &AppHandle<R>,
) -> tauri::Result<Image<'static>> {
    Image::from_bytes(include_bytes!("../../public/legacy/assets/applogo.png")).or_else(|_| {
        if let Some(icon) = app.default_window_icon().cloned().map(Image::to_owned) {
            Ok(icon)
        } else {
            Image::from_bytes(include_bytes!("../icons/32x32.png"))
        }
    })
}

fn resolve_tray_menu_header_icon<R: tauri::Runtime>(
    app: &AppHandle<R>,
) -> tauri::Result<Image<'static>> {
    Image::from_bytes(include_bytes!("../../public/legacy/assets/Taskbar.png"))
        .or_else(|_| resolve_tray_icon(app))
}

fn build_tray<R: tauri::Runtime>(app: &AppHandle<R>) -> tauri::Result<TrayMenuState<R>> {
    let tray_header_item = IconMenuItem::with_id(
        app,
        TRAY_MENU_HEADER,
        "Kanban Desktop",
        false,
        Some(resolve_tray_menu_header_icon(app)?),
        None::<&str>,
    )?;
    let always_on_top_item = CheckMenuItem::with_id(
        app,
        TRAY_MENU_ALWAYS_ON_TOP,
        "始终置顶",
        true,
        true,
        None::<&str>,
    )?;
    let click_through_item = CheckMenuItem::with_id(
        app,
        TRAY_MENU_CLICK_THROUGH,
        "点击穿透",
        true,
        false,
        None::<&str>,
    )?;

    let tray_menu = MenuBuilder::new(app)
        .item(&tray_header_item)
        .separator()
        .text(TRAY_MENU_OPEN_SETTINGS, "Kanban Desktop 设置")
        .text(TRAY_MENU_CHECK_UPDATES, "检查更新")
        .text(TRAY_MENU_ABOUT, "关于")
        .separator()
        .item(&always_on_top_item)
        .item(&click_through_item)
        .separator()
        .text(TRAY_MENU_QUIT, "退出")
        .build()?;

    let tray_icon = resolve_tray_icon(app)?;
    let always_on_top_item_handle = always_on_top_item.clone();
    let click_through_item_handle = click_through_item.clone();

    let tray_builder = TrayIconBuilder::with_id(TRAY_ID)
        .menu(&tray_menu)
        .icon(tray_icon)
        .show_menu_on_left_click(false)
        .tooltip("Kanban Desktop")
        .on_menu_event(move |app: &AppHandle<R>, event: MenuEvent| {
            if event.id() == TRAY_MENU_OPEN_SETTINGS {
                show_settings_window(app);
            } else if event.id() == TRAY_MENU_CHECK_UPDATES {
                open_release_page(app);
            } else if event.id() == TRAY_MENU_ABOUT {
                show_about_dialog(app);
            } else if event.id() == TRAY_MENU_ALWAYS_ON_TOP {
                let next_value = always_on_top_item_handle.is_checked().unwrap_or(true);
                let _ = always_on_top_item_handle.set_checked(next_value);
                let _ = apply_main_window_behavior(app, Some(next_value), None);
                emit_tray_setting_changed(app, TRAY_SETTING_ALWAYS_ON_TOP, next_value);
            } else if event.id() == TRAY_MENU_CLICK_THROUGH {
                let next_value = click_through_item_handle.is_checked().unwrap_or(false);
                let _ = click_through_item_handle.set_checked(next_value);
                let _ = apply_main_window_behavior(app, None, Some(next_value));
                emit_tray_setting_changed(app, TRAY_SETTING_CLICK_THROUGH, next_value);
            } else if event.id() == TRAY_MENU_QUIT {
                app.exit(0);
            }
        })
        .on_tray_icon_event(|tray: &TrayIcon<R>, event: TrayIconEvent| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show_main_window(tray.app_handle());
            }
        });

    let _tray = tray_builder.build(app)?;

    Ok(TrayMenuState {
        always_on_top_item,
        click_through_item,
    })
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            hide_settings_window,
            minimize_settings_window_command,
            minimize_to_bubble_command,
            is_settings_window_maximized_command,
            restore_from_bubble_command,
            show_main_window_command,
            show_settings_window_command,
            sync_tray_state,
            toggle_settings_window_maximize_command,
            open_all_devtools
        ])
        .setup(|app| {
            let app_handle = app.handle();
            let (settings_size, settings_position) =
                resolve_settings_window_geometry(&app_handle);
            let settings_window_icon = resolve_settings_window_icon(&app_handle)?;
            let main_window_position = resolve_main_window_position(&app_handle);

            if let Some(main_window) = app.get_webview_window("main") {
                let _ = main_window.set_position(main_window_position);
                let _ = main_window.set_shadow(false);
            }

            WebviewWindowBuilder::new(app, "settings", WebviewUrl::App("settings.html".into()))
                .title("桌宠设置")
                .visible(false)
                .decorations(false)
                .theme(Some(Theme::Dark))
                .icon(settings_window_icon)?
                .title("Kanban Desktop")
                .inner_size(settings_size.width, settings_size.height)
                .min_inner_size(SETTINGS_MIN_WIDTH, SETTINGS_MIN_HEIGHT)
                .position(settings_position.x, settings_position.y)
                .resizable(true)
                .build()?;

            WebviewWindowBuilder::new(app, "bubble", WebviewUrl::App("bubble.html".into()))
                .title("桌宠气泡")
                .visible(false)
                .transparent(true)
                .decorations(false)
                .shadow(false)
                .inner_size(72.0, 72.0)
                .resizable(false)
                .always_on_top(true)
                .skip_taskbar(true)
                .build()?;

            let tray_menu_state = build_tray(&app.handle())?;
            app.manage(tray_menu_state);

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
