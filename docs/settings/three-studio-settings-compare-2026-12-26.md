# Mini Studio、tela、FreeVideo 設定對比

記錄時間：2026-12-26 10:38（UTC+8）
機器：DESKTOP-332OIQ9
範圍：只讀當時磁碟上的設定與檔案清單。沒有改系統 DNS、hosts、網卡，沒有停止 ComfyUI，沒有開新下載或新生成。

## 「tell」對應

這部電腦的 `C:\Users\user` 與桌面沒有名叫 tell 的資料夾、程式或捷徑。桌面有 `h3-tela.lnk`，程式目錄是 `C:\Users\user\h3-tela-Studio`。先前測試用語是「test tela」。因此本對比把「tell」當作 **h3-tela-Studio（tela）**。

## 硬件（DESKTOP-332OIQ9）

| 項目 | 值 |
| --- | --- |
| 主機 | ASUS System Product Name，主機名 DESKTOP-332OIQ9 |
| 系統 | Microsoft Windows 11 家用版，版本 10.0.26300，64 位元 |
| CPU | Intel Core Ultra 9 285K，24 核、24 執行緒，標稱 3700 MHz |
| 記憶體 | 2 × 32 GiB，速度 4800；安裝容量 64 GiB。系統可見實體記憶體 68,023,050,240 bytes（約 63.35 GiB） |
| 顯示卡 | NVIDIA GeForce RTX 5090 D v2。nvidia-smi 顯示記憶體 24455 MiB（約 24 GB）。驅動 617.42（Windows 驅動版本 32.0.16.1742，日期 2026-09-30）。CUDA UMD 13.4 |
| 內顯 | Intel Graphics，Windows 驅動 32.0.101.6127 |
| 磁碟 | WD Blue SN5100 2TB NVMe SSD。C: NTFS，容量 1,999,086,022,656 bytes，當時可用 1,148,112,977,920 bytes |
| Node | v26.15.1 |
| 系統 DNS（未改） | 乙太網路 DHCP 192.168.72.1；Wi-Fi DHCP 172.16.1.26、172.16.1.25 |

記錄當時 GPU 記憶體用量約 16302 / 24455 MiB。ComfyUI 的 python（PID 6596）仍在，沒有停止。

## 對比總表

| 項目 | Mini Studio（含 FaceFusion、Scrapling） | tela（h3-tela-Studio） | FreeVideo |
| --- | --- | --- | --- |
| 程式目錄 | `C:\Users\user\mini-studio` | `C:\Users\user\h3-tela-Studio` | `C:\Users\user\FreeVideo` |
| 來源 | https://github.com/wayneleong-byte/mini-studio | https://github.com/dsAI-Q/h3-tela-Studio ，本機 `51a596f` v0.8.0 | https://github.com/FlashML-org/FreeVideo ，本機 `f9b785de`（合併 0.7.7）；引擎版本 2026.9.16.41444 |
| 介面 | 網頁。對外 `http://localhost:3000/` | Windows 桌面程式 `tela-Studio.exe` | 網頁 `http://127.0.0.1:8190/app/create` |
| 埠 | 代理 3000（0.0.0.0）；Next 3001（127.0.0.1）；ComfyUI 8188；FaceFusion UI 7860，經代理路徑 `/facefusion-ui` | 桌面程式。設定裡 MCP 埠 8766，但 `mcp_enabled=false` | 8190 |
| 記錄當時是否在聽 | 3000、3001、8188 在聽。7860 不在聽 | 8766 不在聽 | 8190 不在聽 |
| 啟動 | 桌面 `Start-ComfyUI-MiniStudio.bat`：若 8188 未聽則開 ComfyUI `run_nvidia_gpu.bat`；Next 聽 127.0.0.1:3001；`lan-proxy.mjs` 聽 3000 | 桌面捷徑 `h3-tela.lnk` 指向此 Studio | 桌面 `Start-FreeVideo.bat`：`envs\page\Scripts\python.exe -m freevideo_engine.page_service --port 8190` |
| 模型目錄 | `C:\Users\user\ComfyUI_windows_portable\ComfyUI\models` | `C:\Users\user\h3-tela-Studio\models` | 自己的 `C:\Users\user\FreeVideo\models`，另加兩個外部目錄（見下） |
| 輸出／輸入 | `COMFYUI_OUTPUT_DIR` 與 `COMFYUI_INPUT_DIR` 指向 ComfyUI portable 的 output、input | `C:\Users\user\h3-tela-Studio\output` | `C:\Users\user\FreeVideo\output`、`input` |
| 後端 | ComfyUI portable，預設 `http://127.0.0.1:8188` | 自帶 `tela\bin\tela.exe` | 自帶 unified Python 引擎，不經 Mini Studio 的 8188 |
| 語言／介面設定 | 瀏覽器 localStorage 鍵 `super-studio-settings`。程式預設：主題 system、模式 text2img、LLM `http://127.0.0.1:1234/v1`、模型 `qwen3.8-27b-uncensored`、畫廊每行 4 | `data\settings.json` | `Documents\FreeVideo\launcher.json` 語言 zh-TW |

