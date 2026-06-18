/* ─── K8s Docker Dashboard — Frontend Controller ─────────────────────────── */
'use strict';

const API = '/api';
let autoRefreshTimer;
let countdown = 30;
let currentView = 'overview';
const events = [];

// ─── ROUTER ─────────────────────────────────────────────────────────────────
function navigate(view) {
  document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
  const el = document.getElementById(`view-${view}`);
  const nav = document.querySelector(`[data-view="${view}"]`);
  if (el) el.classList.add('active');
  if (nav) nav.classList.add('active');
  document.getElementById('breadcrumb-current').textContent = view;
  currentView = view;
  loadView(view);
}

function loadView(view) {
  switch (view) {
    case 'overview':   loadOverview(); break;
    case 'containers': loadContainers(); break;
    case 'images':     loadImages(); break;
    case 'networks':   loadNetworks(); break;
    case 'volumes':    loadVolumes(); break;
    case 'deploy':     updateYamlPreview(); break;
  }
}

// ─── API HELPERS ─────────────────────────────────────────────────────────────
async function apiFetch(path, opts = {}) {
  try {
    const res = await fetch(API + path, {
      headers: { 'Content-Type': 'application/json' },
      ...opts
    });
    return await res.json();
  } catch (e) {
    return { error: e.message };
  }
}

// ─── TOAST ────────────────────────────────────────────────────────────────────
function toast(msg, type = 'info') {
  const icons = { success: '✓', error: '✕', info: 'ℹ' };
  const t = document.createElement('div');
  t.className = `toast ${type}`;
  t.innerHTML = `<span class="toast-icon">${icons[type]}</span><span class="toast-msg">${msg}</span>`;
  document.getElementById('toast-container').appendChild(t);
  setTimeout(() => t.remove(), 3500);
}

// ─── EVENT LOG ────────────────────────────────────────────────────────────────
function logEvent(msg) {
  const now = new Date().toLocaleTimeString();
  events.unshift({ time: now, msg });
  if (events.length > 30) events.pop();
  const log = document.getElementById('event-log');
  if (log) {
    log.innerHTML = events.map(e =>
      `<div class="event-item">
        <span class="event-time">${e.time}</span>
        <span class="event-msg">${e.msg}</span>
      </div>`
    ).join('');
  }
}

// ─── STATUS HELPERS ───────────────────────────────────────────────────────────
function statusBadge(status) {
  const s = (status || '').toLowerCase();
  const cls = s.includes('up') || s === 'running' ? 'running'
    : s === 'exited' || s === 'stopped' ? 'exited'
    : s === 'paused' ? 'paused'
    : s === 'created' ? 'created'
    : s === 'restarting' ? 'restarting'
    : 'exited';
  return `<span class="badge badge-${cls}">${status || 'unknown'}</span>`;
}

function progressBar(pct) {
  const cls = pct > 80 ? 'danger' : pct > 60 ? 'warn' : '';
  return `<span class="progress-bar"><span class="progress-fill ${cls}" style="width:${Math.min(pct,100)}%"></span></span>${pct.toFixed(1)}%`;
}

// ─── OVERVIEW ─────────────────────────────────────────────────────────────────
async function loadOverview() {
  const [sys, ctrs] = await Promise.all([
    apiFetch('/system/'),
    apiFetch('/containers/')
  ]);

  const cards = document.getElementById('system-cards');
  if (sys.error) {
    cards.innerHTML = `<div class="sys-card"><div class="sys-card-label">Docker</div><div class="sys-card-value" style="color:var(--red);font-size:14px">Not Connected</div><div class="sys-card-sub">${sys.error}</div></div>`;
    setDockerStatus(false);
    return;
  }
  setDockerStatus(true, sys.docker_version);

  cards.innerHTML = `
    <div class="sys-card green">
      <div class="sys-card-label">Running</div>
      <div class="sys-card-value">${sys.containers_running}</div>
      <div class="sys-card-sub">containers active</div>
    </div>
    <div class="sys-card red">
      <div class="sys-card-label">Stopped</div>
      <div class="sys-card-value">${sys.containers_stopped}</div>
      <div class="sys-card-sub">containers stopped</div>
    </div>
    <div class="sys-card">
      <div class="sys-card-label">Images</div>
      <div class="sys-card-value">${sys.images_count}</div>
      <div class="sys-card-sub">local images</div>
    </div>
    <div class="sys-card purple">
      <div class="sys-card-label">CPUs</div>
      <div class="sys-card-value">${sys.cpus}</div>
      <div class="sys-card-sub">${sys.arch}</div>
    </div>
    <div class="sys-card yellow">
      <div class="sys-card-label">Memory</div>
      <div class="sys-card-value" style="font-size:18px">${sys.total_memory}</div>
      <div class="sys-card-sub">total available</div>
    </div>
    <div class="sys-card">
      <div class="sys-card-label">Docker</div>
      <div class="sys-card-value" style="font-size:16px">${sys.docker_version}</div>
      <div class="sys-card-sub">${sys.storage_driver} · ${sys.os}</div>
    </div>
  `;

  drawDonut(sys.containers_running, sys.containers_stopped, sys.containers_paused || 0);

  if (!ctrs.error) {
    document.getElementById('badge-containers').textContent = ctrs.total || 0;
  }
}

