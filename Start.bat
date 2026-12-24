@echo off
cd /d "%~dp0"
if exist .venv\Scripts\python.exe goto venv
python -c "import sklearn,numpy; assert sklearn.__version__=='1.8.0' and numpy.__version__=='2.4.2'" >nul 2>&1
if not errorlevel 1 (
  python app.py
  if errorlevel 1 goto portable
  exit /b 0
)
python -m venv .venv || goto portable
:venv
.venv\Scripts\python.exe -c "import sklearn,numpy" 2>nul || .venv\Scripts\python.exe -m pip install -r requirements.txt
.venv\Scripts\python.exe app.py || goto portable
exit /b 0
:portable
echo Could not launch the Python lab. Opening the offline studio instead.
start "" SentinelAI.html
pause
