"""Launch the official FaceFusion Gradio UI for embedding in Mini Studio.

This does not invent a faceswap pipeline. It only starts facefusion.py run,
bound to localhost, without opening a browser, and with a Gradio root_path
so the LAN proxy can serve it under /facefusion-ui.
"""
from __future__ import annotations

import os
import runpy
import sys

FF_DIR = os.environ.get("FACEFUSION_DIR", "").strip() or os.path.join(os.path.expanduser("~"), "Apps", "FaceFusion")
PORT = int(os.environ.get("FACEFUSION_PORT", "7860"))
ROOT_PATH = os.environ.get("FACEFUSION_ROOT_PATH", "/facefusion-ui")
SERVER_NAME = os.environ.get("FACEFUSION_SERVER_NAME", "127.0.0.1")

os.environ.setdefault("GRADIO_ANALYTICS_ENABLED", "0")

# onnxruntime-gpu needs CUDA 13 and cuDNN 9. This env has no NVIDIA pip packages.
# Reuse the DLLs already installed with ComfyUI's torch, without changing ComfyUI.
_CUDA_DLL_DIR = os.path.join(
    os.path.expanduser("~"),
    "ComfyUI_windows_portable",
    "python_embeded",
    "Lib",
    "site-packages",
    "torch",
    "lib",
)
if os.path.isdir(_CUDA_DLL_DIR):
    os.environ["PATH"] = _CUDA_DLL_DIR + os.pathsep + os.environ.get("PATH", "")
    if hasattr(os, "add_dll_directory"):
        os.add_dll_directory(_CUDA_DLL_DIR)
os.chdir(FF_DIR)
if FF_DIR not in sys.path:
    sys.path.insert(0, FF_DIR)


def _patch_gradio_launch() -> None:
    import gradio

    original = gradio.Blocks.launch

    def launch(self, *args, **kwargs):
        kwargs["server_name"] = SERVER_NAME
        kwargs["server_port"] = PORT
        kwargs["inbrowser"] = False
        kwargs["root_path"] = ROOT_PATH
        return original(self, *args, **kwargs)

    gradio.Blocks.launch = launch  # type: ignore[method-assign]


_patch_gradio_launch()
sys.argv = [os.path.join(FF_DIR, "facefusion.py"), "run"]
runpy.run_path(os.path.join(FF_DIR, "facefusion.py"), run_name="__main__")