function setDockerStatus(connected, version = '') {
  const dot = document.querySelector('.status-dot');
  const txt = document.querySelector('.status-text');
  dot.className = 'status-dot ' + (connected ? 'connected' : 'error');
  txt.textContent = connected ? `Docker ${version}` : 'Not connected';
}

// ─── DONUT CHART ──────────────────────────────────────────────────────────────
function drawDonut(running, stopped, paused) {
  const canvas = document.getElementById('statusChart');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const total = running + stopped + paused || 1;
  const slices = [
    { value: running, color: '#22c55e', label: 'Running' },
    { value: stopped, color: '#ef4444', label: 'Stopped' },
    { value: paused,  color: '#f59e0b', label: 'Paused'  },
  ].filter(s => s.value > 0);

  const cx = 100, cy = 100, r = 80, ir = 55;
  ctx.clearRect(0, 0, 200, 200);

  let angle = -Math.PI / 2;
  slices.forEach(s => {
    const sweep = (s.value / total) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, r, angle, angle + sweep);
    ctx.closePath();
    ctx.fillStyle = s.color;
    ctx.fill();
    angle += sweep;
  });

  // Inner circle cutout
  ctx.beginPath();
  ctx.arc(cx, cy, ir, 0, Math.PI * 2);
  ctx.fillStyle = '#111827';
  ctx.fill();

  // Center text
  ctx.fillStyle = '#e2e8f4';
  ctx.font = 'bold 24px JetBrains Mono, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(running + stopped + paused, cx, cy - 8);
  ctx.fillStyle = '#7b8fa8';
  ctx.font = '11px JetBrains Mono, monospace';
  ctx.fillText('containers', cx, cy + 12);

  const legend = document.getElementById('donut-legend');
  if (legend) {
    legend.innerHTML = slices.map(s =>
      `<div class="legend-item">
        <span class="legend-dot" style="background:${s.color}"></span>
        <span style="color:var(--text-secondary)">${s.label}</span>
        <span style="color:var(--text-primary);font-family:var(--font-mono);margin-left:auto">${s.value}</span>
      </div>`
    ).join('');
  }
}

// ─── CONTAINERS ────────────────────────────────────────────────────────────────
async function loadContainers() {
  const showAll = document.getElementById('show-all')?.checked !== false;
  const data = await apiFetch(`/containers/?all=${showAll}`);
  const tbody = document.getElementById('container-tbody');
  if (!tbody) return;

  if (data.error) {
    tbody.innerHTML = `<tr><td colspan="7" class="loading-row" style="color:var(--red)">${data.error}</td></tr>`;
    return;
  }

  document.getElementById('badge-containers').textContent = data.total || 0;

  renderContainers(data.containers);
  logEvent(`Loaded ${data.total} containers`);
}

function renderContainers(list) {
  const tbody = document.getElementById('container-tbody');
  const search = (document.getElementById('container-search')?.value || '').toLowerCase();
  const filtered = list.filter(c =>
    c.name.toLowerCase().includes(search) || c.image.toLowerCase().includes(search)
  );

  if (!filtered.length) {
    tbody.innerHTML = `<tr><td colspan="7" class="loading-row">No containers found</td></tr>`;
    return;
  }

  tbody.innerHTML = filtered.map(c => {
    const ports = c.ports.length ? c.ports.slice(0,3).join(', ') : '—';
    const running = c.status === 'running';
    return `<tr>
      <td><span style="color:var(--text-primary);font-weight:500">${c.name}</span>
          <br><span class="mono" style="color:var(--text-muted);font-size:10px">${c.id}</span></td>
      <td><span class="mono">${c.image}</span></td>
      <td>${statusBadge(c.state || c.status)}</td>
      <td>${progressBar(c.cpu_percent || 0)}</td>
      <td>
        ${progressBar(c.memory_percent || 0)}
        <br><span style="font-size:10px;color:var(--text-muted)">${c.memory_usage} / ${c.memory_limit}</span>
      </td>
      <td><span class="mono" style="font-size:11px">${ports}</span></td>
      <td>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          ${running
            ? `<button class="btn-sm" onclick="containerAction('${c.id}','stop')">Stop</button>
               <button class="btn-sm" onclick="containerAction('${c.id}','restart')">Restart</button>`
            : `<button class="btn-sm green-btn" onclick="containerAction('${c.id}','start')">Start</button>`
          }
          <button class="btn-sm" onclick="showLogs('${c.id}','${c.name}')">Logs</button>
          <button class="btn-sm danger" onclick="containerAction('${c.id}','remove')">Remove</button>
        </div>
      </td>
    </tr>`;
  }).join('');
}

