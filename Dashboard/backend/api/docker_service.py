"""
Docker Engine service layer.
Communicates with Docker via the docker-py SDK.
"""

import docker
import logging
from datetime import datetime

logger = logging.getLogger(__name__)


def get_client():
    try:
        client = docker.from_env()
        client.ping()
        return client
    except Exception as e:
        logger.error(f"Docker connection failed: {e}")
        return None


def format_bytes(size):
    for unit in ['B', 'KB', 'MB', 'GB', 'TB']:
        if size < 1024:
            return f"{size:.1f} {unit}"
        size /= 1024
    return f"{size:.1f} PB"


def format_timestamp(ts):
    if not ts:
        return "N/A"
    try:
        if isinstance(ts, str):
            ts = ts.split('.')[0].replace('T', ' ')
            return ts
        return str(ts)
    except:
        return str(ts)


# ─── CONTAINERS ───────────────────────────────────────────────────────────────

def list_containers(all_containers=True):
    client = get_client()
    if not client:
        return {"error": "Docker not available", "containers": []}

    containers = []
    try:
        for c in client.containers.list(all=all_containers):
            attrs = c.attrs
            net = attrs.get('NetworkSettings', {})
            ports = net.get('Ports', {})
            port_list = []
            for container_port, host_bindings in ports.items():
                if host_bindings:
                    for hb in host_bindings:
                        port_list.append(f"{hb['HostPort']}:{container_port}")
                else:
                    port_list.append(container_port)

            # CPU / Memory stats
            stats = {}
            try:
                raw = c.stats(stream=False)
                cpu_delta = raw['cpu_stats']['cpu_usage']['total_usage'] - \
                            raw['precpu_stats']['cpu_usage']['total_usage']
                system_delta = raw['cpu_stats']['system_cpu_usage'] - \
                               raw['precpu_stats']['system_cpu_usage']
                num_cpus = raw['cpu_stats']['online_cpus'] if 'online_cpus' in raw['cpu_stats'] else 1
                cpu_pct = (cpu_delta / system_delta) * num_cpus * 100 if system_delta > 0 else 0

                mem_usage = raw['memory_stats'].get('usage', 0)
                mem_limit = raw['memory_stats'].get('limit', 1)
                mem_pct = (mem_usage / mem_limit) * 100

                stats = {
                    "cpu_percent": round(cpu_pct, 2),
                    "memory_usage": format_bytes(mem_usage),
                    "memory_limit": format_bytes(mem_limit),
                    "memory_percent": round(mem_pct, 2),
                }
            except:
                stats = {"cpu_percent": 0, "memory_usage": "N/A", "memory_limit": "N/A", "memory_percent": 0}

            state = attrs.get('State', {})
            containers.append({
                "id": c.short_id,
                "full_id": c.id,
                "name": c.name,
                "image": c.image.tags[0] if c.image.tags else str(c.image.short_id),
                "status": c.status,
                "state": state.get('Status', c.status),
                "created": format_timestamp(attrs.get('Created', '')),
                "started": format_timestamp(state.get('StartedAt', '')),
                "ports": port_list,
                "labels": c.labels,
                "restart_count": state.get('RestartCount', 0),
                **stats,
            })
    except Exception as e:
        logger.error(f"Error listing containers: {e}")
        return {"error": str(e), "containers": []}

    return {"containers": containers, "total": len(containers)}


def get_container_logs(container_id, lines=100):
    client = get_client()
    if not client:
        return {"error": "Docker not available", "logs": ""}
    try:
        c = client.containers.get(container_id)
        logs = c.logs(tail=lines, timestamps=True).decode('utf-8', errors='replace')
        return {"logs": logs, "container": c.name}
    except Exception as e:
        return {"error": str(e), "logs": ""}


def container_action(container_id, action):
    client = get_client()
    if not client:
        return {"success": False, "error": "Docker not available"}
    try:
        c = client.containers.get(container_id)
        if action == "start":
            c.start()
        elif action == "stop":
            c.stop(timeout=10)
        elif action == "restart":
            c.restart(timeout=10)
        elif action == "pause":
            c.pause()
        elif action == "unpause":
            c.unpause()
        elif action == "remove":
            c.remove(force=True)
        else:
            return {"success": False, "error": f"Unknown action: {action}"}
        return {"success": True, "action": action, "container": c.name}
    except Exception as e:
        return {"success": False, "error": str(e)}


