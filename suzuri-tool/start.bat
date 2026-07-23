@echo off
chcp 65001 > nul
cd /d "%~dp0"

echo ===============================================
echo  SUZURI 自動出品ツール を起動します
echo ===============================================

where node > nul 2>nul
if errorlevel 1 (
  echo Node.js が見つかりません。
  echo https://nodejs.org/ から LTS版をインストールしてから、再度このファイルを実行してください。
  pause
  exit /b 1
)

if not exist ".env" (
  copy ".env.example" ".env" > nul
  echo .env ファイルを作成しました。
  echo メモ帳で .env を開きます。SUZURI_ACCESS_TOKEN にご自身のアクセストークンを入力して保存し、
  echo メモ帳を閉じてからこのウィンドウに戻って何かキーを押してください。
  notepad ".env"
  pause
)

if not exist "node_modules" (
  echo 初回起動のため、必要なファイルをインストールします(数分かかることがあります)。
  call npm install
  if errorlevel 1 (
    echo インストールに失敗しました。インターネット接続を確認してください。
    pause
    exit /b 1
  )
)

start "" http://127.0.0.1:4173
call npm start

pause
