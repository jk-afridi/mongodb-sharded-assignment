#!/usr/bin/env bash
# Runs once when the Codespace is created: installs MongoDB 8.0 + mongosh and the backend's Python packages.
set -e
sudo apt-get update
sudo apt-get install -y gnupg curl python3-venv
curl -fsSL https://www.mongodb.org/static/pgp/server-8.0.asc \
  | sudo gpg --batch --yes -o /usr/share/keyrings/mongodb-server-8.0.gpg --dearmor
echo "deb [ arch=amd64,arm64 signed-by=/usr/share/keyrings/mongodb-server-8.0.gpg ] https://repo.mongodb.org/apt/ubuntu noble/mongodb-org/8.0 multiverse" \
  | sudo tee /etc/apt/sources.list.d/mongodb-org-8.0.list
sudo apt-get update
sudo apt-get install -y mongodb-org

cd "$(dirname "$0")/../backend"
python3 -m venv venv
venv/bin/pip install -r requirements.txt
[ -f .env ] || cp .env.example .env
echo "Setup complete: $(mongod --version | head -1), mongosh $(mongosh --version)"