def deploy_container(config):
    """Deploy a new container from config dict."""
    client = get_client()
    if not client:
        return {"success": False, "error": "Docker not available"}
    try:
        image = config.get("image")
        name = config.get("name")
        ports_raw = config.get("ports", {})   # e.g. {"80/tcp": 8080}
        env_raw = config.get("environment", [])
        restart_policy = config.get("restart_policy", "unless-stopped")
        cpu_limit = config.get("cpu_limit")
        mem_limit = config.get("mem_limit")

        kwargs = dict(
            image=image,
            name=name,
            ports=ports_raw,
            environment=env_raw,
            detach=True,
            restart_policy={"Name": restart_policy},
        )
        if mem_limit:
            kwargs["mem_limit"] = mem_limit
        if cpu_limit:
            kwargs["nano_cpus"] = int(float(cpu_limit) * 1e9)

        # Pull image first
        try:
            client.images.pull(image)
        except Exception:
            pass  # image may already exist locally

        c = client.containers.run(**kwargs)
        return {"success": True, "container_id": c.short_id, "name": c.name}
    except Exception as e:
        return {"success": False, "error": str(e)}


# ─── IMAGES ───────────────────────────────────────────────────────────────────

def list_images():
    client = get_client()
    if not client:
        return {"error": "Docker not available", "images": []}
    try:
        images = []
        for img in client.images.list():
            images.append({
                "id": img.short_id.replace("sha256:", ""),
                "full_id": img.id,
                "tags": img.tags if img.tags else ["<none>:<none>"],
                "created": format_timestamp(img.attrs.get('Created', '')),
                "size": format_bytes(img.attrs.get('Size', 0)),
                "size_bytes": img.attrs.get('Size', 0),
            })
        images.sort(key=lambda x: x['size_bytes'], reverse=True)
        return {"images": images, "total": len(images)}
    except Exception as e:
        return {"error": str(e), "images": []}


def pull_image(image_name):
    client = get_client()
    if not client:
        return {"success": False, "error": "Docker not available"}
    try:
        client.images.pull(image_name)
        return {"success": True, "image": image_name}
    except Exception as e:
        return {"success": False, "error": str(e)}


def remove_image(image_id, force=False):
    client = get_client()
    if not client:
        return {"success": False, "error": "Docker not available"}
    try:
        client.images.remove(image_id, force=force)
        return {"success": True}
    except Exception as e:
        return {"success": False, "error": str(e)}


# ─── NETWORKS ─────────────────────────────────────────────────────────────────

def list_networks():
    client = get_client()
    if not client:
        return {"error": "Docker not available", "networks": []}
    try:
        networks = []
        for n in client.networks.list():
            ipam = n.attrs.get('IPAM', {}).get('Config', [])
            subnet = ipam[0].get('Subnet', 'N/A') if ipam else 'N/A'
            networks.append({
                "id": n.short_id,
                "name": n.name,
                "driver": n.attrs.get('Driver', 'N/A'),
                "scope": n.attrs.get('Scope', 'N/A'),
                "subnet": subnet,
                "containers": len(n.attrs.get('Containers', {})),
                "created": format_timestamp(n.attrs.get('Created', '')),
            })
        return {"networks": networks, "total": len(networks)}
    except Exception as e:
        return {"error": str(e), "networks": []}


# ─── VOLUMES ──────────────────────────────────────────────────────────────────

def list_volumes():
    client = get_client()
    if not client:
        return {"error": "Docker not available", "volumes": []}
    try:
        volumes = []
        for v in client.volumes.list():
            volumes.append({
                "name": v.name,
                "driver": v.attrs.get('Driver', 'local'),
                "mountpoint": v.attrs.get('Mountpoint', 'N/A'),
                "created": format_timestamp(v.attrs.get('CreatedAt', '')),
                "labels": v.attrs.get('Labels') or {},
            })
        return {"volumes": volumes, "total": len(volumes)}
    except Exception as e:
        return {"error": str(e), "volumes": []}


# ─── SYSTEM INFO ──────────────────────────────────────────────────────────────

def get_system_info():
    client = get_client()
    if not client:
        return {"error": "Docker not available", "connected": False}
    try:
        info = client.info()
        version = client.version()
        return {
            "connected": True,
            "docker_version": version.get('Version', 'N/A'),
            "api_version": version.get('ApiVersion', 'N/A'),
            "os": info.get('OperatingSystem', 'N/A'),
            "arch": info.get('Architecture', 'N/A'),
            "cpus": info.get('NCPU', 0),
            "total_memory": format_bytes(info.get('MemTotal', 0)),
            "containers_running": info.get('ContainersRunning', 0),
            "containers_stopped": info.get('ContainersStopped', 0),
            "containers_paused": info.get('ContainersPaused', 0),
            "images_count": info.get('Images', 0),
            "server_version": info.get('ServerVersion', 'N/A'),
            "storage_driver": info.get('Driver', 'N/A'),
            "kernel_version": info.get('KernelVersion', 'N/A'),
        }
    except Exception as e:
        return {"connected": False, "error": str(e)}