## Mini Studio

### 路徑與環境

`.env.local` 只有路徑，沒有金鑰：

```
COMFYUI_ROOT=C:\Users\user\ComfyUI_windows_portable\ComfyUI
COMFYUI_OUTPUT_DIR=C:\Users\user\ComfyUI_windows_portable\ComfyUI\output
COMFYUI_INPUT_DIR=C:\Users\user\ComfyUI_windows_portable\ComfyUI\input
```

未設定環境變數時，程式預設會落到其他位置（`lib/machine-paths.ts`）：ComfyUI 根目錄預設 LocalAppData 下的 Comfy-Desktop；輸出入預設 ComfyUI-Shared。這部機器用 `.env.local` 覆寫成 portable 目錄。

其他預設路徑：

- Scrapling Python：`C:\Users\user\Apps\Scrapling\.venv\Scripts\python.exe`（Python 3.12.16，Scrapling 0.5.1）
- FaceFusion 目錄：`C:\Users\user\Apps\FaceFusion`
- FaceFusion Python：`C:\Users\user\.conda\envs\facefusion\python.exe`
- LM Studio CLI：家目錄 `.lmstudio\bin\lms.exe`

`package.json` 的 `npm run dev` 是 `next dev --hostname 0.0.0.0 --port 3000`。這部機器實際啟動腳本不用這個組合：Next 綁 127.0.0.1:3001，對外由 lan-proxy 佔 3000。

### 本機相對 GitHub 初始提交的程式差異（一併同步）

GitHub 在更新前只有 `3081813` Initial public release of Mini Studio。本機 main 追蹤 origin/main，但工作區有未提交修改：

- `app/layout.tsx`：body 加 `suppressHydrationWarning`
- `components/workspace/video-controls.tsx`、`types/workflow.ts`、`lib/workflow-templates.ts`、`lib/model-availability.ts`：MiniMax H3 可疊 Sulphur 風格 LoRA（Tame），檔名 `minimax_S3_tuned_Tame.safetensors`，strength 1.0，與 Turbo 互斥
- `lib/image-models.ts`：新增 Qwen-Image-2.1 Turbo（INT8，8 步、CFG 1）與 MiniMax H3 Image INT8（6 步、無需 CFG）
- `lan-proxy.mjs`：轉發到 ComfyUI 的 WebSocket 時，把 Origin／Host 改成 ComfyUI 自己的來源
- `package-lock.json`：套件名由 super-studio 改為 mini-studio
- `scripts/start-facefusion-ui.py`：把 ComfyUI torch 的 CUDA／cuDNN DLL 目錄加進 PATH，供 onnxruntime-gpu 使用，不改 ComfyUI
- `scripts/run-scrapling.py`：見下一節
- 未追蹤：`scripts/dns8888_proxy.py`、`scripts/scrapling-vendor/`（Markdown 依賴 beautifulsoup4 4.15.0、markdownify 1.2.4、soupsieve 4.1.6）

