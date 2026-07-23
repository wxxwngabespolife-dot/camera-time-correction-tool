#!/bin/bash
set -e
cd "$(dirname "$0")"

echo "==============================================="
echo " SUZURI 自動出品ツール を起動します"
echo "==============================================="

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js が見つかりません。"
  echo "https://nodejs.org/ から LTS版をインストールしてから、再度このファイルを実行してください。"
  read -n 1 -s -r -p "続けるには何かキーを押してください..."
  exit 1
fi

if [ ! -f ".env" ]; then
  cp ".env.example" ".env"
  echo ".env ファイルを作成しました。"
  echo "テキストエディタで .env を開きます。SUZURI_ACCESS_TOKEN にご自身のアクセストークンを入力して保存し、"
  echo "エディタを閉じてからこのウィンドウに戻って何かキーを押してください。"
  open -e ".env" 2>/dev/null || open ".env" 2>/dev/null || true
  read -n 1 -s -r -p "続けるには何かキーを押してください..."
fi

if [ ! -d "node_modules" ]; then
  echo "初回起動のため、必要なファイルをインストールします(数分かかることがあります)。"
  npm install
fi

( sleep 2 && open "http://127.0.0.1:4173" ) &
npm start
