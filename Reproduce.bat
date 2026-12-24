@echo off
cd /d "%~dp0"
if not exist .venv\Scripts\python.exe python -m venv .venv
set "PY=.venv\Scripts\python.exe"
"%PY%" -m pip install -r requirements-full.txt || goto failed
for %%S in (research.py adapt.py prepare.py graph_lab.py validate.py transfer.py calibration.py external_graph.py build.py) do (
 "%PY%" -u %%S || goto failed
)
"%PY%" -u retrain.py --reports --initial || goto failed
start "" SentinelAI.html
exit /b 0
:failed
echo Reproduction stopped. See the error above.
pause
exit /b 1
