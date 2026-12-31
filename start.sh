#!/bin/sh
set -eu
cd "$(dirname "$0")"
if ! node -e 'process.exit(Number(process.versions.node.split(".")[0])>=24?0:1)' 2>/dev/null; then
  echo "Install Node.js 24 LTS or newer from https://nodejs.org/"
  exit 1
fi
if [ ! -d node_modules/pg ] || [ ! -d node_modules/google-auth-library ] || [ ! -d node_modules/vite ]; then
  npm ci --no-audit --no-fund
fi
npm run build
exec npm start
