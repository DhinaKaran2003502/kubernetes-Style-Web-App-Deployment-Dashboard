# 🐳 KubeDock — Kubernetes-style Docker Dashboard

A production-grade web dashboard for managing Docker containers, images, networks, and volumes — built with **Django**, **Docker SDK for Python**, and a custom dark-themed HTML/CSS/JS frontend.

---

## ✨ Features

| Feature | Description |
|---|---|
| **Overview** | Real-time cluster stats: running/stopped counts, memory, CPU, Docker version |
| **Containers** | List all containers with CPU/memory gauges, status badges, start/stop/restart/remove actions |
| **Logs** | View live container logs in a modal overlay |
| **Deploy** | Deploy new containers via a form — ports, env vars, CPU/memory limits, restart policy |
| **Images** | Browse local images, pull new ones, remove unused images |
| **Networks** | View all Docker networks with driver/scope/subnet info |
| **Volumes** | View persistent storage volumes |
| **Auto-Refresh** | Dashboard auto-refreshes every 30 seconds |

---

## 📁 Project Structure

```
k8s-dashboard/
├── Dockerfile                  # Multi-stage Docker build
├── docker-compose.yml          # Compose file (mounts Docker socket)
├── .dockerignore
├── .gitignore
└── backend/
    ├── manage.py
    ├── settings.py             # Django settings
    ├── urls.py                 # Root URL config
    ├── wsgi.py
    ├── requirements.txt
    ├── api/
    │   ├── __init__.py
    │   ├── urls.py             # /api/* routes
    │   ├── views.py            # Django views (REST endpoints)
    │   └── docker_service.py   # Docker SDK integration layer
    ├── templates/
    │   └── index.html          # SPA shell (served by Django)
    └── static/
        ├── css/
        │   └── dashboard.css   # Dark industrial theme
        └── js/
            └── dashboard.js    # Frontend SPA controller
```

---

## 🚀 Quick Start

### Option A — Docker Compose (Recommended)

```bash
# Clone / download the project
cd k8s-dashboard

# Build and run
docker compose up --build

# Open in browser
open http://localhost:8000
```

> **Note**: The container mounts `/var/run/docker.sock` (read-only) to communicate with Docker Engine. On Linux this works out of the box. On **macOS with Docker Desktop**, the socket is at `/var/run/docker.sock` as well and is passed through automatically.

---

### Option B — Local Development (without Docker)

```bash
cd backend

# Create virtual environment
python -m venv venv
source venv/bin/activate   # Windows: venv\Scripts\activate

# Install dependencies
pip install -r requirements.txt

# Run Django dev server
python manage.py runserver 8000

# Open in browser
open http://localhost:8000
```

Make sure Docker Engine is running locally — the dashboard will connect to it via the default socket.

---

## 🔌 REST API Reference

All endpoints are under `/api/`.

### System
| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/system/` | Docker Engine info, version, resource counts |

### Containers
| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/containers/?all=true` | List all containers |
| POST | `/api/containers/` | Deploy a new container |
| POST | `/api/containers/<id>/start/` | Start container |
| POST | `/api/containers/<id>/stop/` | Stop container |
| POST | `/api/containers/<id>/restart/` | Restart container |
| POST | `/api/containers/<id>/pause/` | Pause container |
| POST | `/api/containers/<id>/unpause/` | Unpause container |
| POST | `/api/containers/<id>/remove/` | Force remove container |
| GET | `/api/containers/<id>/logs/?lines=100` | Fetch container logs |

### Images
| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/images/` | List local images |
| POST | `/api/images/` | Pull image (`{"image": "nginx:latest"}`) |
| DELETE | `/api/images/<id>/?force=true` | Remove image |

### Networks & Volumes
| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/networks/` | List Docker networks |
| GET | `/api/volumes/` | List Docker volumes |

---

### Deploy Container — Request Body

```json
{
  "image": "nginx:latest",
  "name": "my-nginx",
  "ports": { "80/tcp": 8080 },
  "environment": ["ENV=production", "PORT=80"],
  "cpu_limit": "0.5",
  "mem_limit": "512m",
  "restart_policy": "unless-stopped"
}
```

---

## ⚙️ Configuration

Environment variables for the Django app:

| Variable | Default | Description |
|---|---|---|
| `SECRET_KEY` | insecure default | Django secret key (change in prod!) |
| `DEBUG` | `True` | Enable Django debug mode |
| `DOCKER_HOST` | `unix:///var/run/docker.sock` | Docker socket/host URL |

---

## 🔒 Security Notes

- The Docker socket gives **full control over Docker Engine**. Run only on trusted networks or behind authentication middleware.
- In production, set `DEBUG=False` and provide a strong `SECRET_KEY`.
- Consider adding Django authentication (`django.contrib.auth`) in front of all views for production use.

---

## 🛠 Tech Stack

- **Backend**: Python 3.12, Django 4.2, Gunicorn
- **Docker Integration**: `docker-py` SDK v7
- **Frontend**: Vanilla HTML5 / CSS3 / ES2022 JavaScript (no frameworks)
- **Fonts**: JetBrains Mono + Space Grotesk (Google Fonts)
- **Container**: Multi-stage Docker build, non-root user
