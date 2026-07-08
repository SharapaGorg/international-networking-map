#requires -Version 5.1
<#
  Запуск всего проекта одной командой:  .\run.ps1
  Поднимает backend (FastAPI/uvicorn, SQLite) и frontend (Nuxt) в двух окнах с hot-reload.
  Первый запуск сам создаёт venv, ставит зависимости и делает npm install при необходимости.
#>

$ErrorActionPreference = "Stop"
$root     = $PSScriptRoot
$backend  = Join-Path $root "backend"
$frontend = Join-Path $root "frontend"
$venv     = Join-Path $backend ".venv"

# --- выбираем интерпретатор python ---
$py = if (Get-Command py -ErrorAction SilentlyContinue) { "py" }
      elseif (Get-Command python -ErrorAction SilentlyContinue) { "python" }
      else { throw "Python не найден в PATH. Установите Python 3.12+." }

# --- backend: venv + зависимости (только при первом запуске) ---
# Пакет не ставим (flat-layout мешает), uvicorn берёт app.main из рабочей папки.
# Ставим только зависимости, вычитывая их из pyproject.toml.
if (-not (Test-Path (Join-Path $venv "Scripts\python.exe"))) {
    Write-Host "==> Создаю venv и ставлю зависимости backend..." -ForegroundColor Cyan
    & $py -m venv $venv
    $venvPy = Join-Path $venv "Scripts\python.exe"
    & $venvPy -m pip install --upgrade pip
    $pyproject = Join-Path $backend "pyproject.toml"
    $deps = & $venvPy -c "import tomllib; d=tomllib.load(open(r'$pyproject','rb')); print('\n'.join(d['project']['dependencies']))"
    & $venvPy -m pip install $deps
}

# --- frontend: npm install (только если нет node_modules) ---
if (-not (Test-Path (Join-Path $frontend "node_modules"))) {
    Write-Host "==> Ставлю зависимости frontend (npm install)..." -ForegroundColor Cyan
    Push-Location $frontend
    npm install
    Pop-Location
}

$venvPy = Join-Path $venv "Scripts\python.exe"

Write-Host "==> Запускаю backend  -> http://localhost:8000" -ForegroundColor Green
Start-Process powershell -ArgumentList @(
    "-NoExit", "-Command",
    "Set-Location '$backend'; & '$venvPy' -m uvicorn app.main:app --reload --host 0.0.0.0 --port 8000"
)

Write-Host "==> Запускаю frontend -> http://localhost:3000" -ForegroundColor Green
Start-Process powershell -ArgumentList @(
    "-NoExit", "-Command",
    "Set-Location '$frontend'; npm run dev"
)

Write-Host ""
Write-Host "Готово. Backend: http://localhost:8000   Frontend: http://localhost:3000" -ForegroundColor Yellow
Write-Host "Логи в двух открывшихся окнах. Закройте их, чтобы остановить." -ForegroundColor DarkGray
