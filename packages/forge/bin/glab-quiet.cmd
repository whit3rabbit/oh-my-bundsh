@echo off
if "%~1 %~2 %~3 %~4 %~5"=="auth status --all --output json" (
  echo {"hosts":[]}
  exit /b 0
)
glab %*