window.containerAction = async function(id, action) {
  const confirmActions = ['remove'];
  if (confirmActions.includes(action) && !confirm(`${action} container ${id}?`)) return;
  const data = await apiFetch(`/containers/${id}/${action}/`, { method: 'POST' });
  if (data.success) {
    toast(`Container ${action}: ${data.container || id}`, 'success');
    logEvent(`${action} → ${data.container || id}`);
    setTimeout(loadContainers, 800);
  } else {
    toast(`Error: ${data.error}`, 'error');
  }
};

window.showLogs = async function(id, name) {
  const modal = document.getElementById('logs-modal');
  const output = document.getElementById('log-output');
  document.getElementById('logs-title').textContent = `Logs — ${name}`;
  output.textContent = 'Loading...';
  modal.style.display = 'flex';

  const data = await apiFetch(`/containers/${id}/logs/?lines=200`);
  output.textContent = data.logs || data.error || 'No logs available';
  output.scrollTop = output.scrollHeight;
};

// ─── IMAGES ──────────────────────────────────────────────────────────────────
async function loadImages() {
  const data = await apiFetch('/images/');
  const tbody = document.getElementById('image-tbody');
  if (!tbody) return;

  if (data.error) {
    tbody.innerHTML = `<tr><td colspan="5" class="loading-row" style="color:var(--red)">${data.error}</td></tr>`;
    return;
  }

  document.getElementById('badge-images').textContent = data.total || 0;
  renderImages(data.images);
}

function renderImages(list) {
  const tbody = document.getElementById('image-tbody');
  const search = (document.getElementById('image-search')?.value || '').toLowerCase();
  const filtered = list.filter(img =>
    img.tags.join(' ').toLowerCase().includes(search) || img.id.includes(search)
  );

  if (!filtered.length) {
    tbody.innerHTML = `<tr><td colspan="5" class="loading-row">No images found</td></tr>`;
    return;
  }

  tbody.innerHTML = filtered.map(img => `<tr>
    <td><span style="color:var(--text-primary)">${img.tags[0]}</span>
        ${img.tags.length > 1 ? `<span style="color:var(--text-muted);font-size:10px"> +${img.tags.length-1} more</span>` : ''}</td>
    <td><span class="mono" style="color:var(--text-muted)">${img.id}</span></td>
    <td><span class="mono" style="font-size:11px">${img.created}</span></td>
    <td><span class="mono">${img.size}</span></td>
    <td>
      <button class="btn-sm danger" onclick="removeImage('${img.id}')">Remove</button>
    </td>
  </tr>`).join('');
}

window.removeImage = async function(id) {
  if (!confirm(`Remove image ${id}?`)) return;
  const data = await apiFetch(`/images/${id}/?force=true`, { method: 'DELETE' });
  if (data.success) {
    toast('Image removed', 'success');
    logEvent(`Removed image ${id}`);
    loadImages();
  } else {
    toast(`Error: ${data.error}`, 'error');
  }
};

// ─── NETWORKS ─────────────────────────────────────────────────────────────────
async function loadNetworks() {
  const data = await apiFetch('/networks/');
  const tbody = document.getElementById('network-tbody');
  if (!tbody) return;

  if (data.error || !data.networks) {
    tbody.innerHTML = `<tr><td colspan="6" class="loading-row">${data.error || 'No data'}</td></tr>`;
    return;
  }

  tbody.innerHTML = data.networks.map(n => `<tr>
    <td style="color:var(--text-primary)">${n.name}</td>
    <td><span class="badge badge-created">${n.driver}</span></td>
    <td><span class="mono" style="font-size:11px">${n.scope}</span></td>
    <td><span class="mono" style="font-size:11px">${n.subnet}</span></td>
    <td>${n.containers}</td>
    <td><span class="mono" style="font-size:11px">${n.created}</span></td>
  </tr>`).join('') || `<tr><td colspan="6" class="loading-row">No networks</td></tr>`;
}