不納入：`_porttest.err`、`_porttest.out`、`scripts/__pycache__`、`.env.local`、日誌、模型權重。

### Scrapling

每次經 Mini Studio 執行 `scripts/run-scrapling.py` 時：

1. 啟動本機臨時 HTTP CONNECT 代理（`scripts/dns8888_proxy.py`）。代理自己用 UDP 向 `8.8.8.8:53` 查名，聽在 `127.0.0.1`，埠預設 0（由系統分配）。
2. Fetcher、StealthyFetcher 與下載圖片的 session 都走這個代理。
3. 結束時在 finally 關閉代理。日誌寫「dns8888 restored」。
4. 不改系統 DNS、網卡 DNS、NRPT、hosts。

輸出修正：

- Markdown 改為呼叫 `page.markdown()`（若不可呼叫，再試 `to_markdown()`），不再把方法本身寫進 JSON。
- 選擇器沒有匹配時，回「本身沒有 h1」這類文字；不是單純標籤時，回「本身沒有符合「…」的內容」。

API：`POST /api/local-tools/scrapling`。逾時：一般 90 秒，下載圖片 300 秒。

### FaceFusion

- 版本：facefusion 3.10.1，提交 `816ece1`
- `facefusion.ini` 各鍵都是空的，表示用程式內建預設，沒有在 ini 覆寫偵測器、換臉模型、執行提供者等
- Mini Studio 啟動：`scripts/start-facefusion-ui.py` 執行 `facefusion.py run`，綁 `127.0.0.1:7860`，不開瀏覽器，Gradio `root_path=/facefusion-ui`，`GRADIO_ANALYTICS_ENABLED=0`
- 已下載的 FaceFusion 模型（`.assets\models`）：2dfan4、arcface_w600k_r50、bisenet_resnet_34、fairface、fan_68_5、hyperswap_1a_256、kim_vocal_2、nsfw_1、nsfw_2、nsfw_3、xseg_1、yoloface_8n（皆 .onnx）

### ComfyUI 模型檔（Mini Studio 使用）

diffusion_models：

- minimax_h3_fl2va_pruned_int8_convrot.safetensors
- minimax_h3_image_pruned_int8_convrot.safetensors
- minimax_music3_dit_fp16.safetensors
- moss_image_sft_int8_convrot.safetensors
- p-h3-image_bf16.safetensors
- qwen_image_2.1_int8_convrot.safetensors
- qwen_image_2.1_turbo_int8_convrot.safetensors
- seedvr2_3b_int8_convrot.safetensors
- trellis_2_int8_convrot.safetensors
- z_image_turbo_bf16.safetensors

loras：

- minimax_h3_fl2v_turbo_8step_v1.0_comfyui_bf16.safetensors
- minimax_S3_tuned_Tame.safetensors
- moss_image_edit_lora_rank_64_bf16.safetensors
- p-h3-image_lora_bf16.safetensors
- P-H3-Image\p-h3-image_lora_bf16.safetensors

text encoders：

- minimax_music3_text_encoder_pruned_int8_convrot.safetensors
- p-h3-image_prompt_upsampler_bf16.safetensors
- p-h3-image_text_encoder_bf16.safetensors
- p-h3-image_text_encoder_int8_convrot.safetensors
- qwen3.5_9b_w4a8_gptq.safetensors
- qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors
- qwen3vl_8b_int8_convrot.safetensors
- qwen_3_4b.safetensors

vae 與其他：

