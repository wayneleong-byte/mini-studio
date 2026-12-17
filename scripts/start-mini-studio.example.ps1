# Example launcher for Mini Studio + local ComfyUI (Windows)
# Copy and edit paths for your machine. Do not commit personal absolute paths.
param(
  [ValidateSet('auto','5050','5070')]
  [string]$Gpu = 'auto'
)

$StudioRoot = Join-Path $PSScriptRoot '.'   # this repo
$ComfyRoot = 'C:\Path\To\Your\ComfyUI'  # EXAMPLE — change me
$ComfyPython = Join-Path $ComfyRoot 'python\python.exe'  # EXAMPLE

Write-Host "Edit this script before use. StudioRoot=$StudioRoot Gpu=$Gpu"
Write-Host "Set ComfyRoot to your ComfyUI install, start ComfyUI, then: npm run dev"