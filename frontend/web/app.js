const api = '/api';
let token = sessionStorage.getItem('mynas.accessToken');
let user;
let files = [];
let activeFolderId = null;
const folderHistory = [];
const typeIcon = { image: '▧', video: '▶', audio: '♪', document: '▤', archive: '▱', other: '▢' };
const typeLabel = { image: 'Image', video: 'Video', audio: 'Audio', document: 'Document', archive: 'Archive', other: 'File' };
const bytes = (value = 0) => value >= 1e9 ? `${(value / 1e9).toFixed(1)} GB` : value >= 1e6 ? `${(value / 1e6).toFixed(1)} MB` : `${(value / 1e3).toFixed(1)} KB`;
const date = (value) => value ? new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(value)) : '—';

async function request(path, options = {}) {
  const headers = new Headers(options.headers);
  if (token) headers.set('Authorization', `Bearer ${token}`);
  const response = await fetch(`${api}${path}`, { ...options, headers });
  if (response.status === 401) { signOut(); throw new Error('Please sign in to MyNAS.'); }
  if (!response.ok) { const body = await response.json().catch(() => ({})); throw new Error(body.message || 'Request could not be completed.'); }
  return response.status === 204 ? undefined : response.json();
}

function signOut() { token = null; user = null; sessionStorage.removeItem('mynas.accessToken'); document.querySelector('#login-screen').classList.remove('hidden'); }
function requirePasswordSetup() { document.querySelector('#password-setup-error').textContent = ''; document.querySelector('#password-setup-modal').showModal(); }
function show(view) { document.querySelectorAll('.view').forEach((element) => element.hidden = element.id !== `${view}-view`); }
function page() { return location.hash.slice(1) || 'dashboard'; }
function setActive() { document.querySelectorAll('.nav-link').forEach((link) => link.classList.toggle('active', link.getAttribute('href') === `#${page()}`)); }
async function download(file) { const response = await fetch(`${api}/files/${file.id}/download`, { headers: { Authorization: `Bearer ${token}` } }); if (!response.ok) throw new Error('Download could not be completed.'); const link = document.createElement('a'); link.href = URL.createObjectURL(await response.blob()); link.download = file.name; link.click(); URL.revokeObjectURL(link.href); }
function fileThumb(file, node) { node.querySelector('span').textContent = typeIcon[file.type] || '▢'; if (file.type === 'image') { fetch(`${api}/files/${file.id}/thumbnail`, { headers: { Authorization: `Bearer ${token}` } }).then((response) => response.ok ? response.blob() : null).then((blob) => { if (!blob) return; const image = document.createElement('img'); image.src = URL.createObjectURL(blob); image.alt = file.name; node.replaceChildren(image); }).catch(() => {}); } }
function card(file) { const fragment = document.querySelector('#file-card-template').content.cloneNode(true); const root = fragment.querySelector('.file-card'); root.querySelector('strong').textContent = file.name; root.querySelector('small').textContent = `${bytes(file.size)} · ${date(file.modifiedAt)}`; fileThumb(file, root.querySelector('.file-thumb')); root.querySelector('.card-menu').addEventListener('click', () => fileActions(file)); return fragment; }
function fileActions(file) {
  const action = window.prompt(`Actions for ${file.name}: download, favorite, share, family-share, versions, snapshot, trash, rename`, 'download');
  if (!action) return;
  if (action === 'download') download(file).catch((error) => alert(error.message));
  if (action === 'favorite') request(`/files/${file.id}/favorite`, { method: 'POST' }).then(render).catch(alert);
  if (action === 'trash') request(`/files/${file.id}`, { method: 'DELETE' }).then(render).catch(alert);
  if (action === 'rename') {
    const name = window.prompt('New file name', file.name);
    if (name) request(`/files/${file.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }) }).then(render).catch(alert);
  }
  if (action === 'snapshot') request(`/files/${file.id}/versions`, { method: 'POST' }).then(() => alert('Version snapshot created.')).catch((error) => alert(error.message));
  if (action === 'versions') request(`/files/${file.id}/versions`).then(async (versions) => {
    if (!versions.length) { alert('No saved versions.'); return; }
    const selected = window.prompt(versions.map((version, index) => `${index + 1}. ${version.name} · ${bytes(version.size)} · ${date(version.createdAt)}`).join('\n'), '1');
    const version = versions[Number(selected) - 1];
    if (version && confirm(`Restore version from ${date(version.createdAt)}?`)) request(`/files/${file.id}/versions/${version.id}/restore`, { method: 'POST' }).then(render).catch((error) => alert(error.message));
  }).catch((error) => alert(error.message));
  if (action === 'share') request(`/files/${file.id}/shares`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ permission: 'DOWNLOAD' }) }).then(async (share) => {
    try { await navigator.clipboard.writeText(share.shareUrl); alert('Share link copied.'); }
    catch { window.prompt('Copy this link', share.shareUrl); }
  }).catch(alert);
  if (action === 'family-share') request('/family/members').then(async (members) => {
    const choices = members.filter((member) => member.id !== user.id).map((member) => `${member.username} (${member.displayName})`).join('\n');
    const username = window.prompt(`Share with family member by username:\n${choices}`);
    const recipient = members.find((member) => member.username === username?.trim().toLowerCase());
    if (!recipient) return;
    await request(`/files/${file.id}/family-shares`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ recipientUserId: recipient.id, permission: 'DOWNLOAD' }) });
    alert(`Shared with ${recipient.displayName}.`);
  }).catch((error) => alert(error.message));
}
function renderCards(target, values) { target.replaceChildren(); if (!values.length) target.innerHTML = '<p class="empty">Nothing here yet.</p>'; values.forEach((file) => target.append(card(file))); }

async function dashboard() {
  show('dashboard'); const root = document.querySelector('#dashboard-view'); const [storage, health, all] = await Promise.all([request('/storage'), request('/health'), request('/files')]); files = all;
  const categories = [['▰','Total Storage', bytes(storage.usedBytes)], ['▧','Photos', all.filter((f) => f.type === 'image').length.toLocaleString()], ['▶','Videos', all.filter((f) => f.type === 'video').length.toLocaleString()], ['▤','Documents', all.filter((f) => f.type === 'document').length.toLocaleString()], ['♟','Family Users', user?.role === 'ADMIN' ? 'Manage' : 'Private']];
  root.innerHTML = `<div class="stats-grid">${categories.map(([icon,label,value]) => `<article class="stat"><span class="stat-icon">${icon}</span><div><small>${label}</small><strong>${value}</strong>${label === 'Total Storage' ? `<small>${bytes(storage.availableBytes)} free</small>` : ''}</div></article>`).join('')}</div><section class="panel"><div class="panel-head"><h2>Recent Files</h2><a href="#files">View All</a></div><div class="recent-grid" id="recent-files"></div></section><section class="panel"><div class="panel-head"><h2>Photos Timeline</h2><a>${health.status === 'online' ? 'Device online' : health.status}</a></div><div class="timeline-tabs"><button>Years</button><button class="selected">Months</button><button>Days</button></div><div class="timeline-year"><b>2026</b><div class="timeline-strip">${['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov'].map((month) => `<div class="month-tile"><div></div><small>${month}</small></div>`).join('')}</div></div></section>`;
  renderCards(root.querySelector('#recent-files'), all.slice(0, 7));
}

function tableRow(file) { const fragment = document.querySelector('#file-row-template').content.cloneNode(true); const row = fragment.querySelector('.file-row'); row.querySelector('.row-type').textContent = typeIcon[file.type] || '▢'; row.querySelector('strong').textContent = file.name; row.querySelector('.file-kind').textContent = typeLabel[file.type] || 'File'; row.querySelector('.file-size').textContent = bytes(file.size); row.querySelector('.file-date').textContent = date(file.modifiedAt); row.querySelector('.row-action').addEventListener('click', () => fileActions(file)); return fragment; }
async function filesPage(kind) {
  show('files'); const root = document.querySelector('#files-view'); const query = document.querySelector('#search-input').value; const route = { files: '', music: 'audio', docs: 'document', shared: '', favorites: '', trash: '' }; const label = { files: 'Files', music: 'Music', docs: 'Documents', shared: 'Shared Files', favorites: 'Favorites', trash: 'Trash' }[kind] || 'Files';
  let data = kind === 'favorites' ? await request('/favorites') : kind === 'trash' ? await request('/trash') : kind === 'files' ? await request(`/folders${activeFolderId ? `?parentId=${encodeURIComponent(activeFolderId)}` : ''}`) : await request(`/files?q=${encodeURIComponent(query)}${route[kind] ? `&type=${route[kind]}` : ''}`); if (kind === 'shared') { const received = await request('/family-shares/received'); data = [...data.filter((file) => file.shared), ...received.filter((file) => !data.some((own) => own.id === file.id))]; } if (kind === 'trash') data = data.map((item) => ({ ...item.file, trashedAt: item.trashedAt }));
  root.innerHTML = `<h1 class="view-title">${label}</h1><section class="file-workspace"><div class="file-toolbar"><button class="quiet-button" id="folder-back" ${kind === 'files' && activeFolderId ? '' : 'disabled'}>Back</button><span class="breadcrumb"><b>MyNAS</b> / ${label}${folderHistory.length ? ` / ${folderHistory.map((item) => item.name).join(' / ')}` : ''}</span>${kind !== 'trash' ? '<label class="primary-button">Upload<input id="upload-input" type="file" multiple hidden /></label><button class="quiet-button" id="new-folder">New Folder</button><small id="upload-status" role="status" aria-live="polite"></small>' : ''}</div><div class="file-table-head"><span></span><span></span><span>Name</span><span>Type</span><span>Size</span><span>Modified</span><span></span></div><div id="file-rows"></div></section>`;
  const rows = root.querySelector('#file-rows'); if (!data.length) rows.innerHTML = '<p class="empty">No files to show.</p>'; data.forEach((file) => { const row = tableRow(file); const name = row.querySelector('strong'); if (kind === 'files' && file.isFolder) { name.style.cursor = 'pointer'; name.addEventListener('click', () => { folderHistory.push({ id: file.id, name: file.name }); activeFolderId = file.id; filesPage('files'); }); } if (kind === 'trash') { row.querySelector('.row-action').textContent = '↶'; row.querySelector('.row-action').addEventListener('click', () => request(`/trash/${file.id}/restore`, { method: 'POST' }).then(render).catch(alert)); } rows.append(row); });
  root.querySelector('#folder-back')?.addEventListener('click', () => { folderHistory.pop(); activeFolderId = folderHistory.at(-1)?.id ?? null; filesPage('files'); });
  root.querySelector('#upload-input')?.addEventListener('change', uploadFiles); root.querySelector('#new-folder')?.addEventListener('click', async () => { const name = window.prompt('Folder name'); if (name) { await request('/folders', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, ...(activeFolderId ? { parentId: activeFolderId } : {}) }) }); render(); } });
}

async function photos() { show('photos'); const root = document.querySelector('#photos-view'); const images = await request('/files?type=image'); root.innerHTML = `<h1 class="view-title">Photos</h1><div class="photo-toolbar"><button class="selected">All</button><button>Albums</button><button>People</button><button>Places</button></div><div class="gallery-grid" id="gallery"></div>`; const gallery = root.querySelector('#gallery'); if (!images.length) gallery.innerHTML = '<p class="empty">Upload photos to start your private gallery.</p>'; images.forEach((file) => { const item = document.createElement('article'); item.title = file.name; fileThumb(file, item); item.addEventListener('click', () => download(file).catch((error) => alert(error.message))); gallery.append(item); }); }
async function videos() { show('videos'); const root = document.querySelector('#videos-view'); const videos = await request('/files?type=video'); root.innerHTML = `<h1 class="view-title">Videos</h1><section class="video-player"><button>▶</button><div class="video-controls">▶ <span></span> 00:00 / 02:24</div></section><section class="panel"><div class="panel-head"><h2>Video Library</h2></div><div class="recent-grid" id="video-list"></div></section>`; renderCards(root.querySelector('#video-list'), videos); }

function managementCard(title, inner) { return `<article class="management-card"><h2>${title}</h2>${inner}</article>`; }
async function storageManagement() {
  show('management');
  const root = document.querySelector('#management-view');
  const [health, devices] = await Promise.all([request('/storage/health').catch(() => null), request('/storage/devices').catch(() => [])]);
  root.innerHTML = `<h1 class="view-title">Storage</h1><div class="management-grid">${managementCard('Storage status', `<div class="management-list"><article class="management-row"><span>▰</span><div><strong>${health?.state || 'Unavailable'}</strong><small>${health ? JSON.stringify(health) : 'Storage health is unavailable.'}</small></div></article></div>`)}</div><section class="management-card storage-devices"><h2>Detected Storage Devices</h2><p class="storage-security-note">Drive passwords are sent only to the appliance unlock endpoint and are never shown after entry.</p><div class="management-list">${devices.map((item) => `<article class="management-row storage-device"><span>${item.encrypted ? 'Locked' : 'Disk'}</span><div><strong>${item.name}</strong><small>${item.manufacturer || 'Unknown manufacturer'} · ${bytes(item.capacityBytes)} · ${item.encryptionType}${item.locked ? ' · Locked' : ' · Available'}</small></div><button class="quiet-button" data-unlock="${item.id}" ${item.encrypted && item.locked ? '' : 'disabled'}>${item.encrypted && item.locked ? 'Unlock' : 'Ready'}</button></article>`).join('') || '<p class="empty">No Linux storage devices were reported. Device discovery runs only on the Raspberry Pi appliance.</p>'}</div></section>`;
  root.querySelectorAll('[data-unlock]').forEach((button) => button.addEventListener('click', async () => {
    const password = window.prompt('Enter the storage-device password. It is never displayed after entry.');
    if (!password) return;
    const remember = window.confirm('Remember this drive for automatic appliance unlock? Choose this only on a physically trusted NAS.');
    try {
      await request(`/storage/devices/${button.dataset.unlock}/unlock`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password, remember }) });
      alert('Drive unlock request completed. Mount validation is the next appliance step.');
      storageManagement();
    } catch (error) { alert(error.message); }
  }));
}
async function familyManagement() {
  show('management');
  const root = document.querySelector('#management-view');
  const summary = await request('/family/storage/summary');
  root.innerHTML = `<div class="panel-head"><h1 class="view-title">Family Members</h1><div><button class="quiet-button" id="allocate-equal">Auto allocate equally</button> <button class="primary-button" id="add-user">+ Add User</button></div></div><section class="management-card"><p class="form-copy">Family storage capacity: ${bytes(summary.totalBytes)}. Automatic allocation divides total capacity across active permanent members without changing existing quotas below current usage.</p><div class="user-table">${summary.users.map(({ user: member, usage }) => `<article class="user-row"><div><strong>${member.displayName}</strong><small>${member.username} · ${member.role.replace('_', ' ')}</small></div><span>${usage.quotaBytes === null ? 'No quota' : `${bytes(usage.usedBytes)} / ${bytes(usage.quotaBytes)}`}</span><span>${usage.remainingBytes === null ? 'Unlimited' : `${bytes(usage.remainingBytes)} free`}</span><span class="status ${member.enabled ? 'ok' : 'warn'}">${member.enabled ? 'Active' : 'Disabled'}</span><div><button class="quiet-button" data-quota="${member.id}">Quota</button> <button class="quiet-button" data-user-toggle="${member.id}" data-enabled="${member.enabled}">${member.enabled ? 'Suspend' : 'Enable'}</button> <button class="quiet-button" data-user-reset="${member.id}">Reset password</button></div></article>`).join('')}</div></section>`;
  root.querySelector('#add-user').addEventListener('click', () => document.querySelector('#user-modal').showModal());
  root.querySelector('#allocate-equal').addEventListener('click', async () => { if (!confirm('Allocate equal quotas across active permanent family members?')) return; try { await request('/family/storage/allocate-equal', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }); familyManagement(); } catch (error) { alert(error.message); } });
  root.querySelectorAll('[data-quota]').forEach((button) => button.addEventListener('click', async () => { const current = summary.users.find((item) => item.user.id === button.dataset.quota)?.usage; const gigabytes = window.prompt('Quota in GB. Enter 0 to block new uploads.', current?.quotaBytes === null ? '' : String(Math.floor(current.quotaBytes / 1e9))); if (gigabytes === null || !/^\d+$/.test(gigabytes)) return; try { await request(`/family/storage/users/${button.dataset.quota}/quota`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ limitBytes: Number(gigabytes) * 1e9 }) }); familyManagement(); } catch (error) { alert(error.message); } }));
  root.querySelectorAll('[data-user-toggle]').forEach((button) => button.addEventListener('click', async () => { const operation = button.dataset.enabled === 'true' ? 'disable' : 'enable'; if (!confirm(`${operation === 'disable' ? 'Suspend' : 'Enable'} this account?`)) return; try { await request(`/users/${button.dataset.userToggle}/${operation}`, { method: 'POST' }); familyManagement(); } catch (error) { alert(error.message); } }));
  root.querySelectorAll('[data-user-reset]').forEach((button) => button.addEventListener('click', async () => { const temporaryPassword = window.prompt('Enter a temporary password of at least 12 characters. The member must replace it on next sign-in.'); if (!temporaryPassword) return; try { await request(`/users/${button.dataset.userReset}/reset-password`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ temporaryPassword }) }); alert('Temporary password set. Existing sessions were revoked.'); } catch (error) { alert(error.message); } }));
}
async function management(kind) {
  if (kind === 'storage') return storageManagement();
  if (kind === 'users') return familyManagement();
  show('management'); const root = document.querySelector('#management-view');
  if (kind === 'security') { const summary = await request('/security/summary'); root.innerHTML = `<h1 class="view-title">Security Dashboard</h1><div class="management-grid">${managementCard('Alerts', `<div class="management-list">${summary.alerts.map((alert) => `<article class="management-row"><span>!</span><div><strong>${alert.title}</strong><small>${alert.detail}</small></div><small>${date(alert.at)}</small></article>`).join('') || '<p class="empty">No active security alerts.</p>'}</div>`)}${managementCard('Recent login activity', `<div class="management-list">${summary.recentLogins.slice(0, 10).map((event) => `<article class="management-row"><span>◉</span><div><strong>Successful login</strong><small>${event.subject || 'Account'}</small></div><small>${date(event.at)}</small></article>`).join('') || '<p class="empty">No login activity.</p>'}</div>`)}</div>`; return; }
  if (kind === 'users') { const users = await request('/users'); root.innerHTML = `<div class="panel-head"><h1 class="view-title">Users</h1><button class="primary-button" id="add-user">+ Add User</button></div><section class="management-card"><div class="user-table">${users.map((item) => `<article class="user-row"><div><strong>${item.displayName}</strong><small>${item.username}</small></div><span>${item.role.replace('_',' ')}</span><span>${item.expiresAt ? date(item.expiresAt) : 'Permanent'}</span><span class="status ${item.enabled ? 'ok' : 'warn'}">${item.enabled ? 'Active' : 'Disabled'}</span><button class="quiet-button" data-user="${item.id}">${item.enabled ? 'Disable' : 'Disabled'}</button></article>`).join('')}</div></section>`; root.querySelector('#add-user').addEventListener('click', () => document.querySelector('#user-modal').showModal()); root.querySelectorAll('[data-user]').forEach((button) => button.addEventListener('click', () => request(`/users/${button.dataset.user}/disable`, { method: 'POST' }).then(render).catch(alert))); return; }
  if (kind === 'audit') { const events = await request('/audit'); root.innerHTML = `<h1 class="view-title">Audit Logs</h1>${managementCard('Today', `<div class="management-list">${events.map((event) => `<article class="management-row"><span>◷</span><div><strong>${event.event}</strong><small>${event.detail || event.name || 'MyNAS activity'}</small></div><small>${date(event.at)}</small></article>`).join('') || '<p class="empty">No activity recorded.</p>'}</div>`)}`; return; }
  if (kind === 'share-links') { const shared = (await request('/files')).filter((file) => file.shared); root.innerHTML = `<h1 class="view-title">Share Links</h1>${managementCard('Shared files', `<div class="management-list">${shared.map((file) => `<article class="management-row"><span>↗</span><div><strong>${file.name}</strong><small>Use file actions to create or revoke links.</small></div><button class="quiet-button" data-file="${file.id}">Open</button></article>`).join('') || '<p class="empty">No active share links.</p>'}</div>`)}`; root.querySelectorAll('[data-file]').forEach((button) => button.addEventListener('click', () => window.open(`${api}/files/${button.dataset.file}/download`, '_blank', 'noopener'))); return; }
  const [storage, device, backups] = await Promise.all([request('/storage/health').catch(() => null), request('/device').catch(() => null), request('/backups/jobs').catch(() => [])]); root.innerHTML = `<h1 class="view-title">${kind === 'storage' ? 'Storage' : kind === 'health' ? 'Device Health' : 'Settings'}</h1><div class="management-grid">${managementCard('Storage status', `<div class="management-list"><article class="management-row"><span>▰</span><div><strong>${storage?.state || 'Unavailable'}</strong><small>${storage ? JSON.stringify(storage) : 'Administrator access required.'}</small></div></article></div>`)}${managementCard('Remote access', `<div class="management-list"><article class="management-row"><span>◉</span><div><strong>${device?.remoteAccess?.status || 'Not configured'}</strong><small>${device?.deviceId || 'Configure a gateway on your MyNAS appliance.'}</small></div></article></div>`)}${managementCard('Backup jobs', `<div class="management-list">${backups.map((backup) => `<article class="management-row"><span>▣</span><div><strong>${backup.name}</strong><small>${backup.lastResult || 'Not yet run'}</small></div><button class="quiet-button" data-backup="${backup.id}">Run</button></article>`).join('') || '<p class="empty">No backup jobs yet.</p>'}</div>`)}</div>`; root.querySelectorAll('[data-backup]').forEach((button) => button.addEventListener('click', () => request(`/backups/jobs/${button.dataset.backup}/run`, { method: 'POST' }).then(render).catch(alert))); }

async function uploadFiles(event) {
  const filesToUpload = [...event.target.files];
  const status = document.querySelector('#upload-status');
  const chunkSize = 8 * 1024 * 1024;
  try {
    for (const file of filesToUpload) {
      const session = await request(`/uploads${activeFolderId ? `?parentId=${encodeURIComponent(activeFolderId)}` : ''}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: file.name, expectedSize: file.size, mimeType: file.type || 'application/octet-stream' }),
      });
      let offset = session.receivedSize;
      while (offset < file.size) {
        const end = Math.min(offset + chunkSize, file.size);
        status.textContent = `Uploading ${file.name}: ${Math.floor(offset / file.size * 100)}%`;
        try {
          await request(`/uploads/${session.id}/chunks`, {
            method: 'PATCH', headers: { 'Content-Type': 'application/octet-stream', 'Content-Range': `bytes ${offset}-${end - 1}/${file.size}` },
            body: file.slice(offset, end),
          });
          offset = end;
        } catch (error) {
          const current = await request(`/uploads/${session.id}`);
          if (current.receivedSize === offset) throw error;
          offset = current.receivedSize;
        }
      }
      await request(`/uploads/${session.id}/finalize`, { method: 'POST' });
    }
    status.textContent = filesToUpload.length ? 'Upload complete' : '';
    await render();
  } catch (error) {
    status.textContent = error.message;
  } finally {
    event.target.value = '';
  }
}
async function render() { if (!token) return; setActive(); const current = page(); try { if (current === 'dashboard') return dashboard(); if (current === 'photos') return photos(); if (current === 'videos') return videos(); if (['files','music','docs','shared','favorites','trash'].includes(current)) return filesPage(current); return management(current); } catch (error) { document.querySelector('#dashboard-view').hidden = false; document.querySelector('#dashboard-view').innerHTML = `<p class="empty">${error.message}</p>`; } }