// ─── VOLUMES ──────────────────────────────────────────────────────────────────
async function loadVolumes() {
  const data = await apiFetch('/volumes/');
  const tbody = document.getElementById('volume-tbody');
  if (!tbody) return;

  if (data.error || !data.volumes) {
    tbody.innerHTML = `<tr><td colspan="4" class="loading-row">${data.error || 'No data'}</td></tr>`;
    return;
  }

  tbody.innerHTML = data.volumes.map(v => `<tr>
    <td style="color:var(--text-primary)">${v.name}</td>
    <td>${v.driver}</td>
    <td><span class="mono" style="font-size:11px;color:var(--text-muted)">${v.mountpoint}</span></td>
    <td><span class="mono" style="font-size:11px">${v.created}</span></td>
  </tr>`).join('') || `<tr><td colspan="4" class="loading-row">No volumes</td></tr>`;
}

// ─── DEPLOY ───────────────────────────────────────────────────────────────────
function getDeployConfig() {
  const ports = {};
  document.querySelectorAll('.port-row').forEach(row => {
    const host = row.querySelector('.port-host').value.trim();
    const ctr = row.querySelector('.port-container').value.trim();
    const proto = row.querySelector('.port-proto').value;
    if (host && ctr) ports[`${ctr}/${proto}`] = parseInt(host);
  });

  const env = [];
  document.querySelectorAll('.env-row').forEach(row => {
    const k = row.querySelector('.env-key').value.trim();
    const v = row.querySelector('.env-val').value.trim();
    if (k) env.push(`${k}=${v}`);
  });

const cpuVal = document.getElementById('d-cpu').value.trim();
const memVal = document.getElementById('d-mem').value.trim();

return {
  image: document.getElementById('d-image').value.trim(),
  name: document.getElementById('d-name').value.trim() || undefined,
  ports,
  environment: env,
  cpu_limit: cpuVal ? parseFloat(cpuVal) : undefined,
  mem_limit: memVal ? memVal + 'm' : undefined,
  restart_policy: document.getElementById('d-restart').value,
};
}

function updateYamlPreview() {
  const cfg = getDeployConfig();
  const yaml = `# Docker Container Configuration
image: ${cfg.image || '<image>'}
name: ${cfg.name || '<auto>'}
restart_policy: ${cfg.restart_policy}
${Object.keys(cfg.ports).length ? `ports:
${Object.entries(cfg.ports).map(([k,v]) => `  - "${v}:${k}"`).join('\n')}` : 'ports: []'}
${cfg.environment.length ? `environment:
${cfg.environment.map(e => `  - ${e}`).join('\n')}` : 'environment: []'}
${cfg.cpu_limit ? `cpu_limit: ${cfg.cpu_limit}` : ''}
${cfg.mem_limit ? `mem_limit: ${cfg.mem_limit}` : ''}`;
  document.getElementById('yaml-code').textContent = yaml.trim();
}

document.getElementById('deploy-btn').addEventListener('click', async () => {
  const cfg = getDeployConfig();
  if (!cfg.image) { toast('Image name is required', 'error'); return; }

  const logWrap = document.getElementById('deploy-log-wrap');
  const log = document.getElementById('deploy-log');
  logWrap.style.display = 'block';
  log.innerHTML = '<div class="log-entry info">▶ Initiating deployment...</div>';

  const btn = document.getElementById('deploy-btn');
  btn.disabled = true;
  btn.textContent = 'Deploying...';

  log.innerHTML += `<div class="log-entry info">↓ Pulling image: ${cfg.image}</div>`;
  const data = await apiFetch('/containers/', { method: 'POST', body: JSON.stringify(cfg) });

  if (data.success) {
    log.innerHTML += `<div class="log-entry success">✓ Container created: ${data.name}</div>`;
    log.innerHTML += `<div class="log-entry success">✓ ID: ${data.container_id}</div>`;
    log.innerHTML += `<div class="log-entry success">✓ Deployment complete!</div>`;
    toast(`Deployed: ${data.name}`, 'success');
    logEvent(`Deployed ${cfg.image} → ${data.name}`);
  } else {
    log.innerHTML += `<div class="log-entry error">✕ Error: ${data.error}</div>`;
    toast(`Deploy failed: ${data.error}`, 'error');
  }

  btn.disabled = false;
  btn.textContent = 'Deploy Container';
});

// Live preview update
['d-image','d-name','d-cpu','d-mem','d-restart'].forEach(id => {
  document.getElementById(id)?.addEventListener('input', updateYamlPreview);
});

