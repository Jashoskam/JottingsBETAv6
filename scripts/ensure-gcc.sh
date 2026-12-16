#!/usr/bin/env bash
# ==============================================================================
# Jottings Code Runner Environment Pre-configuration Script
# Ensures GCC (C11/C17) and G++ (C++17/C++20) toolchains are installed
# and accessible for native C/C++ program execution.
# ==============================================================================

set -eo pipefail

echo "=========================================================="
echo " [Code Runner Setup] Verifying C/C++ Compiler Environment "
echo "=========================================================="

if command -v gcc >/dev/null 2>&1 && command -v g++ >/dev/null 2>&1; then
  GCC_PATH=$(which gcc)
  GPP_PATH=$(which g++)
  GCC_VER=$(gcc --version | head -n 1)
  echo "✓ GCC compiler detected: ${GCC_PATH}"
  echo "  Version: ${GCC_VER}"
  echo "✓ G++ compiler detected: ${GPP_PATH}"
  echo "✓ Code runner environment is ready for C/C++ execution."
  exit 0
fi

echo "⚠️  GCC not detected in PATH. Starting container pre-configuration..."

if command -v apt-get >/dev/null 2>&1; then
  echo "--> Updating apt package lists and installing gcc and g++..."
  export DEBIAN_FRONTEND=noninteractive
  if [ "$EUID" -ne 0 ] && command -v sudo >/dev/null 2>&1; then
    sudo apt-get update -y -q
    sudo apt-get install -y -q --no-install-recommends gcc g++ build-essential
  else
    apt-get update -y -q
    apt-get install -y -q --no-install-recommends gcc g++ build-essential
  fi
elif command -v apk >/dev/null 2>&1; then
  echo "--> Alpine Linux detected. Installing gcc and g++ via apk..."
  apk add --no-cache gcc g++ build-base
elif command -v yum >/dev/null 2>&1; then
  echo "--> RHEL/CentOS/Amazon Linux detected. Installing gcc via yum..."
  yum install -y gcc gcc-c++
elif command -v brew >/dev/null 2>&1; then
  echo "--> macOS Homebrew detected. Installing gcc..."
  brew install gcc
else
  echo "❌ Unsupported package manager. Please manually install GCC and add it to PATH."
  exit 1
fi

if command -v gcc >/dev/null 2>&1; then
  echo "✓ GCC successfully installed at: $(which gcc)"
  gcc --version | head -n 1
else
  echo "❌ GCC installation could not be verified."
  exit 1
fi

echo "=========================================================="
echo " [Code Runner Setup] Pre-configuration complete!         "
echo "=========================================================="
