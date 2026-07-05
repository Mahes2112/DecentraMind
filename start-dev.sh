#!/bin/bash

# Exit on any error
set -e

echo "🚀 Starting Page Segregation Workspace..."

# Kill any existing processes on ports 5173 and 8000
echo "🧹 Cleaning up existing ports..."
npx kill-port 5173 || true
npx kill-port 8000 || true

# Start backend in background
echo "📦 Starting FastAPI backend on http://localhost:8000..."
cd backend
./.venv/bin/uvicorn main:app --port 8000 --reload &
BACKEND_PID=$!
cd ..

# Start frontend in background
echo "💻 Starting Vite frontend on http://localhost:5173..."
cd frontend
npm run dev &
FRONTEND_PID=$!
cd ..

# Function to stop background processes on exit
cleanup() {
  echo "Stopping processes..."
  kill $BACKEND_PID 2>/dev/null || true
  kill $FRONTEND_PID 2>/dev/null || true
  exit
}

# Trap SIGINT and SIGTERM
trap cleanup INT TERM

echo "✨ Services are running!"
echo "   - Frontend: http://localhost:5173"
echo "   - Backend Docs: http://localhost:8000/docs"
echo "Press Ctrl+C to stop all services."

# Keep script running
wait
