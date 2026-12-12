#!/usr/bin/env bash
# Mac/Linux: bash setup.sh
read -rsp "Paste your GEMINI_API_KEY (hidden): " key; echo
read -rp "Google OAuth Client ID (optional, Enter to skip): " gid
gsec=""; [ -n "$gid" ] && read -rsp "Google OAuth Client Secret: " gsec && echo
{
  echo "GEMINI_API_KEY=$key"
  echo "JWT_SECRET=$(head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n')"
  echo "WEB_ORIGIN=http://localhost:3000"
  [ -n "$gid" ] && echo "GOOGLE_CLIENT_ID=$gid" && echo "GOOGLE_CLIENT_SECRET=$gsec"
} > .env
echo ".env created. Now run: docker compose up --build"
