---
name: local-voice-stt
category: Engineering
description: "Set up hardware-matched local speech-to-text (zero API keys) and a global Super+V / Option+V / Win+Alt+V voice-to-paste hotkey."
---

# Local Voice Speech-to-Text & Global Hotkey

Configure 100% local, zero-API-key speech-to-text tuned automatically to the user's GPU, RAM, and OS, plus a global push-to-talk/toggle hotkey that transcribes and pastes into any focused app.

## Proactive Onboarding Prompt
After Generation Lite passes local health, ask:
> *"Want to enable 100% local voice dictation tuned to your hardware with a global Super+V / Option+V / Win+Alt+V shortcut?"*

## Hardware-Matched Model Matrix
Run `bun run voice:setup` (or `GET /api/voice/hardware`) to inspect local hardware and pick the optimal tier:
- **Apple Silicon (>=16 GB unified RAM):** `whisper.cpp` Metal (or `mlx-whisper`) with `large-v3-turbo` (`ggml-large-v3-turbo-q5_0.bin`).
- **Apple Silicon (8–12 GB unified RAM):** `whisper.cpp` Metal with `small` / `medium`.
- **NVIDIA CUDA (>=8 GB VRAM):** `faster-whisper` / `whisper.cpp` CUDA with `large-v3-turbo`.
- **NVIDIA CUDA (4–6 GB VRAM):** `faster-whisper` / `whisper.cpp` CUDA with `small` / `medium`.
- **AMD ROCm/Vulkan or CPU-only:** quantized `whisper.cpp` `ggml-small-q5_1` (or `ggml-base-q5_1` on low-core/RAM machines) for fast 1–2s local transcription.

## Setup Steps
1. Inspect detected hardware and install steps:
   ```bash
   bun run voice:setup
   ```
2. Install the recommended local binary (`whisper-cpp` / `faster-whisper` / `mlx-whisper`) and `ffmpeg`, then download the quantized model:
   ```bash
   bun run voice:setup --download-model
   ```
3. Generate and install the global hotkey helper script into `data/voice/` and print drop-in OS keybindings:
   ```bash
   bun run voice:setup --install-hotkey
   ```

## OS Hotkey Defaults (Conflict-Safe)
- **Linux:** `Super+V` using `pw-record`/`arecord` + `wl-copy`/`wtype` (Wayland) or `xclip`/`xdotool` (X11), with drop-in bindings for Niri, Hyprland, GNOME, and KDE Plasma.
- **macOS:** `Option+V` (or `Cmd+Shift+V`, preserving `Cmd+V` paste) via Hammerspoon or Apple Shortcuts + `pbcopy`.
- **Windows:** `Win+Alt+V` (or `Ctrl+Alt+V`, preserving `Win+V` Clipboard History) via AutoHotkey v2 + PowerShell helper.
- **In-app:** Click the microphone button in Chat or press `Alt+V`.
