<p align="center">
<img src="./public/legacy/assets/app.png" width=100px height=100px></p>
<h1 align="center"> Kanban-Desktop </h1>
<h3 align="center"> An AI-Based Kanban for Windows and Linux* Desktop Users </h3>

<br/>
<p align="center">
<img src="https://img.shields.io/badge/Build-passing-green.svg?style=flat-square">
<img src="https://img.shields.io/badge/License-GPL v3.0-purple.svg?style=flat-square">
</p>
Language/语言:

[中文](https://github.com/rytte/live2d-kanban-desktop-tauri/blob/main/README.md) | [English](https://github.com/rytte/live2d-kanban-desktop-tauri/blob/main/README_EN.md)

---

### 🎉A customizable kanban girl on your desktop, designed for Windows and Linux* desktop users. It supports a rich model library, cloud and local model loading**, a broad feature set, and continues to receive occasional updates.

> This repository is a Tauri 2 remake intended to reduce package size, runtime CPU overhead, and memory usage. Original repository: [JimHans/live2d-kanban-desktop](https://github.com/JimHans/live2d-kanban-desktop)

---
## 🎰Current Features
- A pseudo-glass-blur UI and toolbox layout optimized specifically for desktop usage
- ChatGPT API support. Fill in your API key to enable ChatGPT-based conversation, with support for custom GPT-compatible endpoints
- One-click switching of the bottom input box to web search mode, with support for custom search engines
- A native-notification-based schedule reminder system. Enter a reminder time and message to receive alerts on time, with multiple MIUI-style random notification sounds and support for custom alert audio
- A new bubble mode. When you want to stay focused, or just do not want to expose your 2D preferences, click the close button and the kanban girl will minimize to a small bubble at the bottom-right corner
- Custom backgrounds for the bubble window for more personalization
- Many new models available through the cloud API, with support for custom self-hosted model API endpoints in the settings window
- Local model loading. You can choose a local model JSON file (experimental) or keep using the cloud API
- Support for Live2D models from V2 through V5
- Custom scaling and coordinate offsets for both V2 and V3+ models, so you can freely adjust model size and position
- 2x high-definition rendering for clearer visuals and better support on high-DPI screens
- Global settings with a brand-new WinUI3-style settings window. Toolbox features and kanban behavior can be customized and persisted
- Global desktop dragging. Hold the drag handle to move the kanban anywhere on your desktop
- More features are still under active development. You can track progress from the repository's Projects tab

---
## 📚User Guide
<br/>
<p align="center">
<img src="./demo.png" width=100% height=auto></p>

---
## 📌Notes
- #### 1.This project is built with Tauri 2 and supports cross-platform operation on Windows, Mac OS, and Linux. Releases currently provide Windows installers by default. If you need another platform, clone this repository with `git clone` and build/package it locally.

- #### 2.When using the moc3 model loading mode, Cubism EULA terms prevent this program from redistributing the renderer directly. The app therefore uses the official CDN by default. If you need offline usage, follow the in-app instructions to download the renderer files yourself and place them in the application root directory.

---
## 🤔FAQ
* Q:Why does no Live2D model appear after launch?
* A:If you are using online model loading mode, this depends on your network condition. On first use, the app needs to fetch model data from the model API. Since the default API server does not have much bandwidth, loading may take some time. Please wait a bit, or enter another API endpoint in the settings page to improve loading speed. If you are using local model loading mode, check whether the model JSON manifest meets the expected format.
- Q:How do I stop the schedule reminder ringtone?
- A:After the scheduled time is reached, click the pop-up schedule notification to stop the ringtone.

<br/>

*✨If you have more questions about running, deploying, or developing this project, or if you have better ideas for it, feel free to open an Issue or submit a Pull Request!*

---

## 📝Appendix
- 1.Local mode requires a `hit_areas_custom` entry in the model manifest JSON so the app can read touch regions and respond to interactions. More configuration notes will be organized in the future. A visual JSON configuration tool is also planned for future development.

---
## 🧡Thanks

[live2d-kanban-desktop / ©jimhans / GPL v3.0][1]   
[live2d_demo / ©fghrsh / GPL v2.0][2]  
[live2d-widget / ©xiazeyu / GPL v2.0][3]  
[live2d_src / ©journey-ad / GPL v2.0][4]    
[AI-Waifu / ©jimhans / GPL v2.0][5]  
[ChatGPT-API / ©lxfriday / MIT license][6]  
[live2d_on_website / ©Himehane / GPL v2.0][7]  

Live2D Cubism SDK WebGL 2.1 & 5.0 Project & All model authors.

This program is subject to the terms of Cubism EULA.

Open sourced under the GPL v3.0 license.

### Thanks to the following project contributors:

<a href="https://github.com/JimHans/live2d-kanban-desktop/graphs/contributors">
  <img src="https://contrib.rocks/image?repo=JimHans/live2d-kanban-desktop" />
</a>

### 🔗Notes
*: Linux support is still incomplete.

**: Local mode is currently exposed only as an optional switch in the experimental tab. It is not stable yet and is intended for testing only.

[1]: https://github.com/JimHans/live2d-kanban-desktop
[2]: https://github.com/fghrsh/live2d_demo
[3]: https://github.com/xiazeyu/live2d-widget.js
[4]: https://github.com/journey-ad/live2d_src
[5]: https://github.com/JimHans/AI-waifu
[6]: https://github.com/lxfriday/ChatGPT-API
[7]: https://github.com/Himehane/live2d_on_website
