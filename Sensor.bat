@echo off
cd /d "%~dp0"
if not exist .venv\Scripts\python.exe python -m venv .venv
.venv\Scripts\python.exe -m pip install -r requirements.txt scapy==2.8.0 || goto exit
.venv\Scripts\python.exe -u sensor.py %*
:exit
pause
