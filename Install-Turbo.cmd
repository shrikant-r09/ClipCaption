@echo off
cd /d "%~dp0"
echo Downloading multilingual Large v3 Turbo from Hugging Face. Allow several GB of disk space.
python -c "from faster_whisper import WhisperModel; WhisperModel('turbo',device='cpu',compute_type='int8'); print('Ready. Select Large v3 Turbo in the editor.')"
pause