- vae\ae.safetensors
- vae\flux2-vae_small.safetensors
- vae\minimax_h3_audio_vae_fp32.safetensors
- vae\minimax_h3_image_vae_fp16.safetensors
- vae\minimax_h3_video_vae_fp16.safetensors
- vae\minimax_music3_dav.safetensors
- vae\p-h3-image_vae_bf16.safetensors
- vae\p-h3-image_vae_int8_convrot.safetensors
- vae\qwen_image_2.1_vae_bf16.safetensors
- vae\seedvr2_ema_vae_fp16.safetensors
- vae\trellis_2_shape_vae_bf16.safetensors
- vae\trellis_2_texture_vae_bf16.safetensors
- h3-image\vae\minimax_h3_image_vae_fp16.safetensors
- background_removal\birefnet.safetensors
- clip_vision\dino_v3_L_naf_fp32.safetensors
- upscale_models\RealESRGAN_x4plus.safetensors
- vae_approx：taef1 decoder/encoder、taesdxl decoder/encoder、taesd decoder/encoder
- moss-image 目錄另有 text_encoder 四檔、transformer 三檔、vae 一檔

權重檔本身不放進 GitHub。

## tela（h3-tela-Studio）

`data\settings.json` 當時內容（`plato_key` 為空，沒有金鑰）：

```json
{
  "tela_exe": "C:\\Users\\user\\h3-tela-Studio\\tela\\bin\\tela.exe",
  "models_dir": "C:\\Users\\user\\h3-tela-Studio\\models",
  "checkpoints": {
    "image": "minimax-h3-image-int4.safetensors",
    "ref2va": "minimax-h3-ref2va-int4.safetensors"
  },
  "lora": "minimax_h3_fl2v_turbo_8step_v1.0_comfyui_bf16.safetensors",
  "extra_loras": [],
  "text_encoder": "",
  "plato_key": "",
  "refmod": "",
  "refmod_strength": 1,
  "control_model": "",
  "upscaler": "",
  "preview": true,
  "mcp_enabled": false,
  "mcp_port": "8766",
  "mcp_roots": ""
}
```

預設檔 `tela\presets\default.txt` 寫的 checkpoint 是 `Minimax-h3_Singularity_ref2va_Pruned_v1.3_int8.safetensors`，lora 是 `pika_h3_flex_ref2va_v1_bf16.safetensors:1`。這與 `settings.json` 目前選的 int4 checkpoint 不同。以 settings.json 為這部機器的現行選擇。

presets 目錄：anyflow2-ref2va.txt、anyflow2-t2va.txt、default.txt、ideogram4.6.txt、recipes.json、viggle-remake.txt。

models 內權重：

- diffusion_models\minimax-h3-fl2va-int4.safetensors
- diffusion_models\minimax-h3-image-int4.safetensors
- diffusion_models\minimax-h3-ref2va-int4.safetensors
- diffusion_models\minimax_h3_fl2va_pruned_int8_convrot.safetensors
- diffusion_models\seedvr2_3b_int8_convrot.safetensors
- loras\minimax_h3_fl2v_turbo_8step_v1.0_comfyui_bf16.safetensors
- text_encoders\qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors
- vae\minimax_h3_audio_vae_fp32.safetensors
- vae\minimax_h3_image_vae_fp16.safetensors
- vae\minimax_h3_video_vae_fp16.safetensors
- vae\minimax_h3_video_vae_int8_convrot.safetensors
- vae\seedvr2_ema_vae_fp16.safetensors

`data\mcp-token.txt` 不收錄。

## FreeVideo

`machine.json` 要點：

- root：`C:\Users\user\FreeVideo`
- storage compact，disk_mode normal，environment_layout unified
- engine_version 2026.9.16.41444
- python：`C:\Users\user\FreeVideo\envs\unified\Scripts\python.exe`
- comfy_root：`C:\Users\user\FreeVideo\vendor\h3-text-encoder`
- vdn_root：`C:\Users\user\FreeVideo\vendor\vdn`
- model_root：`C:\Users\user\FreeVideo\models\vdn`
- encoder_model_root：`C:\Users\user\FreeVideo\models\encoder`
- base：`models\vdn\h3-base`
- checkpoint：`models\vdn\stage-dmd-step-250`
- encoder：`qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors`
- prepared_format：int8_convrot
- model_revision：751739ee5b9e3ac802dca5d5111075fdaeb47885
- ready：true
- vram_gib、ram_gib：null

