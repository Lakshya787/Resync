# Resync

Resync is an AI-powered learning roadmap system that helps users achieve goals through structured steps and daily actions.

## Features

* Goal based learning system
* AI generated roadmap steps
* AI generated daily learning actions
* Progress tracking with steps and actions
* Project submission system
* Skill leveling and EXP system
* Dashboard with progress analytics

## Tech Stack

Frontend

* React
* Vite
* Axios

Backend

* Node.js
* Express
* MongoDB
* Mongoose

AI

* Gemini API

## Project Structure

```
Resync
│
├── frontend
│   ├── React application
│
├── backend
│   ├── Express server
│   ├── Controllers
│   ├── Models
│   ├── Services
```

## Setup Instructions

### Backend

```
cd backend
npm install
npm run dev
```

### Frontend

```
cd frontend
npm install
npm run dev
```

## Environment Variables

Create `.env` in `backend/` (see `backend/.env.example`):

```
PORT=8000
NODE_ENV=development
MONGODB_URI=your_mongo_connection
JWT_SECRET=your_jwt_secret
FRONTEND_URL=http://localhost:5173
CORS_ORIGINS=http://localhost:5173
BREVO_API_KEY=your_brevo_api_key
GEMINI_API_KEY=your_gemini_api_key
GEMINI_API_KEY_1=optional_fallback_gemini_key
PYTHON_AI_API_URL=https://resync-zq7l.onrender.com
YOUTUBE_API_KEY=optional_youtube_api_key
SUPADATA_API_KEY=optional_supadata_api_key
COOKIE_SAME_SITE=lax
COOKIE_SECURE=false
```

Create `.env` in `frontend/` if needed (see `frontend/.env.example`):

```
VITE_API_URL=
VITE_PROXY_TARGET=http://localhost:8000
```

## Future Improvements

* AI mentor guidance
* Adaptive learning pace
* Better roadmap generation
* Collaboration between learners

## Author

Lakshya