document.querySelector('#login-form').addEventListener('submit', async (event) => { event.preventDefault(); const form = new FormData(event.currentTarget); try { const session = await request('/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: form.get('username'), password: form.get('password') }) }); token = session.accessToken; sessionStorage.setItem('mynas.accessToken', token); user = await request('/auth/me'); document.querySelector('#login-screen').classList.add('hidden'); document.querySelector('#profile-name').textContent = `${user.displayName} (${user.role === 'ADMIN' ? 'Admin' : 'User'})`; document.querySelector('#users-link').hidden = user.role !== 'ADMIN'; if (user.passwordSetupRequired) requirePasswordSetup(); else render(); } catch (error) { document.querySelector('#login-error').textContent = error.message; } });
document.querySelector('#logout-button').addEventListener('click', async () => { try { await request('/auth/logout', { method: 'POST' }); } catch {} signOut(); }); document.querySelector('#menu-toggle').addEventListener('click', () => document.querySelector('#sidebar').classList.toggle('open')); document.querySelector('#refresh-button').addEventListener('click', render); window.addEventListener('hashchange', render); document.querySelector('#search-input').addEventListener('input', () => { if (['files','music','docs','shared'].includes(page())) render(); });
document.querySelector('#user-form').addEventListener('submit', async (event) => { event.preventDefault(); const form = new FormData(event.currentTarget); const role = form.get('role'); const body = { username: form.get('username'), displayName: form.get('displayName'), password: form.get('password'), role, ...(role === 'TEMPORARY_USER' && form.get('expiresAt') ? { expiresAt: new Date(form.get('expiresAt')).toISOString() } : {}) }; try { await request('/users', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); document.querySelector('#user-modal').close(); event.currentTarget.reset(); render(); } catch (error) { document.querySelector('#user-error').textContent = error.message; } });
document.querySelector('#password-setup-form').addEventListener('submit', async (event) => { event.preventDefault(); const form = new FormData(event.currentTarget); const password = String(form.get('password')); const confirmPassword = String(form.get('confirmPassword')); const error = document.querySelector('#password-setup-error'); if (password !== confirmPassword) { error.textContent = 'Passwords do not match.'; return; } try { await request('/auth/password/setup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password }) }); document.querySelector('#password-setup-modal').close(); signOut(); document.querySelector('#login-error').textContent = 'Password saved. Sign in with your new password.'; } catch (reason) { error.textContent = reason.message; } });
if (token) request('/auth/me').then((currentUser) => { user = currentUser; document.querySelector('#login-screen').classList.add('hidden'); document.querySelector('#profile-name').textContent = `${user.displayName} (${user.role === 'ADMIN' ? 'Admin' : 'User'})`; document.querySelector('#users-link').hidden = user.role !== 'ADMIN'; if (user.passwordSetupRequired) requirePasswordSetup(); else render(); }).catch(signOut);