`encoder-paths.yaml`：base_path `C:\Users\user\FreeVideo\models\encoder`，text_encoders `text_encoders/`。

`Documents\FreeVideo\launcher.json`：

- language：zh-TW
- extra_model_dirs：
  - `C:\Users\user\ComfyUI_windows_portable\ComfyUI\models`
  - `C:\Users\user\h3-tela-Studio\models`

上次影片模型快取 `.freevideo\last-video-model.json` 的引擎選項（這是上次執行留下的設定，不是正在跑）：

- attention sage2/sage2，prefetch true，adaln_cache true，adaln_disk_cache true
- inference_kernels true，ff_chunk 2048，head_chunk 16，head_parallelism 1，projection_chunk 1024
- offload_refiner true，stream_weights true，resident_blocks 8，window_batch 4
- linear_compute int8，steps 8，pin_host_gb 18.165
- 畫面 1344×768，24 fps，243 幀，約 10.125 秒
- sampling：vdn8-lbh-community3，base 8 步加 refine 3 步，共 11 步；先在 672×384 做 8 步，再放大到 1344×768 做 3 步
- gpu_budget_bytes 21993570304，gpu_reserve_bytes 268435456

FreeVideo models 內權重（不含 sampling-cache）：

- encoder\text_encoders\qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors
- loras\alissonerdx-v1.1.safetensors
- loras\minimax_h3_fl2v_turbo_8step_v1.0_comfyui_bf16.safetensors
- loras\minimax_S3_tuned_Tame.safetensors
- loras\qwen21-turbo-r128-comfy.safetensors
- vdn\h3-base\audio_vae\diffusion_pytorch_model.safetensors
- vdn\h3-base\vae 三個 fp16 分片
- vdn\image_gen\diffusion_models\qwen_image_2.1_turbo_int8_convrot.safetensors
- vdn\image_gen\h3-image\diffusion_models\minimax_h3_image_pruned_int8_convrot.safetensors
- vdn\image_gen\h3-image\vae\minimax_h3_image_vae_fp16.safetensors
- vdn\image_gen\moss-image 的 text_encoder 四檔、transformer 三檔、vae 一檔
- vdn\image_gen\text_encoders\qwen3vl_8b_int8_convrot.safetensors
- vdn\image_gen\vae\qwen_image_2.1_vae_bf16.safetensors
- vdn\latent_upscaler\minimax_h3_latent_upscaler_3d_conv_v1_fp16.safetensors

## 三套差異摘要

- Mini Studio 是 ComfyUI 網頁工作室，對外 3000，並內嵌 FaceFusion 與 Scrapling。tela 是獨立桌面程式，用自己的 tela.exe 與 INT4 權重。FreeVideo 是另一套網頁，埠 8190，引擎版本 2026.9.16.41444。
- 模型目錄分開。FreeVideo 另外登記了 ComfyUI 與 tela 的模型目錄，方便重用，但三套仍各有自己的 models。
- 只有 Mini Studio 的 Scrapling 會在單次執行期間用臨時本地代理向 8.8.8.8 查名，結束後關閉。tela 與 FreeVideo 沒有這項設定。
- FaceFusion 只掛在 Mini Studio。ini 沒有覆寫值。
- 共用得到的權重名稱包括 turbo 8-step LoRA、H3 文字編碼器 nvfp4，以及部分 H3／Qwen 圖像檔；tela 另外有 INT4 的 image、ref2va、fl2va。

## 快照檔

同目錄 `snapshots/` 放上述設定檔的副本，已排除 token、salt、私有儲存與模型權重。