document.getElementById('add-port-btn').addEventListener('click', () => {
  const row = document.createElement('div');
  row.className = 'port-row';
  row.innerHTML = `
    <input type="text" class="form-input port-host" placeholder="Host port">
    <span style="color:var(--text-muted)">:</span>
    <input type="text" class="form-input port-container" placeholder="Container port">
    <select class="form-input port-proto"><option>tcp</option><option>udp</option></select>
    <button onclick="this.parentElement.remove()" style="background:none;border:none;color:var(--red);cursor:pointer;font-size:16px">×</button>`;
  document.getElementById('port-rows').appendChild(row);
  row.querySelectorAll('input,select').forEach(el => el.addEventListener('input', updateYamlPreview));
});

document.getElementById('add-env-btn').addEventListener('click', () => {
  const row = document.createElement('div');
  row.className = 'env-row';
  row.innerHTML = `
    <input type="text" class="form-input env-key" placeholder="KEY">
    <span style="color:var(--text-muted)">=</span>
    <input type="text" class="form-input env-val" placeholder="value">
    <button onclick="this.parentElement.remove()" style="background:none;border:none;color:var(--red);cursor:pointer;font-size:16px">×</button>`;
  document.getElementById('env-rows').appendChild(row);
  row.querySelectorAll('input').forEach(el => el.addEventListener('input', updateYamlPreview));
});

// ─── PULL IMAGE MODAL ─────────────────────────────────────────────────────────
document.getElementById('pull-image-btn').addEventListener('click', () => {
  document.getElementById('pull-modal').style.display = 'flex';
});
document.getElementById('pull-close').addEventListener('click', () => {
  document.getElementById('pull-modal').style.display = 'none';
});
document.getElementById('pull-confirm-btn').addEventListener('click', async () => {
  const image = document.getElementById('pull-image-name').value.trim();
  if (!image) return;
  const status = document.getElementById('pull-status');
  status.innerHTML = `<p style="color:var(--accent);font-family:var(--font-mono);font-size:12px;margin-top:12px">Pulling ${image}...</p>`;
  const data = await apiFetch('/images/', { method: 'POST', body: JSON.stringify({ image }) });
  if (data.success) {
    status.innerHTML = `<p style="color:var(--green);font-size:12px;margin-top:12px">✓ Pulled successfully!</p>`;
    toast(`Pulled: ${image}`, 'success');
    logEvent(`Pulled image: ${image}`);
    setTimeout(() => { document.getElementById('pull-modal').style.display = 'none'; loadImages(); }, 1200);
  } else {
    status.innerHTML = `<p style="color:var(--red);font-size:12px;margin-top:12px">✕ ${data.error}</p>`;
    toast(`Pull failed: ${data.error}`, 'error');
  }
});

// ─── LOGS MODAL ───────────────────────────────────────────────────────────────
document.getElementById('logs-close').addEventListener('click', () => {
  document.getElementById('logs-modal').style.display = 'none';
});

// ─── NAV ──────────────────────────────────────────────────────────────────────
document.querySelectorAll('.nav-item').forEach(item => {
  item.addEventListener('click', e => {
    e.preventDefault();
    navigate(item.dataset.view);
    document.getElementById('sidebar').classList.remove('open');
  });
});

document.getElementById('menuToggle').addEventListener('click', () => {
  document.getElementById('sidebar').classList.toggle('open');
});

// ─── SEARCH FILTERS ───────────────────────────────────────────────────────────
document.getElementById('container-search').addEventListener('input', () => {
  // Re-render with filter — need cached data
  if (currentView === 'containers') loadContainers();
});
document.getElementById('image-search').addEventListener('input', () => {
  if (currentView === 'images') loadImages();
});
document.getElementById('show-all').addEventListener('change', () => {
  if (currentView === 'containers') loadContainers();
});

// ─── AUTO REFRESH ─────────────────────────────────────────────────────────────
function startAutoRefresh() {
  countdown = 30;
  clearInterval(autoRefreshTimer);
  autoRefreshTimer = setInterval(() => {
    countdown--;
    const el = document.getElementById('refresh-countdown');
    if (el) el.textContent = countdown;
    if (countdown <= 0) {
      loadView(currentView);
      countdown = 30;
    }
  }, 1000);
}

document.getElementById('refreshBtn').addEventListener('click', () => {
  loadView(currentView);
  countdown = 30;
});

// ─── INIT ─────────────────────────────────────────────────────────────────────
navigate('overview');
startAutoRefresh();
logEvent('Dashboard initialized');
