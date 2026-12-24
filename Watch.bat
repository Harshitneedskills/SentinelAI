@echo off
cd /d "%~dp0"
if not exist .venv\Scripts\python.exe python -m venv .venv
.venv\Scripts\python.exe -m pip install -r requirements-full.txt || goto exit
if not exist traffic.npz .venv\Scripts\python.exe prepare.py
.venv\Scripts\python.exe -u retrain.py --watch --reports
:exit
pause
