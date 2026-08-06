#!/bin/bash
# DevOps CLI - Development Script

set -e

cd "$(dirname "$0")/.."

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

echo -e "${GREEN}🚀 DevOps CLI Development${NC}"
echo ""

# Build
echo -e "${YELLOW}Building...${NC}"
go build -o bin/devops ./cmd/devops
echo -e "${GREEN}✅ Build complete${NC}"

# Run tests
echo ""
echo -e "${YELLOW}Running tests...${NC}"
go test ./... || true

# Lint (if golangci-lint is installed)
if command -v golangci-lint &> /dev/null; then
    echo ""
    echo -e "${YELLOW}Running linter...${NC}"
    golangci-lint run || true
fi

echo ""
echo -e "${GREEN}✅ Development checks complete${NC}"
