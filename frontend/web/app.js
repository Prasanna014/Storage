const API = '/api';

let token = localStorage.getItem('mynas.accessToken') || sessionStorage.getItem('mynas.accessToken');
let currentUser = null;
let allFilesCache = [];
let activeFolderId = null;
const folderHistory = [];
let filesViewMode = localStorage.getItem('mynas.filesView') || 'list';
let filesSortBy = 'modified';
let timelineMode = 'days';
let homeMediaFilter = 'all';
let homeFavoriteIds = new Set();
let lastDashboardData = null;
let selectedGalleryIds = new Set();
let gallerySelectMode = false;
let slideshowTimer = null;
let idsVaultUnlocked = false;
let familyAlbumCache = [];
let activeUploadController = null;
let activeUploadSessionId = null;
let liveBackupState = {
  running: false,
  paused: false,
  runId: null,
  deviceName: /iPhone|iPad/i.test(navigator.userAgent) ? 'iPhone' : /Android/i.test(navigator.userAgent) ? 'Android Phone' : 'Computer',
  targetFolder: /iPhone|iPad/i.test(navigator.userAgent) ? 'iPhone Backup' : 'Mobile Backup',
  totalFiles: 0,
  completedFiles: 0,
  skippedDuplicates: 0,
  failedFiles: 0,
  totalBytes: 0,
  uploadedBytes: 0,
  currentFileName: null,
  currentFilePercent: 0,
  speedBytesPerSec: 0,
  etaSeconds: null,
  failedFilesQueue: [],
  failedItems: [],
};
let backupPollTimer = null;
let lightboxList = [];
let lightboxIndex = 0;
let activeLoginOtpChallengeId = null;
let activeResetOtpChallengeId = null;
const thumbUrlCache = new Map();

const TYPE_ICON = { image: '▧', video: '▶', audio: '♪', document: '▤', archive: '▱', other: '▢', folder: '📁' };
const TYPE_LABEL = { image: 'Photo', video: 'Video', audio: 'Audio', document: 'Document', archive: 'Archive', other: 'File', folder: 'Folder' };

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

function esc(value = '') {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatBytes(value = 0) {
  const n = Number(value) || 0;
  if (n >= 1e12) return `${(n / 1e12).toFixed(2)} TB`;
  if (n >= 1e9) return `${(n / 1e9).toFixed(2)} GB`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)} MB`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)} KB`;
  return `${n} B`;
}

function formatDate(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' }).format(d);
}

function formatDateTime(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(d);
}

function toast(message, kind = 'info') {
  const stack = $('#toast-stack');
  const node = document.createElement('div');
  node.className = `toast ${kind}`;
  node.textContent = message;
  stack.append(node);
  setTimeout(() => node.remove(), 3800);
}

async function apiRequest(path, options = {}) {
  const headers = new Headers(options.headers);
  if (token) headers.set('Authorization', `Bearer ${token}`);
  const response = await fetch(`${API}${path}`, { ...options, headers });
  if (response.status === 401 && !options.skipAuthRedirect) {
    signOut(false);
    throw new Error('Session expired. Please sign in again.');
  }
  if (response.status === 423) {
    const body = await response.json().catch(() => ({}));
    promptDriveUnlock(body);
    throw new Error(body.message || 'Storage drive is locked. Enter the drive password to continue.');
  }
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    const msg = Array.isArray(body.message) ? body.message.join(', ') : body.message;
    if (response.status === 403 && String(msg || '').includes('RECOVERY_CODES_REGENERATION_REQUIRED')) {
      openMandatoryRecoveryBlockerModal();
    }
    throw new Error(msg || `Request failed (${response.status})`);
  }
  return response.status === 204 ? undefined : response.json();
}

function saveToken(accessToken, persistent = true) {
  token = accessToken;
  localStorage.removeItem('mynas.accessToken');
  sessionStorage.removeItem('mynas.accessToken');
  (persistent ? localStorage : sessionStorage).setItem('mynas.accessToken', accessToken);
}

function signOut(showToast = true) {
  token = null;
  currentUser = null;
  allFilesCache = [];
  lastDashboardData = null;
  homeFavoriteIds = new Set();
  familyAlbumCache = [];
  idsVaultUnlocked = false;
  clearGallerySelection();
  stopSlideshow();
  activeFolderId = null;
  folderHistory.length = 0;
  localStorage.removeItem('mynas.accessToken');
  sessionStorage.removeItem('mynas.accessToken');
  closeAllDropdowns();
  const rcBanner = $('#recovery-reminder-banner');
  if (rcBanner) rcBanner.hidden = true;
  const rcModal = $('#owner-recovery-modal');
  if (rcModal?.open) {
    rcModal.dataset.strict = 'false';
    rcModal.close();
  }
  $('#login-screen').classList.remove('hidden');
  if (showToast) toast('Signed out of MyNAS');
}

/* ---------------- THEME (DARK / LIGHT MODE), MULTI-SELECT & ZIP HELPERS ---------------- */
function applyTheme(theme) {
  const normalized = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.dataset.theme = normalized;
  localStorage.setItem('mynas.theme', normalized);
  const btn = $('#theme-toggle-btn');
  if (btn) {
    btn.textContent = normalized === 'dark' ? '☀' : '🌙';
    btn.title = normalized === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode';
  }
}

function updateBatchBar() {
  const bar = $('#gp-batch-bar');
  if (!bar) return;
  const count = selectedGalleryIds.size;
  bar.hidden = count === 0;
  const countEl = $('#gp-batch-count');
  if (countEl) countEl.textContent = `${count} selected`;
  const isGuest = currentUser?.role === 'TEMPORARY_USER';
  const favBtn = $('#batch-fav-btn');
  const famBtn = $('#batch-family-btn');
  const trashBtn = $('#batch-trash-btn');
  if (favBtn) favBtn.hidden = isGuest;
  if (famBtn) famBtn.hidden = isGuest;
  if (trashBtn) trashBtn.hidden = isGuest;
  const homeEl = $('#gp-home-drop');
  if (homeEl) homeEl.classList.toggle('selecting', gallerySelectMode || count > 0);
}

function clearGallerySelection() {
  selectedGalleryIds.clear();
  gallerySelectMode = false;
  $$('.gp-tile.selected').forEach((el) => el.classList.remove('selected'));
  const selBtn = $('#home-select-toggle');
  if (selBtn) selBtn.classList.remove('selected');
  updateBatchBar();
}

function getImportantIdsFolderIds(files) {
  const ownedFolders = (files || []).filter((f) => f.isFolder && (!currentUser || f.ownerId === currentUser.id));
  const ids = new Set();
  for (const f of ownedFolders) {
    if (String(f.name || '').trim().toLowerCase() === 'important ids') ids.add(f.id);
  }
  let grew = true;
  while (grew) {
    grew = false;
    for (const f of ownedFolders) {
      if (f.parentId && ids.has(f.parentId) && !ids.has(f.id)) {
        ids.add(f.id);
        grew = true;
      }
    }
  }
  return ids;
}

async function downloadBlobResponse(res, fallbackName) {
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.message || `Download failed (${res.status})`);
  }
  const cd = res.headers.get('content-disposition') || '';
  const match = /filename="?([^";]+)"?/i.exec(cd);
  const filename = match?.[1] || fallbackName;
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  return filename;
}

async function downloadFilesZip(fileIds) {
  if (!fileIds.length) return;
  try {
    toast(`Building ZIP for ${fileIds.length} file(s)...`);
    const res = await fetch(`${API}/files/download-zip`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ fileIds }),
    });
    const filename = await downloadBlobResponse(res, 'MyNAS-Selection.zip');
    toast(`Downloaded ${filename}`, 'ok');
  } catch (err) {
    toast(err.message, 'error');
  }
}

async function downloadFolderZip(folder) {
  try {
    toast(`Preparing ZIP for "${folder.name}"...`);
    const res = await fetch(`${API}/folders/${folder.id}/download-zip`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const filename = await downloadBlobResponse(res, `${folder.name}.zip`);
    toast(`Downloaded ${filename}`, 'ok');
  } catch (err) {
    toast(err.message, 'error');
  }
}

function stopSlideshow() {
  if (slideshowTimer) {
    clearInterval(slideshowTimer);
    slideshowTimer = null;
  }
  const btn = $('#preview-slideshow');
  if (btn) btn.textContent = '▶ Slideshow';
}

function toggleSlideshow(forceStart = false) {
  if (slideshowTimer && !forceStart) {
    stopSlideshow();
    return;
  }
  if (lightboxList.length <= 1) {
    toast('Add 2 or more photos to run TV Slideshow', 'info');
    return;
  }
  stopSlideshow();
  const btn = $('#preview-slideshow');
  if (btn) btn.textContent = '⏸ Stop Slideshow';
  slideshowTimer = setInterval(() => {
    if (!$('#preview-modal').open) {
      stopSlideshow();
      return;
    }
    lightboxIndex = (lightboxIndex + 1) % lightboxList.length;
    renderLightboxItem();
  }, 4000);
}

function currentPage() {
  return (location.hash.slice(1) || 'dashboard').split('?')[0];
}

function showView(viewId) {
  $$('.view').forEach((el) => { el.hidden = el.id !== `${viewId}-view`; });
}

function updateActiveNav() {
  const p = currentPage();
  $$('.nav-link').forEach((link) => {
    link.classList.toggle('active', link.getAttribute('href') === `#${p}`);
  });
  $$('.mnav-item[data-mnav]').forEach((item) => {
    item.classList.toggle('active', item.dataset.mnav === p);
  });
  closeMobileSidebar();
}

function closeMobileSidebar() {
  $('#sidebar').classList.remove('open');
  $('#sidebar-scrim').classList.remove('open');
}

function closeAllDropdowns() {
  $('#profile-menu').hidden = true;
  $('#notifications-menu').hidden = true;
  $('#profile-menu-button').setAttribute('aria-expanded', 'false');
}

function openActionModal(title, htmlContent, onMount) {
  $('#action-modal-title').textContent = title;
  const body = $('#action-modal-body');
  body.innerHTML = htmlContent;
  const modal = $('#action-modal');
  modal.showModal();
  if (onMount) onMount(body, () => modal.close());
}

const THUMB_MAX_CONCURRENT = 6;
let activeThumbLoads = 0;
const thumbQueue = [];

function pumpThumbQueue() {
  while (activeThumbLoads < THUMB_MAX_CONCURRENT && thumbQueue.length) {
    const task = thumbQueue.shift();
    if (!task) break;
    if (!task.container.isConnected) continue;
    activeThumbLoads += 1;
    task.run().finally(() => {
      activeThumbLoads -= 1;
      pumpThumbQueue();
    });
  }
}

const thumbObserver = typeof IntersectionObserver !== 'undefined'
  ? new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const el = entry.target;
        thumbObserver.unobserve(el);
        const fn = el._loadThumb;
        if (fn) {
          delete el._loadThumb;
          fn();
        }
      }
    }, { rootMargin: '300px' })
  : null;

function mountThumbImg(container, url, alt) {
  const img = document.createElement('img');
  img.src = url;
  img.alt = alt;
  img.loading = 'lazy';
  img.decoding = 'async';
  container.replaceChildren(img);
}

async function fetchThumbBlobUrl(file, attempt = 0) {
  if (thumbUrlCache.has(file.id)) return thumbUrlCache.get(file.id);
  const res = await fetch(`${API}/files/${file.id}/thumbnail`, { headers: { Authorization: `Bearer ${token}` } });
  if (res.ok) {
    const url = URL.createObjectURL(await res.blob());
    thumbUrlCache.set(file.id, url);
    return url;
  }
  // If newly uploaded video/image thumbnail is still finishing in background, retry once quickly
  if (attempt === 0 && res.status === 404) {
    await new Promise((r) => setTimeout(r, 700));
    return fetchThumbBlobUrl(file, 1);
  }
  return null;
}

async function loadThumbInto(file, container) {
  if (file.isFolder || !['image', 'video'].includes(file.type)) {
    container.innerHTML = `<span class="gp-tile-placeholder">${file.isFolder ? TYPE_ICON.folder : (TYPE_ICON[file.type] || '▢')}</span>`;
    return;
  }
  if (thumbUrlCache.has(file.id)) {
    mountThumbImg(container, thumbUrlCache.get(file.id), file.name);
    return;
  }
  container.innerHTML = `<span class="gp-tile-placeholder">${TYPE_ICON[file.type] || '▧'}</span>`;

  const enqueue = () => {
    thumbQueue.push({
      container,
      run: async () => {
        try {
          const url = await fetchThumbBlobUrl(file);
          if (url && container.isConnected) mountThumbImg(container, url, file.name);
        } catch {
          // Keep clean fallback icon
        }
      },
    });
    pumpThumbQueue();
  };

  if (thumbObserver) {
    container._loadThumb = enqueue;
    thumbObserver.observe(container);
  } else {
    enqueue();
  }
}

async function downloadFile(file) {
  try {
    const res = await fetch(`${API}/files/${file.id}/download`, { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) throw new Error('Download failed.');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast(`Downloading ${file.name}`, 'ok');
  } catch (error) {
    toast(error.message, 'error');
  }
}

async function openPreview(file, galleryContext = null, autoSlideshow = false) {
  if (file.isFolder) {
    folderHistory.push({ id: file.id, name: file.name });
    activeFolderId = file.id;
    if (currentPage() !== 'files') location.hash = '#files';
    else render();
    return;
  }

  stopSlideshow();
  lightboxList = galleryContext || [file];
  lightboxIndex = Math.max(0, lightboxList.findIndex((item) => item.id === file.id));
  await renderLightboxItem();
  $('#preview-modal').showModal();
  if (autoSlideshow && lightboxList.length > 1) toggleSlideshow(true);
}

async function renderLightboxItem() {
  const file = lightboxList[lightboxIndex];
  if (!file) return;
  $('#preview-title').textContent = file.name;
  $('#preview-meta').textContent = `${TYPE_LABEL[file.type] || 'File'} · ${formatBytes(file.size)} · Modified ${formatDateTime(file.modifiedAt)}`;
  $('#preview-prev').hidden = lightboxList.length <= 1;
  $('#preview-next').hidden = lightboxList.length <= 1;
  $('#preview-slideshow').hidden = lightboxList.length <= 1;
  $('#preview-download').onclick = () => downloadFile(file);

  const infoDrawer = $('#preview-info-drawer');
  if (infoDrawer) {
    infoDrawer.innerHTML = `
      <h3>File Details</h3>
      <div class="preview-info-row"><small>File Name</small><strong>${esc(file.name)}</strong></div>
      <div class="preview-info-row"><small>Type &amp; Size</small><strong>${esc(TYPE_LABEL[file.type] || 'File')} · ${formatBytes(file.size)}</strong></div>
      <div class="preview-info-row"><small>Date &amp; Time</small><strong>${formatDateTime(file.modifiedAt)}</strong></div>
      <div class="preview-info-row"><small>Owner${file.sharedByName ? ' / Shared By' : ''}</small><strong>${esc(file.sharedByName || file.owner || 'You')}</strong></div>
      ${file.albumCaption ? `<div class="preview-info-row"><small>Family Album Caption</small><strong>${esc(file.albumCaption)}</strong></div>` : ''}
      <div class="preview-info-row"><small>Home HDD Path</small><strong><code>files/${esc(file.relativePath || file.name)}</code></strong></div>
      <div class="preview-info-row">
        <small>Backup Integrity</small>
        <strong>${file.sha256 ? `<span class="pill ok">SHA-256 Verified ✓</span><br/><code style="font-size:10px">${esc(file.sha256.slice(0, 24))}…</code>` : 'Verified on Drive'}</strong>
      </div>
      <div class="preview-info-row">
        <small>Offline Protection</small>
        <strong>${file.encrypted ? '<span class="pill info">AES-256-GCM Encrypted 🔒</span>' : 'Direct PC/Mac Readable'}</strong>
      </div>
    `;
  }

  const stage = $('#preview-stage');
  stage.innerHTML = '<p style="color:#fff">Loading preview...</p>';

  try {
    const ticket = await apiRequest(`/files/${file.id}/stream-ticket`, { method: 'POST' });
    const ext = (file.name.split('.').pop() || '').toLowerCase();

    if (file.type === 'image') {
      stage.innerHTML = `<img src="${esc(ticket.previewUrl)}" alt="${esc(file.name)}" />`;
    } else if (file.type === 'video') {
      stage.innerHTML = `<div style="width:100%;display:grid;gap:10px;justify-items:center">
        <video id="lb-video" controls autoplay playsinline src="${esc(ticket.transcodeReady ? ticket.stream720pUrl : ticket.streamOriginalUrl)}"></video>
        <div style="display:flex;gap:8px;align-items:center;color:#dce9ff;font-size:12px">
          <span>Stream quality:</span>
          <button type="button" class="quiet-button sm" id="lb-q-720" ${ticket.transcodeReady ? '' : 'disabled'}>720p Mobile Saver (4G/5G)${ticket.transcodeReady ? '' : ' — Processing/Original'}</button>
          <button type="button" class="quiet-button sm" id="lb-q-orig">Original Quality</button>
        </div>
      </div>`;
      const vid = $('#lb-video', stage);
      $('#lb-q-720', stage)?.addEventListener('click', () => { const t = vid.currentTime; vid.src = ticket.stream720pUrl; vid.currentTime = t; vid.play().catch(() => {}); });
      $('#lb-q-orig', stage)?.addEventListener('click', () => { const t = vid.currentTime; vid.src = ticket.streamOriginalUrl; vid.currentTime = t; vid.play().catch(() => {}); });
    } else if (file.type === 'audio') {
      stage.innerHTML = `<div style="width:min(540px,100%);text-align:center;color:#fff"><p style="font-size:48px;margin:0 0 12px">♪</p><p>${esc(file.name)}</p><audio controls autoplay src="${esc(ticket.streamUrl)}" style="width:100%"></audio></div>`;
    } else if (ext === 'pdf') {
      stage.innerHTML = `<iframe src="${esc(ticket.previewUrl)}" title="${esc(file.name)}"></iframe>`;
    } else if (['txt', 'md', 'json', 'csv', 'log', 'xml', 'yml', 'yaml', 'js', 'ts', 'css', 'html', 'sh'].includes(ext)) {
      const res = await fetch(ticket.previewUrl);
      const text = await res.text();
      stage.innerHTML = `<pre>${esc(text.slice(0, 120000))}</pre>`;
    } else {
      stage.innerHTML = `<div style="text-align:center;color:#fff;padding:24px"><p style="font-size:44px;margin:0 0 8px">${TYPE_ICON[file.type] || '▢'}</p><p>Inline preview is not available for <strong>${esc(file.name)}</strong>.</p><button type="button" class="primary-button" id="stage-dl-btn">Download file</button></div>`;
      $('#stage-dl-btn', stage)?.addEventListener('click', () => downloadFile(file));
    }
  } catch (error) {
    stage.innerHTML = `<p style="color:#ff9ba9">${esc(error.message)}</p>`;
  }
}

/* ---------------- FILE ACTION MODALS ---------------- */
function openFileActionSheet(file) {
  const isGuest = currentUser?.role === 'TEMPORARY_USER';
  const isOwner = !currentUser || file.ownerId === currentUser.id;
  const actions = [];
  if (!file.isFolder) actions.push({ id: 'preview', label: '👁 Preview / Play' });
  if (!file.isFolder) actions.push({ id: 'download', label: '⬇ Download' });
  if (file.isFolder) actions.push({ id: 'download-zip', label: '⬇ Download Folder as ZIP' });
  if (!isGuest && isOwner && !file.isFolder) actions.push({ id: 'add-family-album', label: '🏠 Add to Family Shared Album' });
  if (!isGuest || isOwner) {
    actions.push({ id: 'rename', label: '✎ Rename' });
    actions.push({ id: 'move', label: '⇄ Move to folder' });
    if (!file.isFolder) actions.push({ id: 'copy', label: '❐ Make a copy' });
    if (!file.isFolder && !isGuest) actions.push({ id: 'favorite', label: '★ Add to Favorites' });
    if (!file.isFolder && !isGuest) actions.push({ id: 'share', label: '⌁ Create Public Share Link' });
    if (!file.isFolder && !isGuest) actions.push({ id: 'family-share', label: '♟ Share with Family Member' });
    if (file.isFolder && !isGuest) actions.push({ id: 'folder-perms', label: '⛨ Folder Permissions (Family / Guests)' });
    if (!file.isFolder && !isGuest) actions.push({ id: 'versions', label: '◷ Version History & Snapshots' });
    actions.push({ id: 'trash', label: '⌫ Move to Trash', danger: true });
  }

  openActionModal(
    file.name,
    `<p class="form-copy" style="margin-bottom:12px">${file.isFolder ? 'Folder' : `${TYPE_LABEL[file.type] || 'File'} · ${formatBytes(file.size)}`} · Modified ${formatDateTime(file.modifiedAt)}</p>
     <div class="action-sheet">${actions.map((a) => `<button type="button" class="${a.danger ? 'danger-button' : 'quiet-button'}" data-file-act="${a.id}">${a.label}</button>`).join('')}</div>`,
    (body, close) => {
      $$('[data-file-act]', body).forEach((btn) => {
        btn.addEventListener('click', async () => {
          const act = btn.dataset.fileAct;
          close();
          if (act === 'preview') openPreview(file);
          else if (act === 'download') downloadFile(file);
          else if (act === 'download-zip') await downloadFolderZip(file);
          else if (act === 'add-family-album') await addToFamilyAlbumAction(file);
          else if (act === 'rename') openRenameModal(file);
          else if (act === 'move') openMoveModal(file);
          else if (act === 'copy') await copyFileAction(file);
          else if (act === 'favorite') await toggleFavoriteAction(file);
          else if (act === 'share') openCreateShareModal(file);
          else if (act === 'family-share') openFamilyShareModal(file);
          else if (act === 'folder-perms') openFolderPermissionsModal(file);
          else if (act === 'versions') openVersionsModal(file);
          else if (act === 'trash') openConfirmTrashModal(file);
        });
      });
    },
  );
}

async function addToFamilyAlbumAction(file) {
  try {
    await apiRequest('/family-album/add', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fileId: file.id }),
    });
    toast(`Added "${file.name}" to the Family Shared Album`, 'ok');
    if (currentPage() === 'dashboard' || currentPage() === 'family-album') render();
  } catch (err) {
    toast(err.message, 'error');
  }
}

function openRenameModal(file) {
  openActionModal(
    `Rename ${file.isFolder ? 'Folder' : 'File'}`,
    `<form id="rename-form"><label>New name<input name="name" value="${esc(file.name)}" required /></label><p class="form-error" id="rename-err"></p><div class="modal-actions"><button type="button" class="quiet-button" id="cancel-rename">Cancel</button><button type="submit" class="primary-button">Save name</button></div></form>`,
    (body, close) => {
      $('#cancel-rename', body).addEventListener('click', close);
      $('#rename-form', body).addEventListener('submit', async (e) => {
        e.preventDefault();
        const name = new FormData(e.currentTarget).get('name');
        try {
          await apiRequest(`/files/${file.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }) });
          close();
          toast('Renamed successfully', 'ok');
          render();
        } catch (err) {
          $('#rename-err', body).textContent = err.message;
        }
      });
    },
  );
}

async function openMoveModal(file) {
  const all = await apiRequest('/files');
  const folders = all.filter((item) => item.isFolder && item.id !== file.id);
  openActionModal(
    `Move "${file.name}"`,
    `<form id="move-form">
      <label>Destination folder
        <select name="targetParentId">
          <option value="">MyNAS Root</option>
          ${folders.map((f) => `<option value="${esc(f.id)}" ${f.id === file.parentId ? 'selected' : ''}>📁 ${esc(f.name)}</option>`).join('')}
        </select>
      </label>
      <p class="form-error" id="move-err"></p>
      <div class="modal-actions"><button type="button" class="quiet-button" id="cancel-move">Cancel</button><button type="submit" class="primary-button">Move here</button></div>
    </form>`,
    (body, close) => {
      $('#cancel-move', body).addEventListener('click', close);
      $('#move-form', body).addEventListener('submit', async (e) => {
        e.preventDefault();
        const target = new FormData(e.currentTarget).get('targetParentId') || null;
        try {
          await apiRequest(`/files/${file.id}/move`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ targetParentId: target }) });
          close();
          toast(`Moved ${file.name}`, 'ok');
          render();
        } catch (err) {
          $('#move-err', body).textContent = err.message;
        }
      });
    },
  );
}

async function copyFileAction(file) {
  try {
    const copied = await apiRequest(`/files/${file.id}/copy`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetParentId: file.parentId ?? null }),
    });
    toast(`Created copy "${copied.name}"`, 'ok');
    render();
  } catch (err) {
    toast(err.message, 'error');
  }
}

async function toggleFavoriteAction(file) {
  try {
    await apiRequest(`/files/${file.id}/favorite`, { method: 'POST' });
    toast(`Added "${file.name}" to Favorites`, 'ok');
    render();
  } catch (err) {
    toast(err.message, 'error');
  }
}

function openCreateShareModal(file) {
  openActionModal(
    `Share "${file.name}"`,
    `<form id="share-form">
      <label>Access permission
        <select name="permission">
          <option value="DOWNLOAD">View &amp; Download</option>
          <option value="VIEW">View metadata only</option>
        </select>
      </label>
      <label>Expires at (optional)
        <input type="datetime-local" name="expiresAt" />
      </label>
      <div id="share-result" hidden></div>
      <p class="form-error" id="share-err"></p>
      <div class="modal-actions"><button type="button" class="quiet-button" id="cancel-share">Close</button><button type="submit" class="primary-button">Generate Secure Link</button></div>
    </form>`,
    (body, close) => {
      $('#cancel-share', body).addEventListener('click', close);
      $('#share-form', body).addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        const expiresRaw = fd.get('expiresAt');
        const payload = {
          permission: fd.get('permission'),
          ...(expiresRaw ? { expiresAt: new Date(expiresRaw).toISOString() } : {}),
        };
        try {
          const share = await apiRequest(`/files/${file.id}/shares`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
          const resBox = $('#share-result', body);
          resBox.hidden = false;
          resBox.innerHTML = `<div class="info-banner"><strong>Secure share link created:</strong><br/><input id="created-share-url" value="${esc(share.shareUrl)}" readonly style="margin-top:6px" /><button type="button" class="secondary-button sm" id="copy-share-btn" style="margin-top:8px">Copy link</button></div>`;
          $('#copy-share-btn', resBox).addEventListener('click', async () => {
            await navigator.clipboard.writeText(share.shareUrl).catch(() => {});
            toast('Share link copied to clipboard', 'ok');
          });
          toast('Share link generated', 'ok');
          render();
        } catch (err) {
          $('#share-err', body).textContent = err.message;
        }
      });
    },
  );
}

async function openFamilyShareModal(file) {
  const members = (await apiRequest('/family/members')).filter((m) => m.id !== currentUser.id);
  if (!members.length) {
    toast('Create another family or guest account in Users first.', 'error');
    return;
  }
  openActionModal(
    `Share "${file.name}" with Family`,
    `<form id="fshare-form">
      <label>Recipient
        <select name="recipientUserId">
          ${members.map((m) => `<option value="${esc(m.id)}">${esc(m.displayName)} (@${esc(m.username)} · ${esc(m.role.replace('_', ' '))})</option>`).join('')}
        </select>
      </label>
      <label>Permission
        <select name="permission">
          <option value="DOWNLOAD">View &amp; Download</option>
          <option value="VIEW">View only</option>
        </select>
      </label>
      <label>Expires at (optional)<input type="datetime-local" name="expiresAt" /></label>
      <p class="form-error" id="fshare-err"></p>
      <div class="modal-actions"><button type="button" class="quiet-button" id="cancel-fshare">Cancel</button><button type="submit" class="primary-button">Share</button></div>
    </form>`,
    (body, close) => {
      $('#cancel-fshare', body).addEventListener('click', close);
      $('#fshare-form', body).addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        const expiresRaw = fd.get('expiresAt');
        try {
          await apiRequest(`/files/${file.id}/family-shares`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              recipientUserId: fd.get('recipientUserId'),
              permission: fd.get('permission'),
              ...(expiresRaw ? { expiresAt: new Date(expiresRaw).toISOString() } : {}),
            }),
          });
          close();
          toast('Shared with family member', 'ok');
          render();
        } catch (err) {
          $('#fshare-err', body).textContent = err.message;
        }
      });
    },
  );
}

async function openFolderPermissionsModal(folder) {
  const [members, existing] = await Promise.all([
    apiRequest('/family/members'),
    apiRequest(`/folders/${folder.id}/permissions`).catch(() => []),
  ]);
  const others = members.filter((m) => m.id !== currentUser.id);
  const memberById = new Map(members.map((m) => [m.id, m]));

  openActionModal(
    `Folder Permissions: ${folder.name}`,
    `<div class="management-list" style="margin-bottom:14px">
      ${existing.length ? existing.map((p) => {
        const who = memberById.get(p.userId);
        const flags = ['View', p.canDownload && 'Download', p.canUpload && 'Upload', p.canRename && 'Rename', p.canDelete && 'Delete'].filter(Boolean).join(' · ');
        return `<div class="management-row"><div class="management-row-main"><strong>${esc(who ? `${who.displayName} (@${who.username})` : p.userId)}</strong><small>${esc(flags)}${p.expiresAt ? ` · Expires ${formatDate(p.expiresAt)}` : ''}</small></div><button type="button" class="danger-button sm" data-revoke-perm="${esc(p.userId)}">Revoke</button></div>`;
      }).join('') : '<p class="empty-sm">Only you can currently access this folder.</p>'}
    </div>
    ${others.length ? `<form id="fperm-form">
      <label>Grant access to
        <select name="recipientUserId">
          ${others.map((m) => `<option value="${esc(m.id)}">${esc(m.displayName)} (@${esc(m.username)} · ${esc(m.role.replace('_', ' '))})</option>`).join('')}
        </select>
      </label>
      <fieldset class="checkbox-group">
        <legend>Allowed operations</legend>
        <label class="checkbox-inline"><input type="checkbox" checked disabled /> View folder &amp; files</label>
        <label class="checkbox-inline"><input type="checkbox" name="canDownload" checked /> Download files</label>
        <label class="checkbox-inline"><input type="checkbox" name="canUpload" /> Upload files</label>
        <label class="checkbox-inline"><input type="checkbox" name="canRename" /> Rename items</label>
        <label class="checkbox-inline"><input type="checkbox" name="canDelete" /> Delete items</label>
      </fieldset>
      <label>Expires at (optional)<input type="datetime-local" name="expiresAt" /></label>
      <p class="form-error" id="fperm-err"></p>
      <div class="modal-actions"><button type="button" class="quiet-button" id="close-fperm">Close</button><button type="submit" class="primary-button">Grant Permission</button></div>
    </form>` : '<p class="empty-sm">Add family or temporary users to grant folder access.</p>'}`,
    (body, close) => {
      $('#close-fperm', body)?.addEventListener('click', close);
      $$('[data-revoke-perm]', body).forEach((btn) => {
        btn.addEventListener('click', async () => {
          try {
            await apiRequest(`/folders/${folder.id}/permissions/${btn.dataset.revokePerm}`, { method: 'DELETE' });
            toast('Folder permission revoked', 'ok');
            close();
            openFolderPermissionsModal(folder);
          } catch (err) {
            toast(err.message, 'error');
          }
        });
      });
      $('#fperm-form', body)?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        const expiresRaw = fd.get('expiresAt');
        try {
          await apiRequest(`/folders/${folder.id}/permissions`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              recipientUserId: fd.get('recipientUserId'),
              canDownload: fd.get('canDownload') === 'on',
              canUpload: fd.get('canUpload') === 'on',
              canRename: fd.get('canRename') === 'on',
              canDelete: fd.get('canDelete') === 'on',
              ...(expiresRaw ? { expiresAt: new Date(expiresRaw).toISOString() } : {}),
            }),
          });
          toast('Folder permission updated', 'ok');
          close();
          openFolderPermissionsModal(folder);
        } catch (err) {
          $('#fperm-err', body).textContent = err.message;
        }
      });
    },
  );
}

async function openVersionsModal(file) {
  const versions = await apiRequest(`/files/${file.id}/versions`).catch(() => []);
  openActionModal(
    `Versions: ${file.name}`,
    `<div style="margin-bottom:12px"><button type="button" class="primary-button sm" id="create-snapshot-btn">+ Save Version Snapshot Now</button></div>
     <div class="management-list">
      ${versions.length ? versions.map((v) => `<div class="management-row"><div class="management-row-main"><strong>${esc(v.name)}</strong><small>${formatBytes(v.size)} · Saved ${formatDateTime(v.createdAt)}</small></div><button type="button" class="quiet-button sm" data-restore-ver="${esc(v.id)}">Restore</button></div>`).join('') : '<p class="empty-sm">No saved snapshots yet.</p>'}
     </div>`,
    (body, close) => {
      $('#create-snapshot-btn', body).addEventListener('click', async () => {
        try {
          await apiRequest(`/files/${file.id}/versions`, { method: 'POST' });
          toast('Version snapshot saved', 'ok');
          close();
          openVersionsModal(file);
        } catch (err) {
          toast(err.message, 'error');
        }
      });
      $$('[data-restore-ver]', body).forEach((btn) => {
        btn.addEventListener('click', async () => {
          try {
            await apiRequest(`/files/${file.id}/versions/${btn.dataset.restoreVer}/restore`, { method: 'POST' });
            toast('File restored to selected version', 'ok');
            close();
            render();
          } catch (err) {
            toast(err.message, 'error');
          }
        });
      });
    },
  );
}

function openConfirmTrashModal(file) {
  openActionModal(
    'Move to Trash?',
    `<p class="form-copy">Move <strong>${esc(file.name)}</strong> to Trash? You can restore it later or delete it permanently from Trash.</p>
     <div class="modal-actions"><button type="button" class="quiet-button" id="cancel-trash">Cancel</button><button type="button" class="danger-button" id="confirm-trash">Move to Trash</button></div>`,
    (body, close) => {
      $('#cancel-trash', body).addEventListener('click', close);
      $('#confirm-trash', body).addEventListener('click', async () => {
        try {
          await apiRequest(`/files/${file.id}`, { method: 'DELETE' });
          close();
          toast(`Moved "${file.name}" to Trash`, 'ok');
          render();
        } catch (err) {
          toast(err.message, 'error');
        }
      });
    },
  );
}

function openNewFolderModal() {
  openActionModal(
    'Create New Folder',
    `<form id="new-folder-form"><label>Folder name<input name="name" placeholder="e.g. Family Vacation 2026" required /></label><p class="form-error" id="nf-err"></p><div class="modal-actions"><button type="button" class="quiet-button" id="cancel-nf">Cancel</button><button type="submit" class="primary-button">Create Folder</button></div></form>`,
    (body, close) => {
      $('#cancel-nf', body).addEventListener('click', close);
      $('#new-folder-form', body).addEventListener('submit', async (e) => {
        e.preventDefault();
        const name = new FormData(e.currentTarget).get('name');
        try {
          await apiRequest('/folders', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name, ...(activeFolderId ? { parentId: activeFolderId } : {}) }),
          });
          close();
          toast(`Folder "${name}" created`, 'ok');
          render();
        } catch (err) {
          $('#nf-err', body).textContent = err.message;
        }
      });
    },
  );
}

function formatEta(seconds) {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return 'Calculating...';
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return `${s}s left`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${s % 60}s left`;
  return `${Math.floor(m / 60)}h ${m % 60}m left`;
}

function formatRunStatus(status) {
  const map = {
    in_progress: ['info', 'Backing Up'],
    paused: ['warn', 'Paused'],
    completed: ['ok', 'Completed ✓'],
    completed_with_errors: ['warn', 'Completed with Errors'],
    cancelled: ['muted', 'Cancelled'],
    failed: ['danger', 'Failed'],
  };
  return map[status] || ['muted', status];
}

/* ---------------- RESUMABLE CHUNKED UPLOADER & BACKUP PROGRESS ENGINE ---------------- */
async function ensureNamedFolder(folderName) {
  const rootChildren = await apiRequest('/folders');
  const existing = rootChildren.find((f) => f.isFolder && f.name.toLowerCase() === folderName.toLowerCase());
  if (existing) return existing.id;
  const created = await apiRequest('/folders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: folderName }),
  });
  return created.id;
}

async function uploadFileList(fileList, opts = {}) {
  const queue = [...fileList];
  if (!queue.length) return;
  const tray = $('#upload-tray');
  const title = $('#upload-tray-title');
  const bar = $('#upload-tray-bar');
  const detail = $('#upload-tray-detail');
  const pauseBtn = $('#pause-upload-btn');
  const chunkSize = 8 * 1024 * 1024;
  tray.hidden = false;

  const isManagedBackup = Boolean(opts.managedBackup);
  const skipExisting = opts.skipExisting !== false && isManagedBackup;
  let targetParentId = opts.parentId !== undefined ? opts.parentId : activeFolderId;
  const targetFolderLabel = opts.targetFolderName || 'Current Folder';
  const deviceLabel = opts.deviceName || liveBackupState.deviceName;

  if (isManagedBackup && !targetParentId && opts.targetFolderName) {
    targetParentId = await ensureNamedFolder(opts.targetFolderName);
  }

  let cancelled = false;
  let paused = false;
  activeUploadController = {
    cancel: () => { cancelled = true; paused = false; },
    togglePause: () => {
      paused = !paused;
      liveBackupState.paused = paused;
      if (pauseBtn) pauseBtn.textContent = paused ? 'Resume' : 'Pause';
      if (liveBackupState.runId) {
        apiRequest(`/backup-progress/runs/${liveBackupState.runId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: paused ? 'paused' : 'in_progress' }),
        }).catch(() => {});
      }
      refreshLiveBackupDom();
    },
  };
  if (pauseBtn) pauseBtn.textContent = 'Pause';

  const totalBytes = queue.reduce((sum, f) => sum + (f.size || 0), 0);
  let runRecord = null;
  if (isManagedBackup) {
    runRecord = await apiRequest('/backup-progress/runs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        deviceName: deviceLabel,
        targetFolder: targetFolderLabel,
        totalFiles: queue.length,
        totalBytes,
      }),
    }).catch(() => null);
  }

  // Pre-flight skip already backed-up files so interrupted iPhone Safari batches resume cleanly!
  let existingSet = new Set();
  if (skipExisting) {
    try {
      const checkRes = await apiRequest('/files/check-existing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(targetParentId ? { parentId: targetParentId } : {}),
          items: queue.map((f) => ({ name: f.name, size: f.size })),
        }),
      });
      existingSet = new Set(checkRes.results.filter((r) => r.exists).map((r) => r.name));
    } catch {
      // Proceed normally if check-existing fails
    }
  }

  const startedMs = Date.now();
  let completedFiles = 0;
  let skippedDuplicates = 0;
  let failedFiles = 0;
  let uploadedBytes = 0;
  const failedItems = [];
  const failedFilesQueue = [];

  liveBackupState = {
    ...liveBackupState,
    running: true,
    paused: false,
    runId: runRecord?.id || null,
    deviceName: deviceLabel,
    targetFolder: targetFolderLabel,
    totalFiles: queue.length,
    completedFiles: 0,
    skippedDuplicates: 0,
    failedFiles: 0,
    totalBytes,
    uploadedBytes: 0,
    currentFileName: null,
    currentFilePercent: 0,
    speedBytesPerSec: 0,
    etaSeconds: null,
    failedFilesQueue: [],
    failedItems: [],
  };
  refreshLiveBackupDom();

  const syncServerProgress = (statusOverride) => {
    const elapsedSec = Math.max(0.25, (Date.now() - startedMs) / 1000);
    const speed = uploadedBytes / elapsedSec;
    const remainingBytes = Math.max(0, totalBytes - uploadedBytes);
    const eta = speed > 0 ? remainingBytes / speed : null;
    liveBackupState.completedFiles = completedFiles;
    liveBackupState.skippedDuplicates = skippedDuplicates;
    liveBackupState.failedFiles = failedFiles;
    liveBackupState.uploadedBytes = uploadedBytes;
    liveBackupState.speedBytesPerSec = speed;
    liveBackupState.etaSeconds = eta;
    liveBackupState.failedItems = failedItems;
    liveBackupState.failedFilesQueue = failedFilesQueue;
    refreshLiveBackupDom();

    if (runRecord?.id) {
      apiRequest(`/backup-progress/runs/${runRecord.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: statusOverride || (paused ? 'paused' : 'in_progress'),
          completedFiles,
          skippedDuplicates,
          failedFiles,
          uploadedBytes: Math.round(uploadedBytes),
          currentFileName: liveBackupState.currentFileName,
          currentFilePercent: liveBackupState.currentFilePercent,
          speedBytesPerSec: Math.round(speed),
          etaSeconds: eta !== null ? Math.round(eta) : null,
          failedItems,
        }),
      }).catch(() => {});
    }
  };

  try {
    for (let i = 0; i < queue.length; i += 1) {
      while (paused && !cancelled) {
        await new Promise((r) => setTimeout(r, 300));
      }
      if (cancelled) break;
      const file = queue[i];

      if (existingSet.has(file.name)) {
        skippedDuplicates += 1;
        uploadedBytes += file.size || 0;
        const overallPct = totalBytes ? Math.min(100, Math.round((uploadedBytes / totalBytes) * 100)) : Math.round(((i + 1) / queue.length) * 100);
        bar.style.width = `${overallPct}%`;
        title.textContent = `Skipped duplicate (${i + 1}/${queue.length}): ${file.name}`;
        detail.textContent = `${completedFiles} backed up · ${skippedDuplicates} skipped · ${failedFiles} failed`;
        syncServerProgress();
        continue;
      }

      liveBackupState.currentFileName = file.name;
      liveBackupState.currentFilePercent = 0;
      title.textContent = `Backing up ${i + 1} of ${queue.length}: ${file.name}`;
      detail.textContent = `Preparing resumable upload (${formatBytes(file.size)})...`;
      syncServerProgress();

      try {
        const session = await apiRequest(`/uploads${targetParentId ? `?parentId=${encodeURIComponent(targetParentId)}` : ''}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: file.name, expectedSize: Math.max(1, file.size), mimeType: file.type || 'application/octet-stream' }),
        });
        activeUploadSessionId = session.id;

        let offset = session.receivedSize;
        const bytesBeforeFile = uploadedBytes;
        while (offset < file.size) {
          while (paused && !cancelled) {
            await new Promise((r) => setTimeout(r, 300));
          }
          if (cancelled) {
            await apiRequest(`/uploads/${session.id}`, { method: 'DELETE' }).catch(() => {});
            break;
          }
          const end = Math.min(offset + chunkSize, file.size);
          try {
            await apiRequest(`/uploads/${session.id}/chunks`, {
              method: 'PATCH',
              headers: {
                'Content-Type': 'application/octet-stream',
                'Content-Range': `bytes ${offset}-${end - 1}/${file.size}`,
              },
              body: file.slice(offset, end),
            });
            offset = end;
          } catch (chunkErr) {
            const status = await apiRequest(`/uploads/${session.id}`);
            if (status.receivedSize === offset) throw chunkErr;
            offset = status.receivedSize;
          }
          uploadedBytes = bytesBeforeFile + offset;
          liveBackupState.currentFilePercent = Math.min(99, Math.round((offset / file.size) * 100));
          const overallPct = totalBytes ? Math.min(99, Math.round((uploadedBytes / totalBytes) * 100)) : liveBackupState.currentFilePercent;
          bar.style.width = `${overallPct}%`;
          const speed = uploadedBytes / Math.max(0.25, (Date.now() - startedMs) / 1000);
          detail.textContent = `${overallPct}% · ${formatBytes(uploadedBytes)} / ${formatBytes(totalBytes)} · ${formatBytes(speed)}/s · ${formatEta(speed > 0 ? (totalBytes - uploadedBytes) / speed : null)}`;
          syncServerProgress();
        }

        if (!cancelled) {
          const uploadedRecord = await apiRequest(`/uploads/${session.id}/finalize`, { method: 'POST' });
          completedFiles += 1;
          liveBackupState.currentFilePercent = 100;
          uploadedBytes = bytesBeforeFile + (file.size || 0);
          bar.style.width = `${totalBytes ? Math.min(100, Math.round((uploadedBytes / totalBytes) * 100)) : 100}%`;
          // 0 ms instant local preview in Home Gallery while server finishes background thumbnail!
          if (uploadedRecord?.id) {
            if (file.type && file.type.startsWith('image/')) {
              thumbUrlCache.set(uploadedRecord.id, URL.createObjectURL(file));
            }
            allFilesCache = [uploadedRecord, ...allFilesCache.filter((item) => item.id !== uploadedRecord.id)];
            if (currentPage() === 'dashboard') {
              renderHomeGalleryGrid();
            }
          }
          syncServerProgress();
        }
        activeUploadSessionId = null;
      } catch (fileErr) {
        const msg = fileErr instanceof Error ? fileErr.message : 'Upload failed';
        if (msg.toLowerCase().includes('already exists')) {
          skippedDuplicates += 1;
          uploadedBytes += file.size || 0;
        } else {
          failedFiles += 1;
          failedItems.push({ name: file.name, error: msg });
          failedFilesQueue.push(file);
        }
        syncServerProgress();
      }
    }

    const finalStatus = cancelled
      ? 'cancelled'
      : failedFiles > 0
        ? 'completed_with_errors'
        : 'completed';
    liveBackupState.running = false;
    liveBackupState.paused = false;
    liveBackupState.currentFileName = null;
    syncServerProgress(finalStatus);

    if (cancelled) toast('Backup cancelled');
    else if (failedFiles > 0) toast(`Backup finished: ${completedFiles} saved, ${skippedDuplicates} skipped, ${failedFiles} failed`, 'error');
    else toast(`Backup complete: ${completedFiles} saved${skippedDuplicates ? `, ${skippedDuplicates} already backed up (skipped)` : ''}`, 'ok');
    await render();
  } catch (error) {
    liveBackupState.running = false;
    syncServerProgress('failed');
    toast(error.message, 'error');
  } finally {
    activeUploadController = null;
    activeUploadSessionId = null;
    setTimeout(() => { tray.hidden = true; }, 1600);
  }
}

function refreshLiveBackupDom() {
  const box = $('#live-backup-progress-card');
  if (!box) return;
  const s = liveBackupState;
  const doneCount = s.completedFiles + s.skippedDuplicates + s.failedFiles;
  const pct = s.totalBytes
    ? Math.min(100, Math.round((s.uploadedBytes / s.totalBytes) * 100))
    : s.totalFiles
      ? Math.min(100, Math.round((doneCount / s.totalFiles) * 100))
      : 0;
  const [pillCls, pillTxt] = s.running
    ? (s.paused ? ['warn', 'Paused'] : ['info', 'Backing Up Live'])
    : s.failedFiles > 0
      ? ['warn', 'Completed with Errors']
      : s.totalFiles > 0
        ? ['ok', 'Completed ✓']
        : ['muted', 'Idle'];

  box.innerHTML = `
    <div class="panel-head">
      <div>
        <h2>Live Backup Progress State — ${esc(s.deviceName)}</h2>
        <p class="view-subtitle">Destination: <code>files/${esc(currentUser?.username || '')}/${esc(s.targetFolder)}/</code> · Resumable 8 MiB chunks + hardware fsync</p>
      </div>
      <span class="pill ${pillCls}">${pillTxt}</span>
    </div>
    ${s.totalFiles > 0 ? `
    <div style="display:grid;gap:10px">
      <div style="display:flex;justify-content:space-between;font-size:13px;font-weight:700">
        <span>Overall: ${doneCount} / ${s.totalFiles} files (${pct}%)</span>
        <span>${formatBytes(s.uploadedBytes)} / ${formatBytes(s.totalBytes)}</span>
      </div>
      <div class="progress-track"><div class="progress-fill ${s.failedFiles > 0 ? 'warn' : ''}" style="width:${pct}%"></div></div>
      <div style="display:flex;flex-wrap:wrap;gap:12px;font-size:12px;color:var(--muted)">
        <span>✓ Uploaded: <b>${s.completedFiles}</b></span>
        <span>↷ Skipped duplicates: <b>${s.skippedDuplicates}</b></span>
        <span>✕ Failed: <b>${s.failedFiles}</b></span>
        ${s.running ? `<span>⚡ Speed: <b>${formatBytes(s.speedBytesPerSec)}/s</b></span><span>⏱ ${esc(formatEta(s.etaSeconds))}</span>` : ''}
      </div>
      ${s.currentFileName ? `
      <div style="background:var(--canvas);padding:10px 12px;border-radius:8px;border:1px solid var(--line);display:grid;gap:6px">
        <div style="display:flex;justify-content:space-between;font-size:12px"><span>Current file: <b>${esc(s.currentFileName)}</b></span><span>${s.currentFilePercent}%</span></div>
        <div class="progress-track"><div class="progress-fill" style="width:${s.currentFilePercent}%"></div></div>
      </div>` : ''}
      <div class="header-actions">
        ${s.running ? `<button type="button" class="quiet-button sm" id="bp-pause-btn">${s.paused ? '▶ Resume' : '⏸ Pause'}</button><button type="button" class="danger-button sm" id="bp-cancel-btn">✕ Cancel</button>` : ''}
        ${!s.running && s.failedFilesQueue.length ? `<button type="button" class="primary-button sm" id="bp-retry-btn">↻ Retry ${s.failedFilesQueue.length} Failed File(s)</button>` : ''}
      </div>
    </div>` : '<p class="empty-sm">No active backup in this browser tab. Pick photos/videos above to start backing up your iPhone, Android, or computer.</p>'}
  `;
  $('#bp-pause-btn', box)?.addEventListener('click', () => activeUploadController?.togglePause());
  $('#bp-cancel-btn', box)?.addEventListener('click', () => activeUploadController?.cancel());
  $('#bp-retry-btn', box)?.addEventListener('click', () => {
    const retryQueue = [...liveBackupState.failedFilesQueue];
    uploadFileList(retryQueue, {
      managedBackup: true,
      skipExisting: false,
      targetFolderName: liveBackupState.targetFolder,
      deviceName: liveBackupState.deviceName,
    });
  });
}

let latestFamilyPool = null;

let latestNotificationsCache = [];
let notifFilterMode = 'all';

function formatRelativeTime(iso) {
  if (!iso) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  if (diffSec < 7 * 86400) return `${Math.floor(diffSec / 86400)}d ago`;
  return formatDateTime(iso);
}

function notifSeverityIcon(sev) {
  if (sev === 'critical') return '🚨';
  if (sev === 'high') return '🛡';
  if (sev === 'warning') return '⚠';
  return 'ℹ';
}

function renderNotificationsCenter() {
  const items = latestNotificationsCache;
  const unreadCount = items.filter((n) => !n.read).length;
  const readCount = items.filter((n) => n.read).length;

  const badge = $('#notif-badge');
  if (badge) {
    badge.hidden = unreadCount === 0;
    badge.textContent = unreadCount > 99 ? '99+' : String(unreadCount);
  }
  const unreadPill = $('#notif-unread-pill');
  if (unreadPill) {
    unreadPill.textContent = unreadCount ? `${unreadCount} unread` : `${items.length} total · all read`;
  }

  const markAllBtn = $('#notif-mark-all-btn');
  const clearReadBtn = $('#notif-clear-read-btn');
  const clearAllBtn = $('#notif-clear-all-btn');
  if (markAllBtn) markAllBtn.disabled = unreadCount === 0;
  if (clearReadBtn) clearReadBtn.disabled = readCount === 0;
  if (clearAllBtn) clearAllBtn.disabled = items.length === 0;

  $$('[data-notif-filter]').forEach((b) => {
    b.classList.toggle('active', b.dataset.notifFilter === notifFilterMode);
  });

  const listEl = $('#notifications-list');
  if (!listEl) return;

  const visible = notifFilterMode === 'unread' ? items.filter((n) => !n.read) : items;
  if (!visible.length) {
    listEl.innerHTML = `
      <div class="notif-empty">
        <span class="notif-empty-ico">✨</span>
        <strong>${notifFilterMode === 'unread' ? 'No unread notifications' : 'All caught up'}</strong>
        <small>${notifFilterMode === 'unread' && items.length ? 'Switch to "All" to view read items or click "Clear read".' : 'Your private cloud looks clean and healthy.'}</small>
      </div>`;
    return;
  }

  listEl.innerHTML = visible.slice(0, 25).map((n) => {
    const sev = ['critical', 'high', 'warning', 'info'].includes(n.severity) ? n.severity : 'info';
    return `
      <article class="notif-card sev-${sev} ${n.read ? 'is-read' : 'unread'}" data-nid="${esc(n.id)}">
        <span class="notif-ico-badge">${notifSeverityIcon(sev)}</span>
        <div class="notif-body" data-notif-read="${esc(n.id)}" title="${n.read ? 'Already read' : 'Click to mark as read'}">
          <div class="notif-title-row">
            ${!n.read ? '<span class="notif-unread-dot" aria-label="Unread"></span>' : ''}
            <strong>${esc(n.title)}</strong>
          </div>
          <p>${esc(n.detail)}</p>
          <div class="notif-meta-row">
            <span class="notif-sev-tag">${esc(sev)}</span>
            <span>${esc(formatRelativeTime(n.at))}</span>
            ${n.read ? '<span>· Read</span>' : ''}
          </div>
        </div>
        <div class="notif-card-actions">
          ${!n.read ? `<button type="button" class="notif-act-btn" data-notif-read-btn="${esc(n.id)}" title="Mark as read">✓</button>` : ''}
          <button type="button" class="notif-act-btn del" data-notif-del="${esc(n.id)}" title="Remove notification">×</button>
        </div>
      </article>`;
  }).join('');

  $$('[data-notif-read], [data-notif-read-btn]', listEl).forEach((el) => {
    el.addEventListener('click', async (e) => {
      e.stopPropagation();
      const id = el.dataset.notifRead || el.dataset.notifReadBtn;
      const item = latestNotificationsCache.find((x) => x.id === id);
      if (!id || item?.read) return;
      try {
        await apiRequest('/notifications/read', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id }),
        });
        item.read = true;
        renderNotificationsCenter();
      } catch (err) { toast(err.message, 'error'); }
    });
  });

  $$('[data-notif-del]', listEl).forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const id = btn.dataset.notifDel;
      try {
        await apiRequest(`/notifications/${encodeURIComponent(id)}`, { method: 'DELETE' });
        latestNotificationsCache = latestNotificationsCache.filter((x) => x.id !== id);
        renderNotificationsCenter();
      } catch (err) { toast(err.message, 'error'); }
    });
  });
}

async function loadNotificationsCenter() {
  if (!currentUser || currentUser.role === 'TEMPORARY_USER') return;
  try {
    const items = await apiRequest('/notifications');
    latestNotificationsCache = Array.isArray(items) ? items : [];
    renderNotificationsCenter();
  } catch {
    // Non-fatal
  }
}

/* ---------------- TOPBAR & SIDEBAR TELEMETRY ---------------- */
async function refreshShellTelemetry() {
  try {
    const [health, storage, myUsage] = await Promise.all([
      apiRequest('/health'),
      apiRequest('/storage'),
      apiRequest('/family/storage/me').catch(() => null),
    ]);
    const pill = $('#nas-status-pill');
    const txt = $('#nas-status-text');
    pill.className = `nas-pill ${health.status === 'online' ? 'online' : 'degraded'}`;
    txt.textContent = health.status === 'online' ? `${health.deviceName} · Online` : `${health.deviceName} · ${health.status}`;

    const hasPersonalQuota = myUsage && myUsage.quotaBytes !== null;
    const isPersonalView = currentUser?.role !== 'ADMIN' || hasPersonalQuota;
    const used = isPersonalView && myUsage ? myUsage.usedBytes : storage.usedBytes;
    const cap = hasPersonalQuota ? myUsage.quotaBytes : storage.totalBytes;
    const pct = cap ? Math.min(100, Math.round((used / cap) * 100)) : 0;
    $('#mini-storage-pct').textContent = hasPersonalQuota ? `${pct}%` : (currentUser?.role === 'ADMIN' ? `${pct}%` : formatBytes(used));
    const bar = $('#mini-storage-bar');
    bar.style.width = `${pct}%`;
    bar.className = `progress-fill ${pct > 90 ? 'danger' : pct > 75 ? 'warn' : ''}`;
    $('#mini-storage-text').textContent = hasPersonalQuota
      ? `My Quota: ${formatBytes(used)} of ${formatBytes(cap)} (${formatBytes(myUsage.remainingBytes)} left)`
      : currentUser?.role === 'ADMIN'
        ? `Drive: ${formatBytes(storage.usedBytes)} of ${formatBytes(storage.totalBytes)} used`
        : `My Storage Used: ${formatBytes(used)} (Unlimited)`;
  } catch {
    $('#nas-status-pill').className = 'nas-pill offline';
    $('#nas-status-text').textContent = 'Offline';
  }

  void loadNotificationsCenter();
}

/* ---------------- VIEW 1: GOOGLE PHOTOS STYLE GALLERY HOME ---------------- */
function formatGalleryDateHeading(dateIso) {
  const d = new Date(dateIso);
  if (Number.isNaN(d.getTime())) return 'Earlier';
  if (timelineMode === 'years') return String(d.getFullYear());
  if (timelineMode === 'months') {
    return d.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  }
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const itemStart = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diffDays = Math.round((todayStart - itemStart) / 86400_000);
  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
}

function renderHomeGalleryGrid() {
  const container = $('#home-gallery-root');
  if (!container) return;
  const hiddenIdsFolderSet = getImportantIdsFolderIds(allFilesCache);
  const nonFolders = allFilesCache.filter((f) => !f.isFolder && (!f.parentId || !hiddenIdsFolderSet.has(f.parentId)));
  const mediaAll = nonFolders.filter((f) => f.type === 'image' || f.type === 'video');
  const filtered = homeMediaFilter === 'photos'
    ? nonFolders.filter((f) => f.type === 'image')
    : homeMediaFilter === 'videos'
      ? nonFolders.filter((f) => f.type === 'video')
      : homeMediaFilter === 'favorites'
        ? nonFolders.filter((f) => homeFavoriteIds.has(f.id))
        : homeMediaFilter === 'files'
          ? nonFolders.filter((f) => f.type !== 'image' && f.type !== 'video')
          : mediaAll.length ? mediaAll : nonFolders;

  const countLabel = $('#home-gallery-count');
  if (countLabel) {
    countLabel.textContent = `${filtered.length.toLocaleString()} item${filtered.length === 1 ? '' : 's'}`;
  }

  if (!filtered.length) {
    const isGuest = currentUser?.role === 'TEMPORARY_USER';
    container.innerHTML = `
      <div class="gp-empty-hero">
        <div style="font-size:44px">🖼️</div>
        <h3>${isGuest ? 'No shared photos or files yet' : (homeMediaFilter === 'all' ? 'Your Private Family Photo & Video Gallery' : `No ${esc(homeMediaFilter)} yet`)}</h3>
        <p>${isGuest ? 'Ask your host to share a folder or photo album with your guest account.' : 'Upload photos & videos or start an iPhone / Android backup — they appear here immediately grouped by date, with automatic duplicate detection and free-up-space suggestions.'}</p>
        ${!isGuest ? `
        <div class="header-actions">
          <button type="button" class="primary-button" id="gp-empty-backup-btn">📱 Back Up Photos &amp; Videos Now</button>
          <button type="button" class="quiet-button" id="gp-empty-upload-btn">+ Upload Any File</button>
        </div>` : ''}
      </div>`;
    $('#gp-empty-backup-btn', container)?.addEventListener('click', () => $('#home-quick-backup-input')?.click());
    $('#gp-empty-upload-btn', container)?.addEventListener('click', () => $('#global-upload-input')?.click());
    return;
  }

  // Non-media "Docs & Files" filter shows clean file cards
  if (homeMediaFilter === 'files') {
    container.innerHTML = '<div class="cards-grid" id="home-docs-cards"></div>';
    renderFileCards($('#home-docs-cards', container), [...filtered].sort((a, b) => String(b.modifiedAt).localeCompare(String(a.modifiedAt))));
    return;
  }

  const sorted = [...filtered].sort((a, b) => String(b.modifiedAt).localeCompare(String(a.modifiedAt)));
  const groups = new Map();
  for (const item of sorted) {
    const key = formatGalleryDateHeading(item.modifiedAt);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }

  const wrap = document.createElement('div');
  wrap.className = 'gp-timeline';

  for (const [label, items] of groups.entries()) {
    const section = document.createElement('section');
    section.className = 'gp-day-group';
    section.innerHTML = `<div class="gp-day-head"><h3>${esc(label)}</h3><small>${items.length} item${items.length === 1 ? '' : 's'}</small></div>`;
    const grid = document.createElement('div');
    grid.className = 'gp-grid';

    for (const item of items) {
      const tile = document.createElement('article');
      tile.className = `gp-tile${selectedGalleryIds.has(item.id) ? ' selected' : ''}`;
      tile.title = `${item.name} (${formatBytes(item.size)})`;

      const toggleTileSelection = () => {
        if (selectedGalleryIds.has(item.id)) {
          selectedGalleryIds.delete(item.id);
          tile.classList.remove('selected');
        } else {
          selectedGalleryIds.add(item.id);
          tile.classList.add('selected');
        }
        updateBatchBar();
      };

      const checkBtn = document.createElement('button');
      checkBtn.type = 'button';
      checkBtn.className = 'gp-tile-check';
      checkBtn.setAttribute('aria-label', `Select ${item.name}`);
      checkBtn.textContent = '✓';
      checkBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleTileSelection();
      });
      tile.append(checkBtn);

      const mediaBox = document.createElement('div');
      mediaBox.className = 'gp-tile-media';
      loadThumbInto(item, mediaBox);
      tile.append(mediaBox);

      if (item.type === 'video') {
        const vb = document.createElement('span');
        vb.className = 'gp-video-badge';
        vb.textContent = '▶ Video';
        tile.append(vb);
      }
      if (item.encrypted) {
        const lock = document.createElement('span');
        lock.className = 'gp-vault-dot';
        lock.title = 'AES-256-GCM Personal Folder Vault Protected';
        lock.textContent = '🔒';
        tile.append(lock);
      }

      const moreBtn = document.createElement('button');
      moreBtn.type = 'button';
      moreBtn.className = 'gp-tile-more';
      moreBtn.setAttribute('aria-label', 'File actions');
      moreBtn.textContent = '⋮';
      if (item.type === 'video') moreBtn.style.top = '34px';
      moreBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        openFileActionSheet(item);
      });
      tile.append(moreBtn);

      const cap = document.createElement('div');
      cap.className = 'gp-tile-fade';
      cap.textContent = item.name;
      tile.append(cap);

      tile.addEventListener('click', () => {
        if (gallerySelectMode || selectedGalleryIds.size > 0) toggleTileSelection();
        else openPreview(item, sorted);
      });
      grid.append(tile);
    }

    section.append(grid);
    wrap.append(section);
  }

  container.replaceChildren(wrap);
  updateBatchBar();
}

function paintDashboardView(data) {
  const root = $('#dashboard-view');
  const { storage, health, files, recovery, cleanup, activeBackup, myUsage, readiness, familyAlbum = [] } = data;
  allFilesCache = files;
  familyAlbumCache = familyAlbum;

  const isGuest = currentUser.role === 'TEMPORARY_USER';
  const isAdmin = currentUser.role === 'ADMIN';
  const hiddenIdsFolderSet = getImportantIdsFolderIds(files);

  const latestRun = activeBackup[0] || null;
  const hasPersonalQuota = Boolean(myUsage && myUsage.quotaBytes !== null);
  const statUsedBytes = (!isAdmin || hasPersonalQuota) && myUsage ? myUsage.usedBytes : (storage?.usedBytes || 0);
  const statCapBytes = hasPersonalQuota ? myUsage.quotaBytes : (storage?.totalBytes || 0);
  const usedPct = statCapBytes ? Math.min(100, Math.round((statUsedBytes / statCapBytes) * 100)) : 0;

  const nonFolders = files.filter((f) => !f.isFolder && (!f.parentId || !hiddenIdsFolderSet.has(f.parentId)));
  const folders = files.filter((f) => f.isFolder && !hiddenIdsFolderSet.has(f.id));
  const photos = nonFolders.filter((f) => f.type === 'image');
  const videos = nonFolders.filter((f) => f.type === 'video');
  const mediaTotal = photos.length + videos.length;
  const docsCount = nonFolders.length - mediaTotal;

  const isBackingUpNow = liveBackupState.running || latestRun?.status === 'in_progress';
  const backupPct = liveBackupState.running
    ? (liveBackupState.totalBytes ? Math.min(100, Math.round((liveBackupState.uploadedBytes / liveBackupState.totalBytes) * 100)) : 0)
    : latestRun?.totalBytes
      ? Math.min(100, Math.round((latestRun.uploadedBytes / latestRun.totalBytes) * 100))
      : 100;

  // Build Google Photos–style Memories & Albums strip
  const sortedMedia = [...nonFolders]
    .filter((f) => f.type === 'image' || f.type === 'video')
    .sort((a, b) => String(b.modifiedAt).localeCompare(String(a.modifiedAt)));

  const nowDate = new Date();
  const onThisDay = sortedMedia.filter((f) => {
    const d = new Date(f.modifiedAt);
    return !Number.isNaN(d.getTime())
      && d.getMonth() === nowDate.getMonth()
      && d.getDate() === nowDate.getDate()
      && d.getFullYear() < nowDate.getFullYear();
  });

  const albumHighlights = [];
  if (!isGuest && onThisDay.length) {
    albumHighlights.push({
      id: '__on_this_day__',
      cardClass: 'on-this-day',
      title: '✨ On This Day',
      subtitle: `${onThisDay.length} memor${onThisDay.length === 1 ? 'y' : 'ies'} from earlier years`,
      cover: onThisDay[0],
      action: () => openPreview(onThisDay[0], onThisDay, true),
    });
  }
  if (!isGuest) {
    albumHighlights.push({
      id: '__family_album__',
      cardClass: 'family-album-card',
      title: '🏠 Family Shared Album',
      subtitle: familyAlbum.length ? `${familyAlbum.length} shared photo${familyAlbum.length === 1 ? '' : 's'} & videos` : 'Share favorite moments with family',
      cover: familyAlbum[0] || null,
      fallbackIcon: '🏠',
      action: () => { location.hash = '#family-album'; },
    });
  }
  if (sortedMedia.length) {
    albumHighlights.push({
      id: '__recent__',
      title: isGuest ? 'All Shared Photos' : 'Recent Highlights',
      subtitle: `${sortedMedia.length} photo${sortedMedia.length === 1 ? '' : 's'} & videos`,
      cover: sortedMedia[0],
      action: () => { homeMediaFilter = 'all'; paintDashboardView(data); },
    });
  }
  for (const folder of folders.slice(0, 8)) {
    const inside = sortedMedia.filter((f) => f.parentId === folder.id);
    const allInsideCount = nonFolders.filter((f) => f.parentId === folder.id).length;
    albumHighlights.push({
      id: folder.id,
      title: folder.name,
      subtitle: `${allInsideCount} item${allInsideCount === 1 ? '' : 's'}`,
      cover: inside[0] || null,
      action: () => {
        folderHistory.length = 0;
        folderHistory.push({ id: folder.id, name: folder.name });
        activeFolderId = folder.id;
        location.hash = '#files';
      },
    });
  }

  root.innerHTML = `
    <div class="gp-home${gallerySelectMode || selectedGalleryIds.size > 0 ? ' selecting' : ''}" id="gp-home-drop">
      ${isGuest ? `
      <!-- Tailored Temporary Guest Shared-Album Welcome & Live Countdown Banner -->
      <section class="guest-banner">
        <div>
          <h2>👋 Shared With You — ${esc(currentUser.displayName)}</h2>
          <p>⏳ ${currentUser.expiresAt ? `Access expires in <strong>${esc(formatCountdown(currentUser.expiresAt))}</strong> (${formatDateTime(currentUser.expiresAt)})` : 'Temporary Guest Access'} · Select multiple photos or download entire shared folders in 1 click.</p>
        </div>
        <div class="header-actions">
          ${folders.slice(0, 3).map((f) => `<button type="button" class="secondary-button sm" data-guest-zip="${esc(f.id)}">⬇ Download "${esc(f.name)}" (ZIP)</button>`).join('')}
          ${!folders.length && nonFolders.length ? `<button type="button" class="secondary-button sm" id="guest-zip-all-btn">⬇ Download All (${nonFolders.length}) as ZIP</button>` : ''}
        </div>
      </section>` : `
      <!-- Google Photos–style Compact Header & Cloud Auto-Backup Status Bar -->
      <section class="gp-topbar">
        <div class="gp-topbar-left">
          <a href="#backup" class="gp-backup-pill ${isBackingUpNow ? 'syncing' : ''}" title="Open Auto-Backup, Contacts &amp; Phone Upgrade Readiness">
            <i class="gp-dot"></i>
            <span>${isBackingUpNow
              ? `Backing up (${backupPct}%)...`
              : readiness?.ready
                ? `🛡 Phone Upgrade Ready ✓ · ${mediaTotal.toLocaleString()} media`
                : `☁ Backup active · ${mediaTotal.toLocaleString()} photos &amp; videos`}</span>
          </a>
          <button type="button" class="gp-storage-chip" data-nav-go="#storage" title="View personal storage quota &amp; offline folder lock">
            <span>${hasPersonalQuota ? `${formatBytes(statUsedBytes)} / ${formatBytes(statCapBytes)}` : `${formatBytes(statUsedBytes)} used`}</span>
            <span class="gp-mini-bar"><i style="width:${usedPct}%"></i></span>
          </button>
          <button type="button" class="gp-storage-chip" data-nav-go="#backup" title="You own this MyNAS box — ₹0/month subscription fee to MyNAS">₹0/mo · No Subscription</button>
          ${isAdmin && recovery ? `<button type="button" class="gp-storage-chip" data-nav-go="#storage" title="Dual-Resident Metadata Mirror (HDD + Pi)">🛡 ${recovery.inSync ? 'Dual-Mirror Synced ✓' : 'Sync Needed'}</button>` : ''}
          ${isAdmin && health ? `<button type="button" class="gp-storage-chip" data-nav-go="#health" title="Raspberry Pi 5 Health &amp; SMART Drives">◉ ${health.status === 'online' ? 'Pi Healthy' : esc(health.status)}</button>` : ''}
        </div>
        <div class="header-actions">
          <input id="home-quick-backup-input" type="file" accept="image/*,video/*" multiple hidden />
          <button type="button" class="primary-button sm" id="home-quick-backup-btn">📱 + Back Up Photos</button>
          <button type="button" class="quiet-button sm" id="dash-upload">+ Upload</button>
          <button type="button" class="quiet-button sm" id="dash-new-folder">+ Album</button>
        </div>
      </section>`}

      ${!isGuest && isBackingUpNow ? `
      <section class="gp-live-backup-bar">
        <div style="display:flex;justify-content:space-between;align-items:center;font-size:12px">
          <strong>↻ Auto-Backup in progress${liveBackupState.currentFileName ? `: ${esc(liveBackupState.currentFileName)}` : ''}</strong>
          <a href="#backup" style="font-weight:700">${backupPct}% · View Live Details →</a>
        </div>
        <div class="progress-track"><div class="progress-fill" style="width:${backupPct}%"></div></div>
      </section>` : ''}

      <!-- Smart Google Photos Suggestions Bar (Already Backed Up, Duplicate Recognizer, Contacts, Trash Cleanup) -->
      ${!isGuest && cleanup ? `
      <div class="gp-suggestions-strip">
        ${cleanup.verifiedBackedUpCount > 0 ? `
          <button type="button" class="gp-sug-pill" id="review-backed-up-btn">
            <span>✨ Free Up Phone Space</span>
            <small>${cleanup.verifiedBackedUpCount} verified (${formatBytes(cleanup.totalVerifiedBackedUpBytes)})</small>
          </button>` : ''}
        ${readiness && readiness.contactsCount === 0 ? `
          <a href="#backup" class="gp-sug-pill" style="text-decoration:none">
            <span>📇 Back Up Phone Contacts</span>
            <small>Recallable on any new phone</small>
          </a>` : readiness && readiness.contactsCount > 0 ? `
          <a href="#backup" class="gp-sug-pill" style="text-decoration:none">
            <span>📇 ${readiness.contactsCount} Contacts Saved ✓</span>
            <small>1-Tap New Phone Restore</small>
          </a>` : ''}
        ${cleanup.duplicateFileCount > 0 ? `
          <button type="button" class="gp-sug-pill warn" id="clean-dups-btn">
            <span>❐ Delete ${cleanup.duplicateFileCount} Duplicate${cleanup.duplicateFileCount === 1 ? '' : 's'}</span>
            <small>Save ${formatBytes(cleanup.duplicateReclaimableBytes)}</small>
          </button>` : `
          <span class="pill ok">✓ 0 Duplicates</span>`}
        ${cleanup.trashCount > 0 ? `
          <button type="button" class="gp-sug-pill danger" id="dash-empty-trash-btn">
            <span>⌫ Empty Trash (${cleanup.trashCount})</span>
            <small>Free ${formatBytes(cleanup.trashReclaimableBytes)}</small>
          </button>` : ''}
        ${latestRun && !isBackingUpNow ? `
          <a href="#backup" class="gp-sug-pill" style="text-decoration:none">
            <span>📱 Last Backup (${esc(latestRun.deviceName)})</span>
            <small>${latestRun.completedFiles} saved · ${latestRun.skippedDuplicates} duplicates skipped</small>
          </a>` : ''}
      </div>` : ''}

      <!-- Memories & Albums Carousel -->
      ${albumHighlights.length ? `<div class="gp-highlights-row" id="home-memories-strip"></div>` : ''}

      <!-- Filter Chips, Multi-Select Toggle & Date Timeline Switcher -->
      <div class="gp-filter-bar">
        <div class="gp-chips" id="home-filter-chips">
          <button type="button" class="gp-chip ${homeMediaFilter === 'all' ? 'selected' : ''}" data-hfilter="all">All Photos &amp; Videos (${mediaTotal})</button>
          <button type="button" class="gp-chip ${homeMediaFilter === 'photos' ? 'selected' : ''}" data-hfilter="photos">Photos (${photos.length})</button>
          <button type="button" class="gp-chip ${homeMediaFilter === 'videos' ? 'selected' : ''}" data-hfilter="videos">Videos (${videos.length})</button>
          ${!isGuest ? `<button type="button" class="gp-chip ${homeMediaFilter === 'favorites' ? 'selected' : ''}" data-hfilter="favorites">★ Favorites (${homeFavoriteIds.size})</button>` : ''}
          <button type="button" class="gp-chip ${homeMediaFilter === 'files' ? 'selected' : ''}" data-hfilter="files">Docs &amp; Files (${docsCount})</button>
          <button type="button" class="gp-chip ${gallerySelectMode ? 'selected' : ''}" id="home-select-toggle">☑ Select</button>
        </div>
        <div style="display:flex;align-items:center;gap:10px">
          <small id="home-gallery-count" style="color:var(--muted);font-weight:600"></small>
          <div class="segmented" id="timeline-switcher">
            <button type="button" class="${timelineMode === 'days' ? 'selected' : ''}" data-tmode="days">Days</button>
            <button type="button" class="${timelineMode === 'months' ? 'selected' : ''}" data-tmode="months">Months</button>
            <button type="button" class="${timelineMode === 'years' ? 'selected' : ''}" data-tmode="years">Years</button>
          </div>
        </div>
      </div>

      <!-- Edge-to-Edge Date-Grouped Photo & Video Gallery -->
      <div id="home-gallery-root"></div>
    </div>
  `;

  // Populate Memories & Albums cover thumbnails lazily
  const memStrip = $('#home-memories-strip', root);
  if (memStrip) {
    albumHighlights.forEach((alb) => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `gp-memory-card${alb.cardClass ? ` ${alb.cardClass}` : ''}`;
      const coverBox = document.createElement('div');
      coverBox.style.cssText = 'position:absolute;inset:0;display:grid;place-items:center';
      if (alb.cover) loadThumbInto(alb.cover, coverBox);
      else coverBox.innerHTML = `<span style="font-size:38px;opacity:.75">${alb.fallbackIcon || '📁'}</span>`;
      const overlay = document.createElement('div');
      overlay.className = 'gp-memory-overlay';
      overlay.innerHTML = `<strong>${esc(alb.title)}</strong><small>${esc(alb.subtitle)}</small>`;
      card.append(coverBox, overlay);
      card.addEventListener('click', alb.action);
      memStrip.append(card);
    });
  }

  // Wire controls
  $$('[data-nav-go]', root).forEach((btn) => btn.addEventListener('click', () => { location.hash = btn.dataset.navGo; }));
  $$('[data-guest-zip]', root).forEach((btn) => {
    btn.addEventListener('click', () => {
      const folder = folders.find((f) => f.id === btn.dataset.guestZip);
      if (folder) downloadFolderZip(folder);
    });
  });
  $('#guest-zip-all-btn', root)?.addEventListener('click', () => {
    downloadFilesZip(nonFolders.map((f) => f.id));
  });
  $('#dash-upload', root)?.addEventListener('click', () => $('#global-upload-input').click());
  $('#dash-new-folder', root)?.addEventListener('click', openNewFolderModal);
  $('#home-quick-backup-btn', root)?.addEventListener('click', () => $('#home-quick-backup-input', root)?.click());
  $('#home-quick-backup-input', root)?.addEventListener('change', (e) => {
    if (e.target.files?.length) {
      uploadFileList(e.target.files, {
        managedBackup: true,
        deviceName: liveBackupState.deviceName,
        targetFolderName: liveBackupState.targetFolder,
        skipExisting: true,
      });
    }
    e.target.value = '';
  });

  // Drag & Drop directly onto Home Gallery for instant photo upload (non-guests)
  const dropEl = $('#gp-home-drop', root);
  if (!isGuest) {
    dropEl.addEventListener('dragover', (e) => { e.preventDefault(); dropEl.classList.add('drag-over'); });
    dropEl.addEventListener('dragleave', () => dropEl.classList.remove('drag-over'));
    dropEl.addEventListener('drop', (e) => {
      e.preventDefault();
      dropEl.classList.remove('drag-over');
      if (e.dataTransfer?.files?.length) {
        uploadFileList(e.dataTransfer.files, {
          managedBackup: true,
          deviceName: liveBackupState.deviceName,
          targetFolderName: liveBackupState.targetFolder,
          skipExisting: true,
        });
      }
    });
  }

  $$('#home-filter-chips [data-hfilter]', root).forEach((btn) => {
    btn.addEventListener('click', () => {
      homeMediaFilter = btn.dataset.hfilter;
      $$('#home-filter-chips [data-hfilter]', root).forEach((b) => b.classList.toggle('selected', b.dataset.hfilter === homeMediaFilter));
      renderHomeGalleryGrid();
    });
  });

  $('#home-select-toggle', root)?.addEventListener('click', () => {
    gallerySelectMode = !gallerySelectMode;
    if (!gallerySelectMode) selectedGalleryIds.clear();
    $('#home-select-toggle', root).classList.toggle('selected', gallerySelectMode);
    renderHomeGalleryGrid();
  });

  $$('#timeline-switcher button', root).forEach((btn) => {
    btn.addEventListener('click', () => {
      timelineMode = btn.dataset.tmode;
      $$('#timeline-switcher button', root).forEach((b) => b.classList.toggle('selected', b.dataset.tmode === timelineMode));
      renderHomeGalleryGrid();
    });
  });

  $('#review-backed-up-btn', root)?.addEventListener('click', () => {
    openActionModal(
      'SHA-256 Verified Backed-Up Photos & Videos',
      `<p class="form-copy" style="margin-bottom:10px">These items are verified byte-for-byte on your Home NAS. Local copies on your phone or laptop can be safely deleted to free space.</p>
       <div class="management-list" style="max-height:360px;overflow:auto">
        ${cleanup.mobileBackedUpFiles.map((f) => `<div class="management-row"><div class="management-row-main"><strong>${esc(f.name)}</strong><small>HDD Path: <code>files/${esc(f.relativePath)}</code> · ${formatBytes(f.size)} · SHA-256: <code>${esc(f.sha256.slice(0, 14))}…</code></small></div><span class="pill ok">Verified ✓</span></div>`).join('')}
       </div>`,
    );
  });
  $('#clean-dups-btn', root)?.addEventListener('click', () => {
    openActionModal(
      'Clean Up Duplicate Backups?',
      `<p class="form-copy">Move <strong>${cleanup.duplicateFileCount} duplicate file(s)</strong> (${formatBytes(cleanup.duplicateReclaimableBytes)}) to Trash? Your original SHA-256 verified copy of each file will remain untouched.</p>
       <div class="modal-actions"><button type="button" class="quiet-button" id="cancel-cdup">Cancel</button><button type="button" class="primary-button" id="confirm-cdup">Move Duplicates to Trash</button></div>`,
      (body, close) => {
        $('#cancel-cdup', body).addEventListener('click', close);
        $('#confirm-cdup', body).addEventListener('click', async () => {
          try {
            const out = await apiRequest('/files/cleanup-duplicates', { method: 'POST' });
            close();
            toast(`Cleaned ${out.movedToTrashCount} duplicate(s), moved ${formatBytes(out.reclaimedBytes)} to Trash`, 'ok');
            renderDashboard();
          } catch (err) { toast(err.message, 'error'); }
        });
      },
    );
  });
  $('#dash-empty-trash-btn', root)?.addEventListener('click', () => {
    openActionModal(
      'Empty Trash Permanently?',
      `<p class="form-copy">Permanently delete all <strong>${cleanup.trashCount} item(s)</strong> in Trash and free <strong>${formatBytes(cleanup.trashReclaimableBytes)}</strong>? This cannot be undone.</p>
       <div class="modal-actions"><button type="button" class="quiet-button" id="cancel-et">Cancel</button><button type="button" class="danger-button" id="confirm-et">Empty Trash</button></div>`,
      (body, close) => {
        $('#cancel-et', body).addEventListener('click', close);
        $('#confirm-et', body).addEventListener('click', async () => {
          try {
            const out = await apiRequest('/trash', { method: 'DELETE' });
            close();
            toast(`Emptied Trash — freed ${formatBytes(out.reclaimedBytes)}`, 'ok');
            renderDashboard();
          } catch (err) { toast(err.message, 'error'); }
        });
      },
    );
  });

  renderHomeGalleryGrid();
}

async function renderDashboard() {
  showView('dashboard');
  // Instant 0 ms paint from cache if user visited Home before (Stale-While-Revalidate)
  if (lastDashboardData && allFilesCache.length) {
    paintDashboardView({ ...lastDashboardData, files: allFilesCache });
  }

  const isGuest = currentUser.role === 'TEMPORARY_USER';
  const [storage, health, files, favorites, recovery, cleanup, activeBackup, myUsage, readiness, familyAlbum] = await Promise.all([
    apiRequest('/storage'),
    apiRequest('/health'),
    apiRequest('/files'),
    isGuest ? Promise.resolve([]) : apiRequest('/favorites').catch(() => []),
    currentUser.role === 'ADMIN' ? apiRequest('/recovery/status').catch(() => null) : Promise.resolve(null),
    isGuest ? Promise.resolve(null) : apiRequest('/files/backup-cleanup-suggestions').catch(() => null),
    isGuest ? Promise.resolve([]) : apiRequest('/backup-progress/runs').catch(() => []),
    apiRequest('/family/storage/me').catch(() => null),
    isGuest ? Promise.resolve(null) : apiRequest('/backup-progress/readiness').catch(() => null),
    isGuest ? Promise.resolve([]) : apiRequest('/family-album').catch(() => []),
  ]);
  homeFavoriteIds = new Set((favorites || []).map((f) => f.id));
  lastDashboardData = { storage, health, files, recovery, cleanup, activeBackup, myUsage, readiness, familyAlbum };
  if (currentPage() === 'dashboard') {
    paintDashboardView(lastDashboardData);
  }
}

function renderTimeline(container, photos) {
  if (!photos.length) {
    container.innerHTML = '<p class="empty">Upload photos from your computer or mobile app to build your private timeline.</p>';
    return;
  }
  const groups = new Map();
  for (const photo of [...photos].sort((a, b) => String(b.modifiedAt).localeCompare(String(a.modifiedAt)))) {
    const d = new Date(photo.modifiedAt);
    const key = timelineMode === 'years'
      ? String(d.getFullYear())
      : timelineMode === 'days'
        ? d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })
        : d.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(photo);
  }
  container.innerHTML = `<div class="timeline-groups">${[...groups.entries()].map(([label]) => `<div class="timeline-group"><h3>${esc(label)}</h3><div class="gallery-grid" data-tgroup="${esc(label)}"></div></div>`).join('')}</div>`;
  for (const [label, items] of groups.entries()) {
    const grid = $(`[data-tgroup="${CSS.escape(label)}"]`, container);
    items.forEach((photo) => {
      const tile = document.createElement('article');
      tile.className = 'gallery-item';
      tile.title = photo.name;
      const thumbHolder = document.createElement('div');
      thumbHolder.style.cssText = 'width:100%;height:100%;display:grid;place-items:center';
      loadThumbInto(photo, thumbHolder);
      const cap = document.createElement('div');
      cap.className = 'gallery-caption';
      cap.textContent = photo.name;
      tile.append(thumbHolder, cap);
      tile.addEventListener('click', () => openPreview(photo, photos));
      grid.append(tile);
    });
  }
}

function renderFileCards(target, items) {
  target.replaceChildren();
  if (!items.length) {
    target.innerHTML = '<p class="empty">No files here yet. Drag &amp; drop files or click Upload to get started.</p>';
    return;
  }
  items.forEach((file) => {
    const card = document.createElement('article');
    card.className = 'file-card';
    card.innerHTML = `
      <div class="file-thumb"></div>
      <div class="file-card-detail">
        <div class="file-card-meta">
          <strong title="${esc(file.name)}">${esc(file.name)}</strong>
          <small>${file.isFolder ? 'Folder' : `${formatBytes(file.size)} · ${formatDate(file.modifiedAt)}`}</small>
        </div>
        <button type="button" class="icon-button" aria-label="Actions">⋮</button>
      </div>`;
    loadThumbInto(file, $('.file-thumb', card));
    $('.file-thumb', card).addEventListener('click', () => openPreview(file));
    $('.file-card-meta', card).addEventListener('click', () => openPreview(file));
    $('.icon-button', card).addEventListener('click', () => openFileActionSheet(file));
    target.append(card);
  });
}

/* ---------------- VIEW 2: FILES / MUSIC / DOCS / SHARED / FAVORITES / TRASH ---------------- */
async function renderFilesPage(kind) {
  showView('files');
  const root = $('#files-view');
  const query = $('#search-input').value.trim();
  const labels = { files: 'Files', music: 'Music', docs: 'Documents', shared: 'Shared with Me & Links', favorites: 'Favorites', trash: 'Trash' };
  const label = labels[kind] || 'Files';

  let data = [];
  if (kind === 'favorites') {
    data = await apiRequest('/favorites');
  } else if (kind === 'trash') {
    data = (await apiRequest('/trash')).map((item) => ({ ...item.file, trashedAt: item.trashedAt }));
  } else if (kind === 'files' && !query) {
    data = await apiRequest(`/folders${activeFolderId ? `?parentId=${encodeURIComponent(activeFolderId)}` : ''}`);
  } else {
    const typeFilter = kind === 'music' ? 'audio' : kind === 'docs' ? 'document' : '';
    const params = new URLSearchParams();
    if (query) params.set('q', query);
    if (typeFilter) params.set('type', typeFilter);
    data = await apiRequest(`/files${params.toString() ? `?${params}` : ''}`);
    if (kind === 'shared') {
      const received = await apiRequest('/family-shares/received');
      const ownShared = data.filter((f) => f.shared);
      data = [...ownShared, ...received.filter((f) => !ownShared.some((o) => o.id === f.id))];
    }
  }

  if (query && (kind === 'favorites' || kind === 'trash')) {
    const q = query.toLowerCase();
    data = data.filter((f) => f.name.toLowerCase().includes(q));
  }

  data = sortItems(data);

  root.innerHTML = `
    <div class="view-header">
      <div>
        <h1 class="view-title">${esc(label)}${query ? ` — Search: "${esc(query)}"` : ''}</h1>
        <p class="view-subtitle">${data.length} item${data.length === 1 ? '' : 's'}</p>
      </div>
      <div class="header-actions">
        ${kind !== 'trash' ? '<button type="button" class="quiet-button" id="page-new-folder">+ New Folder</button><button type="button" class="primary-button" id="page-upload">+ Upload</button>' : ''}
      </div>
    </div>

    ${kind === 'music' ? `<section class="media-player-card" id="audio-player-box" style="margin-bottom:16px"><strong>Audio Player</strong><div id="audio-player-stage"><div class="media-placeholder" style="min-height:90px">Click any track below to stream directly from your NAS.</div></div></section>` : ''}

    <section class="file-workspace" id="drop-zone">
      <div class="file-toolbar">
        ${kind === 'files' && !query ? `<button type="button" class="quiet-button sm" id="folder-back" ${activeFolderId ? '' : 'disabled'}>← Back</button>` : ''}
        <div class="breadcrumb" id="breadcrumb">
          <button type="button" data-crumb="-1">MyNAS</button>
          <span>/</span>
          <span>${esc(label)}</span>
          ${kind === 'files' && !query ? folderHistory.map((item, idx) => `<span>/</span><button type="button" data-crumb="${idx}">${esc(item.name)}</button>`).join('') : ''}
        </div>
        <select id="sort-select" class="quiet-button sm" aria-label="Sort files">
          <option value="modified" ${filesSortBy === 'modified' ? 'selected' : ''}>Newest first</option>
          <option value="name" ${filesSortBy === 'name' ? 'selected' : ''}>Name A–Z</option>
          <option value="size" ${filesSortBy === 'size' ? 'selected' : ''}>Largest first</option>
        </select>
        ${kind !== 'trash' ? `
        <div class="segmented">
          <button type="button" class="${filesViewMode === 'list' ? 'selected' : ''}" data-fview="list">List</button>
          <button type="button" class="${filesViewMode === 'grid' ? 'selected' : ''}" data-fview="grid">Grid</button>
        </div>` : ''}
      </div>
      <div id="files-body"></div>
    </section>
  `;

  $('#page-upload', root)?.addEventListener('click', () => $('#global-upload-input').click());
  $('#page-new-folder', root)?.addEventListener('click', openNewFolderModal);
  $('#folder-back', root)?.addEventListener('click', () => {
    folderHistory.pop();
    activeFolderId = folderHistory.at(-1)?.id ?? null;
    renderFilesPage('files');
  });
  $$('[data-crumb]', root).forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.crumb);
      if (idx < 0) {
        folderHistory.length = 0;
        activeFolderId = null;
      } else {
        folderHistory.splice(idx + 1);
        activeFolderId = folderHistory[idx]?.id ?? null;
      }
      renderFilesPage('files');
    });
  });
  $('#sort-select', root).addEventListener('change', (e) => {
    filesSortBy = e.target.value;
    renderFilesPage(kind);
  });
  $$('[data-fview]', root).forEach((btn) => {
    btn.addEventListener('click', () => {
      filesViewMode = btn.dataset.fview;
      localStorage.setItem('mynas.filesView', filesViewMode);
      renderFilesPage(kind);
    });
  });

  // Drag & drop upload support
  const dz = $('#drop-zone', root);
  if (kind !== 'trash') {
    dz.addEventListener('dragover', (e) => { e.preventDefault(); dz.classList.add('drag-over'); });
    dz.addEventListener('dragleave', () => dz.classList.remove('drag-over'));
    dz.addEventListener('drop', (e) => {
      e.preventDefault();
      dz.classList.remove('drag-over');
      if (e.dataTransfer?.files?.length) uploadFileList(e.dataTransfer.files);
    });
  }

  const body = $('#files-body', root);
  if (!data.length) {
    body.innerHTML = `<p class="empty">${kind === 'trash' ? 'Trash is empty.' : 'No items to display. Drop files here or click Upload.'}</p>`;
    return;
  }

  if (filesViewMode === 'grid' && kind !== 'trash') {
    body.innerHTML = '<div class="cards-grid" style="padding:16px" id="files-grid-wrap"></div>';
    renderFileCards($('#files-grid-wrap', body), data);
    return;
  }

  body.innerHTML = `
    <div class="file-table-head">
      <span></span>
      <span>Name</span>
      <span class="col-hide-sm">Type</span>
      <span class="col-hide-sm">Size</span>
      <span class="col-hide-sm">${kind === 'trash' ? 'Deleted' : 'Modified'}</span>
      <span style="text-align:right">Actions</span>
    </div>
    <div id="file-rows"></div>
  `;
  const rows = $('#file-rows', body);
  data.forEach((file) => {
    const row = document.createElement('article');
    row.className = 'file-row';
    const icon = file.isFolder ? TYPE_ICON.folder : (TYPE_ICON[file.type] || '▢');
    const typeName = file.isFolder ? 'Folder' : (TYPE_LABEL[file.type] || 'File');
    row.innerHTML = `
      <span class="row-type-badge">${icon}</span>
      <button type="button" class="row-name-btn" title="${esc(file.name)}">${esc(file.name)}</button>
      <span class="row-cell col-hide-sm">${esc(typeName)}</span>
      <span class="row-cell col-hide-sm">${file.isFolder ? '—' : formatBytes(file.size)}</span>
      <span class="row-cell col-hide-sm">${formatDate(kind === 'trash' ? file.trashedAt : file.modifiedAt)}</span>
      <div class="row-actions-group"></div>
    `;

    const nameBtn = $('.row-name-btn', row);
    const actionsWrap = $('.row-actions-group', row);

    if (kind === 'trash') {
      const restoreBtn = document.createElement('button');
      restoreBtn.type = 'button';
      restoreBtn.className = 'quiet-button sm';
      restoreBtn.textContent = '↶ Restore';
      restoreBtn.addEventListener('click', async () => {
        try {
          await apiRequest(`/trash/${file.id}/restore`, { method: 'POST' });
          toast(`Restored "${file.name}"`, 'ok');
          renderFilesPage('trash');
        } catch (err) {
          toast(err.message, 'error');
        }
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'danger-button sm';
      delBtn.textContent = 'Delete Forever';
      delBtn.addEventListener('click', () => {
        openActionModal(
          'Permanently delete?',
          `<p class="form-copy">Permanently delete <strong>${esc(file.name)}</strong>? This cannot be undone.</p>
           <div class="modal-actions"><button type="button" class="quiet-button" id="cancel-pdel">Cancel</button><button type="button" class="danger-button" id="confirm-pdel">Delete Permanently</button></div>`,
          (mBody, close) => {
            $('#cancel-pdel', mBody).addEventListener('click', close);
            $('#confirm-pdel', mBody).addEventListener('click', async () => {
              try {
                await apiRequest(`/trash/${file.id}`, { method: 'DELETE' });
                close();
                toast('Deleted permanently', 'ok');
                renderFilesPage('trash');
              } catch (err) {
                toast(err.message, 'error');
              }
            });
          },
        );
      });

      actionsWrap.append(restoreBtn, delBtn);
    } else {
      nameBtn.addEventListener('click', () => {
        if (kind === 'music' && file.type === 'audio') playAudioTrack(file, $('#audio-player-stage', root));
        else openPreview(file);
      });
      if (kind === 'favorites') {
        const unfav = document.createElement('button');
        unfav.type = 'button';
        unfav.className = 'quiet-button sm';
        unfav.textContent = '★ Remove';
        unfav.addEventListener('click', async () => {
          await apiRequest(`/files/${file.id}/favorite`, { method: 'DELETE' });
          toast('Removed from Favorites');
          renderFilesPage('favorites');
        });
        actionsWrap.append(unfav);
      }
      const menuBtn = document.createElement('button');
      menuBtn.type = 'button';
      menuBtn.className = 'quiet-button sm';
      menuBtn.textContent = 'Actions ⋮';
      menuBtn.addEventListener('click', () => openFileActionSheet(file));
      actionsWrap.append(menuBtn);
    }

    rows.append(row);
  });
}

async function playAudioTrack(file, stage) {
  try {
    const ticket = await apiRequest(`/files/${file.id}/stream-ticket`, { method: 'POST' });
    stage.innerHTML = `<div style="display:grid;gap:8px"><span>Now playing: <strong>${esc(file.name)}</strong></span><audio controls autoplay src="${esc(ticket.streamUrl)}"></audio></div>`;
  } catch (err) {
    toast(err.message, 'error');
  }
}

function sortItems(items) {
  return [...items].sort((a, b) => {
    if (Boolean(a.isFolder) !== Boolean(b.isFolder)) return a.isFolder ? -1 : 1;
    if (filesSortBy === 'name') return a.name.localeCompare(b.name);
    if (filesSortBy === 'size') return (b.size || 0) - (a.size || 0);
    return String(b.modifiedAt || '').localeCompare(String(a.modifiedAt || ''));
  });
}

/* ---------------- VIEW 3: PHOTOS GALLERY ---------------- */
async function renderPhotos() {
  showView('photos');
  const root = $('#photos-view');
  const query = $('#search-input').value.trim();
  const params = new URLSearchParams({ type: 'image' });
  if (query) params.set('q', query);
  const images = await apiRequest(`/files?${params}`);

  root.innerHTML = `
    <div class="view-header">
      <div>
        <h1 class="view-title">Photos</h1>
        <p class="view-subtitle">${images.length} photo${images.length === 1 ? '' : 's'} stored privately on your NAS</p>
      </div>
      <div class="header-actions">
        <div class="segmented" id="photo-tmode">
          <button type="button" class="${timelineMode === 'months' ? 'selected' : ''}" data-tmode="months">By Month</button>
          <button type="button" class="${timelineMode === 'days' ? 'selected' : ''}" data-tmode="days">By Day</button>
          <button type="button" class="${timelineMode === 'years' ? 'selected' : ''}" data-tmode="years">By Year</button>
        </div>
        <button type="button" class="primary-button" id="photos-upload">+ Upload Photos</button>
      </div>
    </div>
    <section class="panel" id="photos-timeline-wrap"></section>
  `;

  $('#photos-upload', root).addEventListener('click', () => $('#global-upload-input').click());
  $$('#photo-tmode button', root).forEach((btn) => {
    btn.addEventListener('click', () => {
      timelineMode = btn.dataset.tmode;
      renderTimeline($('#photos-timeline-wrap', root), images);
      $$('#photo-tmode button', root).forEach((b) => b.classList.toggle('selected', b.dataset.tmode === timelineMode));
    });
  });
  renderTimeline($('#photos-timeline-wrap', root), images);
}

/* ---------------- VIEW 4: VIDEOS STREAMING ---------------- */
async function renderVideos() {
  showView('videos');
  const root = $('#videos-view');
  const query = $('#search-input').value.trim();
  const params = new URLSearchParams({ type: 'video' });
  if (query) params.set('q', query);
  const videos = await apiRequest(`/files?${params}`);

  root.innerHTML = `
    <div class="view-header">
      <div>
        <h1 class="view-title">Videos</h1>
        <p class="view-subtitle">${videos.length} video${videos.length === 1 ? '' : 's'} · Byte-range HTTP streaming</p>
      </div>
      <button type="button" class="primary-button" id="videos-upload">+ Upload Video</button>
    </div>

    <section class="media-player-card">
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px">
        <strong id="video-now-playing">${videos.length ? 'Select a video below to play' : 'No videos uploaded yet'}</strong>
        <div class="header-actions" id="video-quality-bar" hidden>
          <span class="pill info" id="video-transcode-badge">Adaptive Stream</span>
          <button type="button" class="quiet-button sm" id="vq-720">720p Mobile (4G/5G)</button>
          <button type="button" class="quiet-button sm" id="vq-orig">Original 4K</button>
        </div>
      </div>
      <div id="video-stage">
        <div class="media-placeholder">
          ${videos.length ? 'Click any video in your library below to start streaming directly from your Raspberry Pi NAS.' : 'Upload an MP4, MOV, or WebM video to stream it here.'}
        </div>
      </div>
    </section>

    <section class="panel">
      <div class="panel-head"><h2>Video Library</h2></div>
      <div class="cards-grid" id="video-library-grid"></div>
    </section>
  `;

  $('#videos-upload', root).addEventListener('click', () => $('#global-upload-input').click());
  const grid = $('#video-library-grid', root);
  if (!videos.length) {
    grid.innerHTML = '<p class="empty">No videos yet.</p>';
    return;
  }
  videos.forEach((video) => {
    const card = document.createElement('article');
    card.className = 'file-card';
    card.innerHTML = `
      <div class="file-thumb"><span>▶</span></div>
      <div class="file-card-detail">
        <div class="file-card-meta">
          <strong title="${esc(video.name)}">${esc(video.name)}</strong>
          <small>${formatBytes(video.size)} · ${formatDate(video.modifiedAt)}</small>
        </div>
        <button type="button" class="icon-button" aria-label="Actions">⋮</button>
      </div>`;
    loadThumbInto(video, $('.file-thumb', card));
    const play = async () => {
      try {
        const ticket = await apiRequest(`/files/${video.id}/stream-ticket`, { method: 'POST' });
        $('#video-now-playing', root).textContent = `Playing: ${video.name}`;
        const qBar = $('#video-quality-bar', root);
        qBar.hidden = false;
        $('#video-transcode-badge', root).textContent = ticket.transcodeReady ? '720p Faststart Ready' : 'Original Stream';
        $('#vq-720', root).disabled = !ticket.transcodeReady;
        $('#video-stage', root).innerHTML = `<video id="main-vid-el" controls autoplay playsinline src="${esc(ticket.transcodeReady ? ticket.stream720pUrl : ticket.streamOriginalUrl)}"></video>`;
        const el = $('#main-vid-el', root);
        $('#vq-720', root).onclick = () => { const t = el.currentTime; el.src = ticket.stream720pUrl; el.currentTime = t; el.play().catch(() => {}); toast('Switched to 720p Mobile Saver'); };
        $('#vq-orig', root).onclick = () => { const t = el.currentTime; el.src = ticket.streamOriginalUrl; el.currentTime = t; el.play().catch(() => {}); toast('Switched to Original Quality'); };
      } catch (err) {
        toast(err.message, 'error');
      }
    };
    $('.file-thumb', card).addEventListener('click', play);
    $('.file-card-meta', card).addEventListener('click', play);
    $('.icon-button', card).addEventListener('click', () => openFileActionSheet(video));
    grid.append(card);
  });
}

/* ---------------- VIEW 5: USERS & DELEGATED TEMPORARY GUESTS ---------------- */
function formatCountdown(expiresAt) {
  if (!expiresAt) return '';
  const diffMs = new Date(expiresAt).getTime() - Date.now();
  if (diffMs <= 0) return 'Expired';
  const hrs = Math.floor(diffMs / 3600_000);
  if (hrs < 24) return `${hrs}h left`;
  const days = Math.floor(hrs / 24);
  return `${days}d ${hrs % 24}h left`;
}

async function renderUsersPage() {
  showView('management');
  const root = $('#management-view');
  const isAdmin = currentUser.role === 'ADMIN';
  const canCreateTemp = isAdmin || (currentUser.role === 'FAMILY_USER' && currentUser.permissions?.canCreateTempUsers);

  if (!isAdmin && !canCreateTemp) {
    root.innerHTML = `<h1 class="view-title">Users</h1><section class="management-card"><p class="empty">Ask your family administrator to enable delegated temporary-user permissions for your account.</p></section>`;
    return;
  }

  if (isAdmin) {
    const [summary, allUsers] = await Promise.all([
      apiRequest('/family/storage/summary'),
      apiRequest('/users'),
    ]);
    latestFamilyPool = summary;
    const fullById = new Map(allUsers.map((u) => [u.id, u]));
    const allocPct = summary.totalBytes ? Math.min(100, Math.round((summary.allocatedBytes / summary.totalBytes) * 100)) : 0;

    root.innerHTML = `
      <div class="view-header">
        <div>
          <h1 class="view-title">Family Users, Quotas &amp; Temporary Guests</h1>
          <p class="view-subtitle">One Family Admin governs accounts &amp; storage quotas. Only Admin can create permanent users or promote the next Admin.</p>
        </div>
        <div class="header-actions">
          <button type="button" class="quiet-button" id="allocate-equal-btn">Auto-divide equally</button>
          <button type="button" class="primary-button" id="open-add-user-btn">+ Add Family Member / Guest</button>
        </div>
      </div>

      <section class="panel cleanup-panel" style="margin-top:0;margin-bottom:16px">
        <div class="panel-head">
          <div>
            <h2>Family Storage Quota Pool</h2>
            <p class="view-subtitle">Track how much storage is allocated across family members, how much is left to divide, and actual disk space used.</p>
          </div>
          <span class="pill ${summary.unallocatedBytes > 0 ? 'ok' : 'warn'}">${formatBytes(summary.unallocatedBytes)} Left Unallocated</span>
        </div>
        <div class="progress-track" style="height:10px;margin-bottom:10px"><div class="progress-fill ${allocPct > 90 ? 'warn' : ''}" style="width:${allocPct}%"></div></div>
        <div class="cleanup-grid">
          <div class="cleanup-tile"><div><small>Total Drive Capacity</small><strong>${formatBytes(summary.totalBytes)}</strong></div></div>
          <div class="cleanup-tile"><div><small>Allocated Across ${summary.allocatedMemberCount} Member(s)</small><strong>${formatBytes(summary.allocatedBytes)} (${allocPct}%)</strong><small>${formatBytes(summary.unallocatedBytes)} left to divide</small></div></div>
          <div class="cleanup-tile"><div><small>Actually Used by All Members</small><strong>${formatBytes(summary.totalUsedBytes)}</strong><small>Private per-user storage totals</small></div></div>
        </div>
      </section>

      <section class="management-card">
        <div class="user-list">
          ${summary.users.map(({ user: member, usage }) => {
            const full = fullById.get(member.id) || member;
            const roleLabel = member.role === 'ADMIN' ? 'Family Admin' : member.role === 'TEMPORARY_USER' ? 'Temporary Guest' : 'Permanent Member';
            const isExpired = member.expiresAt && new Date(member.expiresAt).getTime() <= Date.now();
            const statusClass = !member.enabled ? 'danger' : isExpired ? 'warn' : 'ok';
            const statusText = !member.enabled ? 'Suspended' : isExpired ? 'Expired' : 'Active';
            const contact = [full.maskedEmail, full.maskedPhone].filter(Boolean).join(' · ');
            const creatorInfo = full.createdByUsername ? `Created by @${full.createdByUsername}` : '';
            const quotaPct = usage.quotaBytes ? Math.min(100, Math.round((usage.usedBytes / usage.quotaBytes) * 100)) : 0;
            const sharedBadges = (full.sharedItems || []).length
              ? `<small style="margin-top:4px">Shared in timeline: ${full.sharedItems.map((s) => `<span class="pill info" style="margin:2px 2px 0 0">${s.isFolder ? '📁' : '📄'} ${esc(s.displayPath || s.name)} (${esc(s.permission)})</span>`).join('')}</small>`
              : '';

            return `
            <article class="user-item">
              <div class="user-item-meta">
                <strong>${esc(member.displayName)} <span class="pill ${member.role === 'ADMIN' ? 'ok' : 'info'}" style="margin-left:4px">${esc(roleLabel)}</span></strong>
                <small>@${esc(member.username)}${contact ? ` · ${esc(contact)}` : ''}</small>
                ${creatorInfo ? `<small>${esc(creatorInfo)}</small>` : ''}
                ${member.role === 'TEMPORARY_USER' && member.expiresAt ? `<small>Timeline: <b>${esc(formatCountdown(member.expiresAt))}</b> (until ${formatDateTime(member.expiresAt)})</small>` : ''}
                ${sharedBadges}
              </div>
              <div>
                <div style="font-size:12px;font-weight:700">${usage.quotaBytes === null ? `${formatBytes(usage.usedBytes)} used (No quota limit)` : `${formatBytes(usage.usedBytes)} used / ${formatBytes(usage.quotaBytes)} quota`}</div>
                ${usage.quotaBytes !== null ? `<div class="progress-track" style="margin-top:5px"><div class="progress-fill ${quotaPct > 90 ? 'danger' : quotaPct > 75 ? 'warn' : ''}" style="width:${quotaPct}%"></div></div><small style="color:var(--muted)">${formatBytes(usage.remainingBytes)} free (${quotaPct}% used)</small>` : ''}
                ${member.role === 'FAMILY_USER' ? `<small style="display:block;color:var(--muted)">Can create temp guests: ${full.permissions?.canCreateTempUsers ? 'Yes' : 'No'}</small>` : ''}
              </div>
              <span class="pill ${statusClass}">${statusText}</span>
              <div class="user-item-actions">
                <button type="button" class="quiet-button sm" data-quota="${esc(member.id)}">Quota</button>
                ${member.role === 'FAMILY_USER' ? `<button type="button" class="quiet-button sm" data-perms="${esc(member.id)}">Permissions</button>` : ''}
                ${member.role === 'FAMILY_USER' && member.enabled ? `<button type="button" class="quiet-button sm" data-make-admin="${esc(member.id)}">Make Admin</button>` : ''}
                ${member.role === 'TEMPORARY_USER' ? `<button type="button" class="quiet-button sm" data-extend="${esc(member.id)}">Extend</button>` : ''}
                <button type="button" class="quiet-button sm" data-reset="${esc(member.id)}">Reset Password</button>
                ${member.id !== currentUser.id ? `<button type="button" class="${member.enabled ? 'danger-button' : 'secondary-button'} sm" data-toggle="${esc(member.id)}" data-enabled="${member.enabled}">${member.enabled ? 'Suspend' : 'Enable'}</button>` : ''}
              </div>
            </article>`;
          }).join('')}
        </div>
      </section>
    `;

    $('#open-add-user-btn', root).addEventListener('click', () => openCreateUserDialog(false));
    $('#allocate-equal-btn', root).addEventListener('click', async () => {
      try {
        await apiRequest('/family/storage/allocate-equal', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
        toast('Equal storage quotas allocated across active permanent members', 'ok');
        renderUsersPage();
      } catch (err) {
        toast(err.message, 'error');
      }
    });

    $$('[data-make-admin]', root).forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = fullById.get(btn.dataset.makeAdmin);
        openActionModal(
          `Promote ${target?.displayName || 'Member'} to Family Admin?`,
          `<form id="mkadmin-form">
            <p class="form-copy">Only the current Family Admin can decide who becomes the next Admin.</p>
            <label class="checkbox-inline"><input type="checkbox" name="transferOwnership" checked /> Transfer single-Admin ownership (step down my account to Permanent Family Member)</label>
            <p class="form-error" id="mka-err"></p>
            <div class="modal-actions"><button type="button" class="quiet-button" id="cancel-mka">Cancel</button><button type="submit" class="primary-button">Confirm Admin Promotion</button></div>
          </form>`,
          (body, close) => {
            $('#cancel-mka', body).addEventListener('click', close);
            $('#mkadmin-form', body).addEventListener('submit', async (e) => {
              e.preventDefault();
              const transferOwnership = new FormData(e.currentTarget).get('transferOwnership') === 'on';
              try {
                await apiRequest(`/users/${btn.dataset.makeAdmin}/make-admin`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ transferOwnership }),
                });
                close();
                toast(transferOwnership ? 'Admin ownership transferred! Please sign in again.' : `${target.displayName} is now an Administrator`, 'ok');
                if (transferOwnership) signOut(false);
                else renderUsersPage();
              } catch (err) { $('#mka-err', body).textContent = err.message; }
            });
          },
        );
      });
    });

    $$('[data-quota]', root).forEach((btn) => {
      btn.addEventListener('click', () => {
        const entry = summary.users.find((u) => u.user.id === btn.dataset.quota);
        const currentGb = entry?.usage?.quotaBytes != null ? Math.floor(entry.usage.quotaBytes / 1e9) : '';
        const availWithCurrent = summary.unallocatedBytes + (entry?.usage?.quotaBytes ?? 0);
        openActionModal(
          `Set Storage Quota — ${entry?.user.displayName || ''}`,
          `<form id="quota-form">
            <p class="form-copy">Used right now: <b>${formatBytes(entry?.usage?.usedBytes || 0)}</b> · Maximum assignable from pool: <b>${formatBytes(availWithCurrent)}</b></p>
            <label>Quota limit (GB)<input type="number" name="gb" min="0" step="1" value="${currentGb}" required /></label>
            <p class="form-error" id="q-err"></p>
            <div class="modal-actions"><button type="button" class="quiet-button" id="cancel-q">Cancel</button><button type="submit" class="primary-button">Save Quota</button></div>
          </form>`,
          (body, close) => {
            $('#cancel-q', body).addEventListener('click', close);
            $('#quota-form', body).addEventListener('submit', async (e) => {
              e.preventDefault();
              const gb = Number(new FormData(e.currentTarget).get('gb'));
              try {
                await apiRequest(`/family/storage/users/${btn.dataset.quota}/quota`, {
                  method: 'PUT',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ limitBytes: gb * 1e9 }),
                });
                close();
                toast('Quota updated', 'ok');
                renderUsersPage();
              } catch (err) {
                $('#q-err', body).textContent = err.message;
              }
            });
          },
        );
      });
    });

    $$('[data-perms]', root).forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = fullById.get(btn.dataset.perms);
        openActionModal(
          `Delegated Permissions — ${target.displayName}`,
          `<form id="dperm-form">
            <fieldset class="checkbox-group">
              <legend>Capabilities</legend>
              <label class="checkbox-inline"><input type="checkbox" name="canCreateTempUsers" ${target.permissions?.canCreateTempUsers ? 'checked' : ''} /> Can create temporary guest users</label>
              <label class="checkbox-inline"><input type="checkbox" name="canManageOwnTempUsers" ${target.permissions?.canManageOwnTempUsers !== false ? 'checked' : ''} /> Can extend/revoke own temporary users</label>
              <label class="checkbox-inline"><input type="checkbox" name="canCreateShares" ${target.permissions?.canCreateShares !== false ? 'checked' : ''} /> Can create share links</label>
            </fieldset>
            <div class="modal-actions"><button type="button" class="quiet-button" id="cancel-dp">Cancel</button><button type="submit" class="primary-button">Save</button></div>
          </form>`,
          (body, close) => {
            $('#cancel-dp', body).addEventListener('click', close);
            $('#dperm-form', body).addEventListener('submit', async (e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              await apiRequest(`/users/${target.id}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  permissions: {
                    canCreateTempUsers: fd.get('canCreateTempUsers') === 'on',
                    canManageOwnTempUsers: fd.get('canManageOwnTempUsers') === 'on',
                    canCreateShares: fd.get('canCreateShares') === 'on',
                  },
                }),
              });
              close();
              toast('Member permissions updated', 'ok');
              renderUsersPage();
            });
          },
        );
      });
    });

    $$('[data-extend]', root).forEach((btn) => btn.addEventListener('click', () => openExtendTempModal(btn.dataset.extend)));

    $$('[data-reset]', root).forEach((btn) => {
      btn.addEventListener('click', () => {
        openActionModal(
          'Admin Password Reset',
          `<form id="areset-form"><p class="form-copy">Set a temporary password (min 12 chars). Active sessions are revoked and the user must choose a new personal password on next login.</p><label>Temporary password<input type="password" name="temporaryPassword" minlength="12" required /></label><p class="form-error" id="ar-err"></p><div class="modal-actions"><button type="button" class="quiet-button" id="cancel-ar">Cancel</button><button type="submit" class="primary-button">Reset Password</button></div></form>`,
          (body, close) => {
            $('#cancel-ar', body).addEventListener('click', close);
            $('#areset-form', body).addEventListener('submit', async (e) => {
              e.preventDefault();
              try {
                await apiRequest(`/users/${btn.dataset.reset}/reset-password`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ temporaryPassword: new FormData(e.currentTarget).get('temporaryPassword') }),
                });
                close();
                toast('Temporary password set & active sessions revoked', 'ok');
              } catch (err) {
                $('#ar-err', body).textContent = err.message;
              }
            });
          },
        );
      });
    });

    $$('[data-toggle]', root).forEach((btn) => {
      btn.addEventListener('click', async () => {
        const op = btn.dataset.enabled === 'true' ? 'disable' : 'enable';
        try {
          await apiRequest(`/users/${btn.dataset.toggle}/${op}`, { method: 'POST' });
          toast(op === 'disable' ? 'Account suspended' : 'Account enabled', 'ok');
          renderUsersPage();
        } catch (err) {
          toast(err.message, 'error');
        }
      });
    });
    return;
  }

  // Delegated Permanent Family User view (can ONLY create & manage their own Temporary Guests!)
  const [managed, myUsage] = await Promise.all([
    apiRequest('/users/managed'),
    apiRequest('/family/storage/me').catch(() => null),
  ]);
  root.innerHTML = `
    <div class="view-header">
      <div>
        <h1 class="view-title">My Temporary Guest Users</h1>
        <p class="view-subtitle">Create time-limited guest accounts (24 hrs – 7 days) and choose exactly which of your folders/files to share within that timeline.</p>
      </div>
      <button type="button" class="primary-button" id="open-add-temp-btn">+ Create Temporary Guest</button>
    </div>

    ${myUsage ? `
    <section class="panel" style="margin-top:0;margin-bottom:16px">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
        <strong>My Personal Storage Usage</strong>
        <span class="pill info">${myUsage.quotaBytes !== null ? `${formatBytes(myUsage.usedBytes)} / ${formatBytes(myUsage.quotaBytes)} (${myUsage.usedPercent}%)` : `${formatBytes(myUsage.usedBytes)} used (Unlimited)`}</span>
      </div>
      ${myUsage.quotaBytes !== null ? `<div class="progress-track"><div class="progress-fill" style="width:${myUsage.usedPercent}%"></div></div><small style="color:var(--muted)">${formatBytes(myUsage.remainingBytes)} remaining in your allocated quota</small>` : ''}
    </section>` : ''}

    <section class="management-card">
      <div class="user-list">
        ${managed.length ? managed.map((guest) => {
          const expired = guest.expiresAt && new Date(guest.expiresAt).getTime() <= Date.now();
          const stClass = !guest.enabled ? 'danger' : expired ? 'warn' : 'ok';
          const stLabel = !guest.enabled ? 'Revoked' : expired ? 'Expired' : 'Active';
          const sharedBadges = (guest.sharedItems || []).length
            ? `<small style="margin-top:4px">Shared within timeline: ${guest.sharedItems.map((s) => `<span class="pill info" style="margin:2px 2px 0 0">${s.isFolder ? '📁' : '📄'} ${esc(s.displayPath || s.name)} (${esc(s.permission)})</span>`).join('')}</small>`
            : '<small>No folders selected yet — share any of your folders from Files.</small>';
          return `<article class="user-item">
            <div class="user-item-meta">
              <strong>${esc(guest.displayName)}</strong>
              <small>@${esc(guest.username)} · <b>${esc(formatCountdown(guest.expiresAt))}</b> (Expires ${formatDateTime(guest.expiresAt)})</small>
              ${sharedBadges}
            </div>
            <div><small>Created by you</small></div>
            <span class="pill ${stClass}">${stLabel}</span>
            <div class="user-item-actions">
              <button type="button" class="quiet-button sm" data-extend="${esc(guest.id)}">Extend Access</button>
              ${guest.enabled ? `<button type="button" class="danger-button sm" data-revoke-temp="${esc(guest.id)}">Revoke</button>` : ''}
            </div>
          </article>`;
        }).join('') : '<p class="empty">You have not created any temporary guest accounts yet.</p>'}
      </div>
    </section>
  `;
  $('#open-add-temp-btn', root).addEventListener('click', () => openCreateUserDialog(true));
  $$('[data-extend]', root).forEach((btn) => btn.addEventListener('click', () => openExtendTempModal(btn.dataset.extend)));
  $$('[data-revoke-temp]', root).forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        await apiRequest(`/users/${btn.dataset.revokeTemp}/revoke`, { method: 'POST' });
        toast('Temporary guest access revoked', 'ok');
        renderUsersPage();
      } catch (err) {
        toast(err.message, 'error');
      }
    });
  });
}

const selectedTempFolders = new Map();
let ownFoldersForPicker = [];

function renderSelectedTempFolderChips() {
  const wrap = $('#temp-selected-folders');
  if (!wrap) return;
  if (!selectedTempFolders.size) {
    wrap.innerHTML = '';
    return;
  }
  wrap.innerHTML = [...selectedTempFolders.entries()].map(([id, label]) => `
    <span class="folder-chip">
      <span>📁 ${esc(label)}</span>
      <button type="button" data-remove-temp-folder="${esc(id)}" aria-label="Remove ${esc(label)}">×</button>
    </span>`).join('');
  $$('[data-remove-temp-folder]', wrap).forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedTempFolders.delete(btn.dataset.removeTempFolder);
      renderSelectedTempFolderChips();
    });
  });
}

async function openCreateUserDialog(tempOnly) {
  const modal = $('#user-modal');
  const form = $('#user-form');
  form.reset();
  selectedTempFolders.clear();
  ownFoldersForPicker = [];
  renderSelectedTempFolderChips();
  $('#user-error').textContent = '';
  $('#user-modal-title').textContent = tempOnly ? 'Create Temporary Guest User' : 'Add Family Member or Temporary Guest';
  $('#user-role-wrap').hidden = tempOnly;
  $('#user-role-select').value = tempOnly ? 'TEMPORARY_USER' : 'FAMILY_USER';
  $('#temp-duration-select').value = '24';
  modal.dataset.tempOnly = tempOnly ? 'true' : 'false';

  // Populate live quota pool calculator for Admin
  const showQuota = currentUser?.role === 'ADMIN' && !tempOnly;
  $('#user-quota-wrap').hidden = !showQuota;
  if (showQuota) {
    if (!latestFamilyPool) latestFamilyPool = await apiRequest('/family/storage/summary').catch(() => null);
    updateQuotaPoolPreview();
  }

  // Populate dropdown strictly with the logged-in user's own private folders
  const selectEl = $('#temp-folder-select');
  const addBtn = $('#temp-add-folder-btn');
  const hintEl = $('#temp-folder-hint');
  selectEl.innerHTML = '<option value="">Loading your private folders...</option>';
  selectEl.disabled = true;
  addBtn.disabled = true;

  apiRequest('/folders/mine').then((folders) => {
    ownFoldersForPicker = Array.isArray(folders) ? folders : [];
    if (!ownFoldersForPicker.length) {
      selectEl.innerHTML = '<option value="">No folders yet — create a folder in Files first</option>';
      selectEl.disabled = true;
      addBtn.disabled = true;
      hintEl.textContent = 'You do not have any private folders yet. Create folders under Files to select them here.';
      return;
    }
    selectEl.disabled = false;
    addBtn.disabled = false;
    selectEl.innerHTML = `<option value="">-- Choose one of your folders --</option>${ownFoldersForPicker.map((f) => `<option value="${esc(f.id)}">📁 ${esc(f.displayPath || f.name)}</option>`).join('')}`;
    hintEl.textContent = `Showing only your ${ownFoldersForPicker.length} private folder${ownFoldersForPicker.length === 1 ? '' : 's'}. Pick a folder above (or click "+ Add Folder" to share multiple).`;
  }).catch(() => {
    selectEl.innerHTML = '<option value="">Could not load your folders</option>';
    selectEl.disabled = true;
    addBtn.disabled = true;
  });

  updateUserModalFields();
  modal.showModal();
}

function updateQuotaPoolPreview() {
  if (!latestFamilyPool) return;
  const totalBytes = latestFamilyPool.totalBytes || 0;
  const allocatedBytes = latestFamilyPool.allocatedBytes || 0;
  const unallocBytes = latestFamilyPool.unallocatedBytes || 0;
  const inputVal = $('#user-quota-gb').value.trim();
  const requestedBytes = inputVal !== '' ? Math.max(0, Number(inputVal)) * 1e9 : 0;
  const remainingAfter = unallocBytes - requestedBytes;

  $('#quota-pool-left-badge').textContent = `${formatBytes(unallocBytes)} left`;
  $('#quota-pool-summary').textContent = `Total Drive: ${formatBytes(totalBytes)} · Already Allocated: ${formatBytes(allocatedBytes)} · Left Unallocated: ${formatBytes(unallocBytes)}`;
  const preview = $('#quota-after-preview');
  if (inputVal === '') {
    preview.textContent = 'No quota limit assigned (member can use available drive space).';
    preview.style.color = 'var(--muted)';
  } else if (remainingAfter < 0) {
    preview.textContent = `Exceeds available pool by ${formatBytes(Math.abs(remainingAfter))}! Reduce quota GB.`;
    preview.style.color = 'var(--red)';
  } else {
    preview.textContent = `After adding this member (${inputVal} GB): ${formatBytes(remainingAfter)} will remain unallocated.`;
    preview.style.color = 'var(--green)';
  }
}

function updateUserModalFields() {
  const tempOnly = $('#user-modal').dataset.tempOnly === 'true';
  const role = tempOnly ? 'TEMPORARY_USER' : $('#user-role-select').value;
  const isTemp = role === 'TEMPORARY_USER';
  // Permanent users NEVER display timing/expiry; ONLY Temporary Users show duration + shared timeline picker
  $('#user-expiry-wrap').hidden = !isTemp;
  $('#user-perms-wrap').hidden = role !== 'FAMILY_USER' || tempOnly;
  $('#user-quota-wrap').hidden = currentUser?.role !== 'ADMIN' || tempOnly;
  const isCustom = $('#temp-duration-select').value === 'custom';
  $('#temp-custom-expiry-wrap').hidden = !isTemp || !isCustom;
  $('#user-expiry-input').required = isTemp && isCustom;
}

function openExtendTempModal(userId) {
  const defaultNextWeek = new Date(Date.now() + 7 * 86400_000).toISOString().slice(0, 16);
  openActionModal(
    'Extend Temporary Access',
    `<form id="ext-form">
      <label>Quick extend duration
        <select name="durationPreset" id="ext-preset">
          <option value="24">+ 24 Hours (1 Day)</option>
          <option value="48">+ 48 Hours (2 Days)</option>
          <option value="72">+ 3 Days (72 Hours)</option>
          <option value="168">+ 7 Days (1 Week)</option>
          <option value="custom">Pick custom date &amp; time...</option>
        </select>
      </label>
      <label id="ext-custom-wrap" hidden>Custom expiry date &amp; time<input type="datetime-local" name="expiresAt" value="${defaultNextWeek}" /></label>
      <p class="form-error" id="ext-err"></p>
      <div class="modal-actions"><button type="button" class="quiet-button" id="cancel-ext">Cancel</button><button type="submit" class="primary-button">Extend Access</button></div>
    </form>`,
    (body, close) => {
      $('#cancel-ext', body).addEventListener('click', close);
      $('#ext-preset', body).addEventListener('change', (e) => {
        $('#ext-custom-wrap', body).hidden = e.target.value !== 'custom';
      });
      $('#ext-form', body).addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        const preset = String(fd.get('durationPreset'));
        const payload = preset === 'custom'
          ? { expiresAt: new Date(String(fd.get('expiresAt'))).toISOString() }
          : { durationHours: Number(preset) };
        try {
          await apiRequest(`/users/${userId}/extend`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          });
          close();
          toast('Temporary access extended', 'ok');
          renderUsersPage();
        } catch (err) {
          $('#ext-err', body).textContent = err.message;
        }
      });
    },
  );
}

/* ---------------- VIEW 6: PHONE BACKUP & CONTACTS, FAMILY ALBUM, IDS VAULT, MANAGEMENT ---------------- */
async function renderManagement(kind) {
  if (kind === 'users') return renderUsersPage();
  showView('management');
  const root = $('#management-view');

  if (kind === 'guardian') {
    if (currentUser.role !== 'ADMIN') {
      root.innerHTML = '<h1 class="view-title">🛡 Device Guardian</h1><section class="management-card"><p class="empty">Device Guardian controls require Family Admin (Owner) authorization.</p></section>';
      return;
    }
    const [overview, devices, network, storageSec, eventsResp, notifs, mfaStatus, updStatus, rcStatus] = await Promise.all([
      apiRequest('/guardian/overview'),
      apiRequest('/guardian/devices'),
      apiRequest('/guardian/network'),
      apiRequest('/guardian/storage'),
      apiRequest('/guardian/events?limit=60'),
      apiRequest('/guardian/notifications?limit=60'),
      apiRequest('/auth/mfa/status').catch(() => ({ enabled: false, remainingRecoveryCodes: 0 })),
      apiRequest('/updates/status').catch(() => null),
      apiRequest('/auth/recovery-codes/status').catch(() => null),
    ]);

    const c = overview.deviceCounts;
    const daemonBadge = overview.daemon.operational ? 'ok' : overview.daemon.status === 'stale' ? 'warn' : 'danger';
    const healthBadge = overview.overallHealth === 'healthy' ? 'ok' : overview.overallHealth === 'attention' ? 'warn' : 'danger';
    let deviceFilter = 'ALL';

    const renderDeviceRows = (filter) => {
      const list = devices.filter((d) => {
        if (filter === 'ALL') return true;
        if (filter === 'TEMPORARY') return Boolean(d.expiresAt);
        return d.status === filter;
      });
      if (!list.length) return '<p class="empty">No devices in this category.</p>';
      return list.map((d) => {
        const stCls = d.status === 'APPROVED' ? 'ok' : d.status === 'PENDING' ? 'warn' : 'danger';
        return `
          <div class="management-row" style="align-items:flex-start;flex-wrap:wrap;gap:10px">
            <div class="management-row-main">
              <strong>${esc(d.deviceName)} <span class="pill ${stCls}">${esc(d.status)}</span> ${d.isTemporary ? '<span class="pill info">Temporary</span>' : ''} ${d.hasActiveSession ? `<span class="pill ok">${d.activeSessionCount} Active Session(s)</span>` : ''}</strong>
              <small>@${esc(d.username)} · Type: ${esc(d.deviceType)} · Ed25519 Fingerprint: <code>${esc(d.fingerprint.slice(0, 16))}…</code></small>
              <small>Registered: ${formatDateTime(d.registeredAt)} · Last Auth: ${d.lastAuthenticatedAt ? formatDateTime(d.lastAuthenticatedAt) : 'Never'}${d.lastIpAddress ? ` · Last IP: ${esc(d.lastIpAddress)}` : ''}${d.expiresAt ? ` · Expires: ${formatDateTime(d.expiresAt)}` : ''}</small>
              <small>Permissions: Files=${d.permissions.canAccessFiles ? '✓' : '×'} · Upload=${d.permissions.canUpload ? '✓' : '×'} · Share=${d.permissions.canShare ? '✓' : '×'} · Admin=${d.permissions.canAdmin ? '✓' : '×'}</small>
            </div>
            <div class="header-actions">
              ${d.status === 'PENDING' ? `<button type="button" class="primary-button sm" data-gd-approve="${esc(d.id)}">Approve</button><button type="button" class="danger-button sm" data-gd-reject="${esc(d.id)}">Reject</button>` : ''}
              ${d.status === 'APPROVED' || d.status === 'EXPIRED' ? `<button type="button" class="quiet-button sm" data-gd-edit="${esc(d.id)}">Edit / Expiry</button>` : ''}
              ${d.hasActiveSession ? `<button type="button" class="quiet-button sm" data-gd-term="${esc(d.id)}">Terminate Sessions</button>` : ''}
              ${d.status !== 'REVOKED' && d.status !== 'REJECTED' ? `<button type="button" class="danger-button sm" data-gd-revoke="${esc(d.id)}">Revoke</button>` : ''}
            </div>
          </div>`;
      }).join('');
    };

    root.innerHTML = `
      <div class="view-header">
        <div>
          <h1 class="view-title">🛡 Device Guardian</h1>
          <p class="view-subtitle">Deterministic, LLM-free local security agent · Cryptographic Ed25519 approved devices · Network &amp; storage protection.</p>
        </div>
        <div class="header-actions">
          <button type="button" class="secondary-button" id="gd-export-logs-btn">⬇ Export Sanitized Logs</button>
          <button type="button" class="${overview.policy.appLocked ? 'primary-button' : 'danger-button'}" id="gd-app-lock-btn">
            ${overview.policy.appLocked ? '🔓 Unlock Family Access' : '🔒 Emergency App Lock'}
          </button>
        </div>
      </div>

      ${overview.policy.appLocked ? `<section class="panel" style="margin-top:0;margin-bottom:14px;border-color:var(--red);background:rgba(220,58,82,.08)"><strong>🔒 Emergency App Lock is ACTIVE</strong><p style="margin:4px 0 0;font-size:13px">All non-owner family and guest API requests are currently blocked. Reason: ${esc(overview.policy.appLockReason || 'Enabled by Owner')}.</p></section>` : ''}

      <!-- 1. Security Overview -->
      <section class="panel" style="margin-top:0;margin-bottom:14px">
        <div class="panel-head">
          <div>
            <h2>1. Security Overview</h2>
            <p class="view-subtitle">Independent Guardian Daemon: <span class="pill ${daemonBadge}">${esc(overview.daemon.status.toUpperCase())}</span>${overview.daemon.heartbeatAgeSeconds !== null ? ` (heartbeat ${overview.daemon.heartbeatAgeSeconds}s ago)` : ''} · Audit Chain: <span class="pill ${overview.eventChain.intact ? 'ok' : 'danger'}">${overview.eventChain.intact ? `INTACT (${overview.eventChain.entryCount} chained records)` : 'TAMPER DETECTED'}</span></p>
          </div>
          <span class="pill ${healthBadge}">${esc(overview.overallHealth.toUpperCase())}</span>
        </div>
        ${overview.daemon.warning ? `<p class="info-banner" style="margin-bottom:10px">${esc(overview.daemon.warning)}</p>` : ''}
        <div class="cleanup-grid">
          <div class="cleanup-tile"><div><small>Approved Devices</small><strong>${c.approved}</strong><small>${c.temporary} temporary · Strict policy: ${overview.strictApprovedDevicePolicy ? 'ON' : 'Compatible'}</small></div></div>
          <div class="cleanup-tile"><div><small>Pending Requests</small><strong>${c.pending}</strong><small>${c.revoked} revoked · ${c.rejected} rejected</small></div></div>
          <div class="cleanup-tile"><div><small>Suspicious Attempts</small><strong>${overview.suspiciousAttemptsCount}</strong><small>${overview.activeSessionsCount} active session(s) · ${overview.unreadNotificationsCount} unread alerts</small></div></div>
        </div>
      </section>

      <!-- 2. Approved Device Management -->
      <section class="panel" style="margin-top:0;margin-bottom:14px">
        <div class="panel-head">
          <div>
            <h2>2. Device Management (Ed25519 Cryptographic Registry)</h2>
            <p class="view-subtitle">Only explicitly approved cryptographic devices receive credentials. Revoking a device invalidates all sessions &amp; refresh tokens immediately.</p>
          </div>
          <div class="header-actions" id="gd-device-tabs">
            <button type="button" class="secondary-button sm" data-gd-filter="ALL">All (${c.total})</button>
            <button type="button" class="quiet-button sm" data-gd-filter="PENDING">Pending (${c.pending})</button>
            <button type="button" class="quiet-button sm" data-gd-filter="APPROVED">Approved (${c.approved})</button>
            <button type="button" class="quiet-button sm" data-gd-filter="TEMPORARY">Temporary (${c.temporary})</button>
            <button type="button" class="quiet-button sm" data-gd-filter="REVOKED">Revoked (${c.revoked})</button>
            <button type="button" class="quiet-button sm" data-gd-filter="REJECTED">Rejected (${c.rejected})</button>
          </div>
        </div>
        <div class="management-list" id="gd-devices-list">${renderDeviceRows('ALL')}</div>
      </section>

      <!-- 3. Network & Tailscale Security -->
      <section class="panel" style="margin-top:0;margin-bottom:14px">
        <div class="panel-head">
          <div>
            <h2>3. Network &amp; Tailscale Security</h2>
            <p class="view-subtitle">Tailscale provides optional private connectivity — NEVER NAS identity or automatic trust. Local home LAN works without Tailscale.</p>
          </div>
          <span class="pill ${network.funnelEnabled ? 'danger' : 'ok'}">${network.funnelEnabled ? 'PUBLIC FUNNEL ON!' : 'Funnel Disabled (Private)'}</span>
        </div>
        ${network.hostLimitation ? `<p class="info-banner" style="margin-bottom:10px">${esc(network.hostLimitation)}</p>` : ''}
        <div class="cleanup-grid" style="margin-bottom:12px">
          <div class="cleanup-tile"><div><small>Tailscale Daemon</small><strong>${network.tailscale.connected ? 'Connected' : esc(network.tailscale.daemonStatus)}</strong><small>${network.tailscale.registeredPeersCount} tailnet peer(s) · Tailscale SSH: ${network.tailscale.tailscaleSshEnabled ? 'ON' : 'OFF'}</small></div></div>
          <div class="cleanup-tile"><div><small>Firewall (UFW)</small><strong>${esc(network.firewall.status)}</strong><small>Public exposure: ${esc(network.publicExposureStatus)}</small></div></div>
          <div class="cleanup-tile"><div><small>Listening Ports</small><strong>${network.listeningPorts.length}</strong><small>LAN IPs: ${esc(network.lanIps.join(', ') || '127.0.0.1')}</small></div></div>
        </div>
        <div class="management-list">
          ${network.exposureMatrix.map((row) => `
            <div class="management-row">
              <div class="management-row-main">
                <strong>${esc(row.service)} (Port ${row.port})</strong>
                <small><b>LAN:</b> ${esc(row.lan)} · <b>Tailnet:</b> ${esc(row.tailnet)} · <b>Public:</b> ${esc(row.publicInternet)}</small>
              </div>
            </div>`).join('')}
        </div>
        <small style="display:block;margin-top:10px;color:var(--muted)">${esc(network.architectureNote)}</small>
      </section>

      <!-- 4. External SSD / HDD Storage Security -->
      <section class="panel" style="margin-top:0;margin-bottom:14px">
        <div class="panel-head">
          <div>
            <h2>4. External SSD / HDD Storage Security</h2>
            <p class="view-subtitle">Mount status, at-rest encryption status, SMART wear detection &amp; USB-bridge transparency.</p>
          </div>
          <div class="header-actions">
            <button type="button" class="secondary-button sm" id="gd-remount-hdd-btn">🔌 Detect &amp; Remount HDD / SSD</button>
            <span class="pill ${storageSec.overallStatus === 'healthy' ? 'ok' : 'warn'}">${esc(storageSec.overallStatus.toUpperCase())}</span>
          </div>
        </div>
        <div class="cleanup-grid" style="margin-bottom:10px">
          <div class="cleanup-tile"><div><small>Mount Status</small><strong>${storageSec.mounted ? (storageSec.mountReadOnly ? 'READ-ONLY!' : 'Mounted & Ready') : 'Disconnected'}</strong><small>${esc(storageSec.dataRoot)}</small></div></div>
          <div class="cleanup-tile"><div><small>At-Rest Encryption</small><strong>${storageSec.encrypted ? 'Protected' : 'Needs Encryption'}</strong><small>${esc(storageSec.encryptionMode)}</small></div></div>
          <div class="cleanup-tile"><div><small>SMART Monitored Drives</small><strong>${storageSec.smartDrives.length}</strong><small>${storageSec.warnings.length} active storage warning(s)</small></div></div>
        </div>
        ${storageSec.smartDrives.length ? `<div class="management-list">${storageSec.smartDrives.map((d) => `
          <div class="management-row">
            <div class="management-row-main">
              <strong>${esc(d.model)} (${esc(d.device)}) <span class="pill ${d.smartStatus === 'PASSED' ? 'ok' : d.smartStatus === 'UNAVAILABLE' ? 'info' : 'danger'}">${esc(d.smartStatus)}</span></strong>
              <small>${d.temperatureC !== null ? `Temp: ${d.temperatureC}°C · ` : ''}${d.reallocatedSectors !== null ? `Reallocated sectors: ${d.reallocatedSectors} · ` : ''}Transport: ${esc(d.transport || 'unknown')}</small>
              ${d.smartBridgeLimitation ? `<small style="color:var(--muted)">ℹ ${esc(d.smartBridgeLimitation)}</small>` : ''}
              ${d.warningMessage ? `<small style="color:var(--red)">⚠ ${esc(d.warningMessage)}</small>` : ''}
            </div>
          </div>`).join('')}</div>` : ''}
        <small style="display:block;margin-top:8px;color:var(--muted)">${esc(storageSec.powerLossNote)}</small>
      </section>

      <!-- 5. Owner Recovery Codes, MFA (TOTP) & Signed Software Updates -->
      <section class="panel" style="margin-top:0;margin-bottom:14px">
        <div class="panel-head">
          <h2>5. Owner Offline Recovery Codes, MFA &amp; Signed Updates</h2>
        </div>
        <div class="management-list">
          ${rcStatus ? `
          <div class="management-row">
            <div class="management-row-main">
              <strong>🔑 Owner Offline Emergency Recovery Codes <span class="pill ${rcStatus.remainingCount <= 1 ? 'danger' : rcStatus.remainingCount === 2 ? 'warn' : 'ok'}">${rcStatus.initialized ? `${rcStatus.remainingCount} / ${rcStatus.totalIssued} Remaining` : 'Not Generated Yet'}</span></strong>
              <small>Static single-use codes (do NOT rotate) for 100% offline Family Admin password recovery — zero SMS or email charges. ${rcStatus.usedCount ? `Used ${rcStatus.usedCount} of ${rcStatus.totalIssued}.` : ''} ${rcStatus.remainingCount === 2 ? '⚠ Reminder: Only 2 codes left — regenerate soon!' : rcStatus.remainingCount <= 1 && rcStatus.initialized ? '🚨 Mandatory regeneration required!' : ''}</small>
            </div>
            <button type="button" class="${rcStatus.remainingCount <= 2 ? 'primary-button' : 'secondary-button'} sm" id="gd-regen-rc-btn">🔄 Regenerate 8 New Codes</button>
          </div>` : ''}
          <div class="management-row">
            <div class="management-row-main">
              <strong>🔐 Owner Two-Factor Authentication (TOTP Authenticator) <span class="pill ${mfaStatus.enabled ? 'ok' : 'warn'}">${mfaStatus.enabled ? 'ENABLED' : 'NOT ENABLED'}</span></strong>
              <small>${mfaStatus.enabled ? `Active since ${formatDateTime(mfaStatus.enabledAt)} · ${mfaStatus.remainingRecoveryCodes} single-use recovery code(s) remaining.` : 'Protect your Owner account with Google Authenticator, Apple Passwords, or Authy (100% offline RFC 6238 TOTP).'}</small>
            </div>
            <button type="button" class="${mfaStatus.enabled ? 'danger-button' : 'primary-button'} sm" id="gd-mfa-btn">${mfaStatus.enabled ? 'Disable MFA' : 'Setup & Enable MFA'}</button>
          </div>
          ${updStatus ? `
          <div class="management-row">
            <div class="management-row-main">
              <strong>📦 Cryptographically Signed Updates (Ed25519) — Current v${esc(updStatus.currentVersion)}</strong>
              <small>Host: ${esc(updStatus.hostPlatform)}/${esc(updStatus.hostArch)} · Publisher Key: ${updStatus.signingKeyConfigured ? `Pinned (${esc(updStatus.signerFingerprint.slice(0, 14))}…)` : 'Not configured (unverified updates blocked)'} · Owner Approval Required: ${updStatus.requireOwnerApproval ? 'Yes' : 'No'}</small>
              <small style="color:var(--muted)">ℹ ${esc(updStatus.securityTrustDisclaimer)}</small>
            </div>
            <button type="button" class="quiet-button sm" id="gd-upd-policy-btn">${updStatus.requireOwnerApproval ? 'Approval: Required ✓' : 'Require Owner Approval'}</button>
          </div>` : ''}
        </div>
        ${updStatus?.history?.length ? `<div class="management-list" style="margin-top:8px">${updStatus.history.slice(0, 6).map((u) => `
          <div class="management-row">
            <div class="management-row-main">
              <strong>v${esc(u.version)} <span class="pill ${u.status === 'APPLIED' ? 'ok' : u.status === 'ROLLED_BACK' ? 'warn' : 'info'}">${esc(u.status)}</span></strong>
              <small>${esc(u.detail)}</small>
            </div>
            ${u.status === 'APPLIED' ? `<button type="button" class="quiet-button sm" data-gd-rollback="${esc(u.id)}">Rollback to v${esc(u.previousVersion)}</button>` : ''}
          </div>`).join('')}</div>` : ''}
      </section>

      <!-- 6. Offline Security Notifications & Chained Audit Events -->
      <section class="panel" style="margin-top:0">
        <div class="panel-head">
          <div>
            <h2>6. Security Notifications &amp; Chained Event History</h2>
            <p class="view-subtitle">Stored locally and queued offline during internet outages. Zero credentials or customer files are ever logged.</p>
          </div>
          <div class="header-actions">
            ${notifs.some((n) => !n.acknowledged) ? '<button type="button" class="secondary-button sm" id="gd-ack-all-btn">✓ Mark All Read</button>' : ''}
            ${notifs.some((n) => n.acknowledged) ? '<button type="button" class="quiet-button sm" id="gd-clear-read-btn">Clear Read</button>' : ''}
            ${notifs.length ? '<button type="button" class="danger-button sm" id="gd-clear-all-btn">Clear All</button>' : ''}
          </div>
        </div>
        <div style="display:grid;gap:8px;margin-bottom:14px">
          ${notifs.length ? notifs.slice(0, 25).map((n) => {
            const sev = ['critical', 'high', 'warning'].includes(n.severity) ? n.severity : 'info';
            return `
            <article class="notif-card sev-${sev} ${n.acknowledged ? 'is-read' : 'unread'}">
              <span class="notif-ico-badge">${notifSeverityIcon(sev)}</span>
              <div class="notif-body">
                <div class="notif-title-row">
                  ${!n.acknowledged ? '<span class="notif-unread-dot"></span>' : ''}
                  <strong>${esc(n.eventType)}</strong>
                  <span class="notif-sev-tag">${esc(sev)}</span>
                  ${n.acknowledged ? '<span class="pill info" style="font-size:10px;padding:1px 7px">Read</span>' : ''}
                </div>
                <p>${esc(n.detail)}</p>
                <div class="notif-meta-row">
                  <span><b>Action:</b> ${esc(n.actionTaken)}</span>
                  <span>· <b>Next:</b> ${esc(n.recommendedResponse)}</span>
                </div>
                <div class="notif-meta-row" style="margin-top:3px">
                  <span>${esc(formatRelativeTime(n.timestamp))} (${formatDateTime(n.timestamp)})</span>
                  ${n.sourceAddress ? `<span>· Source: ${esc(n.sourceAddress)}</span>` : ''}
                  ${n.deviceId ? `<span>· Device: ${esc(n.deviceId.slice(0, 12))}</span>` : ''}
                </div>
              </div>
              <div class="notif-card-actions">
                ${!n.acknowledged ? `<button type="button" class="notif-act-btn" data-gd-ack="${esc(n.id)}" title="Mark as read / acknowledge">✓</button>` : ''}
                <button type="button" class="notif-act-btn del" data-gd-del-notif="${esc(n.id)}" title="Remove notification">×</button>
              </div>
            </article>`;
          }).join('') : `<div class="notif-empty"><span class="notif-empty-ico">✨</span><strong>All clear</strong><small>No active Device Guardian security notifications.</small></div>`}
        </div>
        <details>
          <summary style="cursor:pointer;font-weight:700;font-size:13px">View SHA-256 Hash-Chained Event Log (${eventsResp.events.length} recent entries)</summary>
          <div class="management-list" style="margin-top:10px">
            ${eventsResp.events.slice(0, 30).map((ev) => `
              <div class="management-row">
                <div class="management-row-main">
                  <strong>#${ev.seq} ${esc(ev.eventType)} <span class="pill ${ev.severity === 'critical' || ev.severity === 'high' ? 'danger' : ev.severity === 'warning' ? 'warn' : 'info'}">${esc(ev.severity)}</span></strong>
                  <small>${esc(ev.detail)}</small>
                  <small>${formatDateTime(ev.timestamp)} · Hash: <code>${esc(ev.entryHash.slice(0, 16))}…</code></small>
                </div>
              </div>`).join('')}
          </div>
        </details>
      </section>
    `;

    const bindDeviceButtons = () => {
      $$('[data-gd-approve]', root).forEach((btn) => {
        btn.addEventListener('click', () => {
          const target = devices.find((x) => x.id === btn.dataset.gdApprove);
          openActionModal(
            `Approve Device: ${target?.deviceName || 'Device'}`,
            `<form id="gd-app-form">
              <p class="form-copy">Grant explicit access to <strong>${esc(target?.deviceName || '')}</strong> (@${esc(target?.username || '')}).</p>
              <label class="checkbox-inline"><input type="checkbox" name="canAccessFiles" checked /> Can access &amp; view files</label>
              <label class="checkbox-inline"><input type="checkbox" name="canUpload" checked /> Can upload &amp; modify files</label>
              <label class="checkbox-inline"><input type="checkbox" name="canShare" checked /> Can create share links</label>
              <label class="checkbox-inline"><input type="checkbox" name="canAdmin" /> Can perform Admin actions (Owner devices only)</label>
              <label>Temporary authorization duration (hours — leave blank for permanent)
                <input type="number" name="durationHours" min="1" max="8760" placeholder="Optional e.g. 24 or 168" />
              </label>
              <p class="form-error" id="gda-err"></p>
              <div class="modal-actions"><button type="button" class="quiet-button" id="cancel-gda">Cancel</button><button type="submit" class="primary-button">Confirm Approve</button></div>
            </form>`,
            (body, close) => {
              $('#cancel-gda', body).addEventListener('click', close);
              $('#gd-app-form', body).addEventListener('submit', async (e) => {
                e.preventDefault();
                const fd = new FormData(e.currentTarget);
                const hrs = String(fd.get('durationHours') || '').trim();
                try {
                  await apiRequest(`/guardian/devices/${btn.dataset.gdApprove}/approve`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      permissions: {
                        canAccessFiles: fd.get('canAccessFiles') === 'on',
                        canUpload: fd.get('canUpload') === 'on',
                        canShare: fd.get('canShare') === 'on',
                        canAdmin: fd.get('canAdmin') === 'on',
                      },
                      ...(hrs ? { durationHours: Number(hrs) } : {}),
                    }),
                  });
                  close();
                  toast('Device approved!', 'ok');
                  renderManagement('guardian');
                } catch (err) { $('#gda-err', body).textContent = err.message; }
              });
            },
          );
        });
      });

      $$('[data-gd-reject]', root).forEach((btn) => {
        btn.addEventListener('click', async () => {
          if (!confirm('Reject this device pairing request? It will remain permanently blocked.')) return;
          try {
            await apiRequest(`/guardian/devices/${btn.dataset.gdReject}/reject`, { method: 'POST' });
            toast('Device rejected', 'ok');
            renderManagement('guardian');
          } catch (err) { toast(err.message, 'error'); }
        });
      });

      $$('[data-gd-revoke]', root).forEach((btn) => {
        btn.addEventListener('click', async () => {
          if (!confirm('Revoke this device immediately? All active sessions and refresh tokens for this device will stop working right away.')) return;
          try {
            await apiRequest(`/guardian/devices/${btn.dataset.gdRevoke}/revoke`, { method: 'POST' });
            toast('Device revoked & sessions invalidated immediately', 'ok');
            renderManagement('guardian');
          } catch (err) { toast(err.message, 'error'); }
        });
      });

      $$('[data-gd-term]', root).forEach((btn) => {
        btn.addEventListener('click', async () => {
          try {
            await apiRequest(`/guardian/devices/${btn.dataset.gdTerm}/terminate-sessions`, { method: 'POST' });
            toast('Device sessions terminated', 'ok');
            renderManagement('guardian');
          } catch (err) { toast(err.message, 'error'); }
        });
      });

      $$('[data-gd-edit]', root).forEach((btn) => {
        btn.addEventListener('click', () => {
          const d = devices.find((x) => x.id === btn.dataset.gdEdit);
          if (!d) return;
          openActionModal(
            `Edit Device: ${d.deviceName}`,
            `<form id="gd-ed-form">
              <label>Device name<input name="deviceName" value="${esc(d.deviceName)}" required /></label>
              <label class="checkbox-inline"><input type="checkbox" name="canAccessFiles" ${d.permissions.canAccessFiles ? 'checked' : ''} /> Can access files</label>
              <label class="checkbox-inline"><input type="checkbox" name="canUpload" ${d.permissions.canUpload ? 'checked' : ''} /> Can upload files</label>
              <label class="checkbox-inline"><input type="checkbox" name="canShare" ${d.permissions.canShare ? 'checked' : ''} /> Can share files</label>
              <label class="checkbox-inline"><input type="checkbox" name="canAdmin" ${d.permissions.canAdmin ? 'checked' : ''} /> Can perform Admin actions</label>
              <label>Set/extend temporary access (hours from now — blank keeps current)<input type="number" name="durationHours" min="1" max="8760" /></label>
              <p class="form-error" id="gde-err"></p>
              <div class="modal-actions"><button type="button" class="quiet-button" id="cancel-gde">Cancel</button><button type="submit" class="primary-button">Save Changes</button></div>
            </form>`,
            (body, close) => {
              $('#cancel-gde', body).addEventListener('click', close);
              $('#gd-ed-form', body).addEventListener('submit', async (e) => {
                e.preventDefault();
                const fd = new FormData(e.currentTarget);
                const hrs = String(fd.get('durationHours') || '').trim();
                try {
                  await apiRequest(`/guardian/devices/${d.id}`, {
                    method: 'PATCH',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      deviceName: String(fd.get('deviceName')).trim(),
                      permissions: {
                        canAccessFiles: fd.get('canAccessFiles') === 'on',
                        canUpload: fd.get('canUpload') === 'on',
                        canShare: fd.get('canShare') === 'on',
                        canAdmin: fd.get('canAdmin') === 'on',
                      },
                      ...(hrs ? { durationHours: Number(hrs) } : {}),
                    }),
                  });
                  close();
                  toast('Device updated', 'ok');
                  renderManagement('guardian');
                } catch (err) { $('#gde-err', body).textContent = err.message; }
              });
            },
          );
        });
      });
    };

    bindDeviceButtons();
    $$('[data-gd-filter]', root).forEach((btn) => {
      btn.addEventListener('click', () => {
        deviceFilter = btn.dataset.gdFilter;
        $$('[data-gd-filter]', root).forEach((b) => {
          b.className = b.dataset.gdFilter === deviceFilter ? 'secondary-button sm' : 'quiet-button sm';
        });
        $('#gd-devices-list', root).innerHTML = renderDeviceRows(deviceFilter);
        bindDeviceButtons();
      });
    });

    $('#gd-remount-hdd-btn', root)?.addEventListener('click', () => void triggerExternalDriveRemount(true, 'guardian'));

    $('#gd-app-lock-btn', root)?.addEventListener('click', async () => {
      const nextLock = !overview.policy.appLocked;
      if (nextLock && !confirm('Enable Emergency App Lock? All non-owner family & guest requests will be blocked immediately while your Owner access stays active.')) return;
      try {
        await apiRequest('/guardian/app-lock', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ locked: nextLock }),
        });
        toast(nextLock ? 'Emergency App Lock enabled' : 'Application unlocked', 'ok');
        renderManagement('guardian');
      } catch (err) { toast(err.message, 'error'); }
    });

    $('#gd-export-logs-btn', root)?.addEventListener('click', async () => {
      try {
        const res = await fetch(`${API}/guardian/export-logs`, { headers: { Authorization: `Bearer ${token}` } });
        const name = await downloadBlobResponse(res, 'mynas-security-logs.json');
        toast(`Exported sanitized security logs (${name})`, 'ok');
      } catch (err) { toast(err.message, 'error'); }
    });

    $$('[data-gd-ack]', root).forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await apiRequest(`/guardian/notifications/${btn.dataset.gdAck}/ack`, { method: 'POST' });
          renderManagement('guardian');
        } catch (err) { toast(err.message, 'error'); }
      });
    });
    $('#gd-ack-all-btn', root)?.addEventListener('click', async () => {
      try {
        await apiRequest('/guardian/notifications/ack-all', { method: 'POST' });
        toast('All notifications marked read', 'ok');
        renderManagement('guardian');
      } catch (err) { toast(err.message, 'error'); }
    });
    $$('[data-gd-del-notif]', root).forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await apiRequest(`/guardian/notifications/${encodeURIComponent(btn.dataset.gdDelNotif)}`, { method: 'DELETE' });
          toast('Notification removed', 'ok');
          renderManagement('guardian');
        } catch (err) { toast(err.message, 'error'); }
      });
    });
    $('#gd-clear-read-btn', root)?.addEventListener('click', async () => {
      try {
        const res = await apiRequest('/guardian/notifications/clear', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mode: 'read' }),
        });
        toast(`Cleared ${res.removedCount} read notification(s)`, 'ok');
        renderManagement('guardian');
      } catch (err) { toast(err.message, 'error'); }
    });
    $('#gd-clear-all-btn', root)?.addEventListener('click', async () => {
      try {
        const res = await apiRequest('/guardian/notifications/clear', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mode: 'all' }),
        });
        toast(`Cleared ${res.removedCount} notification(s)`, 'ok');
        renderManagement('guardian');
      } catch (err) { toast(err.message, 'error'); }
    });

    $('#gd-regen-rc-btn', root)?.addEventListener('click', () => {
      void regenerateAndShowRecoveryCodes('manual');
    });

    $('#gd-mfa-btn', root)?.addEventListener('click', async () => {
      if (mfaStatus.enabled) {
        openActionModal(
          'Disable Owner Two-Factor Authentication (MFA)',
          `<form id="mfa-dis-form">
            <label>Current account password<input type="password" name="currentPassword" required /></label>
            <label>Current 6-digit Authenticator code (or recovery code)<input name="code" required /></label>
            <p class="form-error" id="mfad-err"></p>
            <div class="modal-actions"><button type="button" class="quiet-button" id="cancel-mfad">Cancel</button><button type="submit" class="danger-button">Disable MFA</button></div>
          </form>`,
          (body, close) => {
            $('#cancel-mfad', body).addEventListener('click', close);
            $('#mfa-dis-form', body).addEventListener('submit', async (e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              try {
                await apiRequest('/auth/mfa/disable', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ currentPassword: String(fd.get('currentPassword')), code: String(fd.get('code')).trim() }),
                });
                close();
                toast('Owner MFA disabled', 'ok');
                renderManagement('guardian');
              } catch (err) { $('#mfad-err', body).textContent = err.message; }
            });
          },
        );
      } else {
        try {
          const setup = await apiRequest('/auth/mfa/setup', { method: 'POST' });
          openActionModal(
            'Setup Owner TOTP Authenticator (MFA)',
            `<form id="mfa-en-form">
              <p class="form-copy">1. Add this Base32 secret in Google Authenticator, Apple Passwords, or Authy:<br/><code style="user-select:all;font-size:14px">${esc(setup.secretBase32)}</code></p>
              <p class="form-copy">2. Save these 8 single-use recovery codes offline in a safe place:<br/><code style="display:block;white-space:pre-wrap;margin-top:4px">${esc(setup.recoveryCodes.join('   '))}</code></p>
              <label>3. Enter the 6-digit code shown in your Authenticator app<input name="code" inputmode="numeric" maxlength="6" pattern="[0-9]{6}" required /></label>
              <p class="form-error" id="mfae-err"></p>
              <div class="modal-actions"><button type="button" class="quiet-button" id="cancel-mfae">Cancel</button><button type="submit" class="primary-button">Verify &amp; Enable MFA</button></div>
            </form>`,
            (body, close) => {
              $('#cancel-mfae', body).addEventListener('click', close);
              $('#mfa-en-form', body).addEventListener('submit', async (e) => {
                e.preventDefault();
                try {
                  await apiRequest('/auth/mfa/enable', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ code: String(new FormData(e.currentTarget).get('code')).trim() }),
                  });
                  close();
                  toast('Owner TOTP MFA is now ENABLED!', 'ok');
                  renderManagement('guardian');
                } catch (err) { $('#mfae-err', body).textContent = err.message; }
              });
            },
          );
        } catch (err) { toast(err.message, 'error'); }
      }
    });

    $('#gd-upd-policy-btn', root)?.addEventListener('click', async () => {
      try {
        await apiRequest('/updates/policy', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ requireOwnerApproval: !updStatus.requireOwnerApproval }),
        });
        toast('Update approval policy updated', 'ok');
        renderManagement('guardian');
      } catch (err) { toast(err.message, 'error'); }
    });

    $$('[data-gd-rollback]', root).forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!confirm('Roll back this software update to its previous pre-upgrade snapshot?')) return;
        try {
          await apiRequest(`/updates/${btn.dataset.gdRollback}/rollback`, { method: 'POST' });
          toast('Rolled back software update cleanly', 'ok');
          renderManagement('guardian');
        } catch (err) { toast(err.message, 'error'); }
      });
    });
    return;
  }

  if (kind === 'family-album') {
    if (currentUser.role === 'TEMPORARY_USER') {
      root.innerHTML = '<h1 class="view-title">Family Shared Album</h1><section class="management-card"><p class="empty">The Family Shared Album is available only to permanent family members.</p></section>';
      return;
    }
    const items = await apiRequest('/family-album').catch(() => []);
    familyAlbumCache = items;
    root.innerHTML = `
      <div class="view-header">
        <div>
          <h1 class="view-title">🏠 Family Shared Album</h1>
          <p class="view-subtitle">Opt-in shared moments contributed by permanent family members. Your personal folders stay 100% private — only items you explicitly add appear here.</p>
        </div>
        <div class="header-actions">
          ${items.length > 1 ? '<button type="button" class="secondary-button" id="fa-slideshow-btn">▶ Play TV Slideshow</button>' : ''}
          <button type="button" class="primary-button" id="fa-add-photo-btn">+ Add from My Library</button>
        </div>
      </div>
      <section class="panel" id="fa-grid-wrap"></section>
    `;

    const gridWrap = $('#fa-grid-wrap', root);
    if (!items.length) {
      gridWrap.innerHTML = `
        <div class="gp-empty-hero">
          <div style="font-size:44px">🏠</div>
          <h3>Start Your Family Shared Album</h3>
          <p>Share birthday photos, festivals, and family trips with everyone at home while keeping personal files strictly private.</p>
          <button type="button" class="primary-button" id="fa-empty-add-btn">+ Share Your First Photo or Video</button>
        </div>`;
    } else {
      const grid = document.createElement('div');
      grid.className = 'gp-grid';
      for (const item of items) {
        const tile = document.createElement('article');
        tile.className = 'gp-tile';
        tile.title = `${item.name} · Shared by ${item.sharedByName}`;

        const mediaBox = document.createElement('div');
        mediaBox.className = 'gp-tile-media';
        loadThumbInto(item, mediaBox);
        tile.append(mediaBox);

        if (item.type === 'video') {
          const vb = document.createElement('span');
          vb.className = 'gp-video-badge';
          vb.textContent = '▶ Video';
          tile.append(vb);
        }

        if (item.ownerId === currentUser.id || currentUser.role === 'ADMIN') {
          const rmBtn = document.createElement('button');
          rmBtn.type = 'button';
          rmBtn.className = 'gp-tile-more';
          rmBtn.title = 'Remove from Family Album (keeps original in your library)';
          rmBtn.textContent = '×';
          if (item.type === 'video') rmBtn.style.top = '34px';
          rmBtn.addEventListener('click', async (e) => {
            e.stopPropagation();
            try {
              await apiRequest(`/family-album/${item.id}`, { method: 'DELETE' });
              toast(`Removed "${item.name}" from Family Album (original file kept safe)`, 'ok');
              renderManagement('family-album');
            } catch (err) { toast(err.message, 'error'); }
          });
          tile.append(rmBtn);
        }

        const cap = document.createElement('div');
        cap.className = 'gp-tile-fade';
        cap.style.opacity = '1';
        cap.textContent = `${item.albumCaption ? `${item.albumCaption} · ` : ''}${item.sharedByName}`;
        tile.append(cap);

        tile.addEventListener('click', () => openPreview(item, items));
        grid.append(tile);
      }
      gridWrap.replaceChildren(grid);
    }

    const openAddModal = async () => {
      const myFiles = (await apiRequest('/files').catch(() => []))
        .filter((f) => !f.isFolder && f.ownerId === currentUser.id);
      const alreadyIds = new Set(items.map((x) => x.id));
      const candidates = myFiles.filter((f) => !alreadyIds.has(f.id));
      if (!candidates.length) {
        toast('Upload a photo or video to your library first (or all your files are already shared!).', 'info');
        return;
      }
      openActionModal(
        'Add Photo or Video to Family Shared Album',
        `<form id="fa-pick-form">
          <label>Choose from your private library
            <select name="fileId" required>
              ${candidates.map((f) => `<option value="${esc(f.id)}">${esc(TYPE_ICON[f.type] || '▢')} ${esc(f.name)} (${formatBytes(f.size)})</option>`).join('')}
            </select>
          </label>
          <label>Caption (optional)
            <input name="caption" maxlength="200" placeholder="e.g. Diwali 2026 at Home" />
          </label>
          <p class="form-error" id="fa-err"></p>
          <div class="modal-actions"><button type="button" class="quiet-button" id="cancel-fa">Cancel</button><button type="submit" class="primary-button">Share to Family Album</button></div>
        </form>`,
        (body, close) => {
          $('#cancel-fa', body).addEventListener('click', close);
          $('#fa-pick-form', body).addEventListener('submit', async (e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            try {
              await apiRequest('/family-album/add', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  fileId: String(fd.get('fileId')),
                  ...(fd.get('caption') ? { caption: String(fd.get('caption')).trim() } : {}),
                }),
              });
              close();
              toast('Shared to Family Album!', 'ok');
              renderManagement('family-album');
            } catch (err) { $('#fa-err', body).textContent = err.message; }
          });
        },
      );
    };

    $('#fa-add-photo-btn', root)?.addEventListener('click', openAddModal);
    $('#fa-empty-add-btn', root)?.addEventListener('click', openAddModal);
    $('#fa-slideshow-btn', root)?.addEventListener('click', () => {
      if (items.length) openPreview(items[0], items, true);
    });
    return;
  }

  if (kind === 'ids-vault') {
    if (currentUser.role === 'TEMPORARY_USER') {
      root.innerHTML = '<h1 class="view-title">Important IDs Vault</h1><section class="management-card"><p class="empty">Private Important IDs Vault is available only to permanent family members.</p></section>';
      return;
    }
    const pinStatus = await apiRequest('/vault/pin/status').catch(() => ({ configured: false }));
    if (!pinStatus.configured) {
      root.innerHTML = `
        <div class="view-header">
          <div>
            <h1 class="view-title">🪪 Important IDs &amp; Private Documents Vault</h1>
            <p class="view-subtitle">Keep Aadhaar, Passport, PAN, Driving License, Insurance, and medical records hidden from your main photo gallery behind a personal 4–6 digit PIN.</p>
          </div>
        </div>
        <section class="pin-vault-card">
          <div style="font-size:40px">🔐</div>
          <h2 style="margin:0">Set Your 4–6 Digit Vault PIN</h2>
          <p class="form-copy">Files stored here are hidden from casual Home Gallery scrolling and protected with AES-256-GCM on your drive.</p>
          <form id="ids-pin-setup-form" style="display:grid;gap:10px">
            <input name="pin" type="password" inputmode="numeric" pattern="[0-9]{4,6}" minlength="4" maxlength="6" placeholder="••••" required autocomplete="new-password" />
            <input name="confirmPin" type="password" inputmode="numeric" pattern="[0-9]{4,6}" minlength="4" maxlength="6" placeholder="Confirm PIN" required autocomplete="new-password" />
            <p class="form-error" id="ids-pin-err"></p>
            <button type="submit" class="primary-button wide">Create PIN &amp; Open Vault</button>
          </form>
        </section>`;
      $('#ids-pin-setup-form', root).addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        const pin = String(fd.get('pin')).trim();
        if (pin !== String(fd.get('confirmPin')).trim()) {
          $('#ids-pin-err', root).textContent = 'PINs do not match.';
          return;
        }
        try {
          await apiRequest('/vault/pin/set', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ pin }),
          });
          idsVaultUnlocked = true;
          toast('Important IDs Vault PIN created!', 'ok');
          renderManagement('ids-vault');
        } catch (err) { $('#ids-pin-err', root).textContent = err.message; }
      });
      return;
    }

    if (!idsVaultUnlocked) {
      root.innerHTML = `
        <div class="view-header">
          <div>
            <h1 class="view-title">🪪 Important IDs Vault</h1>
            <p class="view-subtitle">Enter your personal 4–6 digit PIN to view Aadhaar, Passport, PAN, and sensitive documents.</p>
          </div>
        </div>
        <section class="pin-vault-card">
          <div style="font-size:40px">🔒</div>
          <h2 style="margin:0">Vault Locked</h2>
          <p class="form-copy">${pinStatus.lockedOut ? `Too many incorrect attempts. Locked until ${formatDateTime(pinStatus.lockedUntil)}. Use Forgot PIN recovery below.` : 'Enter your personal PIN to unlock your Important IDs folder (5-attempt brute-force protection active).'}</p>
          <form id="ids-pin-unlock-form" style="display:grid;gap:10px">
            <input name="pin" type="password" inputmode="numeric" pattern="[0-9]{4,6}" minlength="4" maxlength="6" placeholder="••••" required autofocus autocomplete="off" />
            <p class="form-error" id="ids-unlock-err"></p>
            <button type="submit" class="primary-button wide">🔓 Unlock Important IDs</button>
          </form>
          <button type="button" class="text-link" id="ids-forgot-pin-btn" style="margin-top:4px">Forgot PIN? Reset with Account Password or OTP</button>
        </section>`;
      $('#ids-pin-unlock-form', root).addEventListener('submit', async (e) => {
        e.preventDefault();
        $('#ids-unlock-err', root).textContent = '';
        const pin = String(new FormData(e.currentTarget).get('pin')).trim();
        try {
          await apiRequest('/vault/pin/verify', {
            method: 'POST',
            skipAuthRedirect: true,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ pin }),
          });
          idsVaultUnlocked = true;
          renderManagement('ids-vault');
        } catch (err) { $('#ids-unlock-err', root).textContent = err.message; }
      });
      $('#ids-forgot-pin-btn', root)?.addEventListener('click', () => {
        let pinResetChallengeId = null;
        openActionModal(
          'Recover Forgotten Important IDs PIN',
          `<div style="display:grid;gap:12px">
            <p class="form-copy">Your encrypted IDs remain 100% safe and untouched. Verify your identity using either your <strong>MyNAS Account Password</strong> (works offline on Home Wi-Fi) or a <strong>6-Digit Email/Phone OTP</strong>.</p>
            <form id="ids-reset-pw-form" class="modal-box">
              <strong>Method A: Reset using MyNAS Account Password</strong>
              <label>MyNAS account password<input name="accountPassword" type="password" autocomplete="current-password" required /></label>
              <label>New 4–6 digit PIN<input name="newPin" type="password" inputmode="numeric" pattern="[0-9]{4,6}" minlength="4" maxlength="6" required /></label>
              <p class="form-error" id="ids-rpw-err"></p>
              <button type="submit" class="primary-button sm">Verify Password &amp; Reset PIN</button>
            </form>
            <form id="ids-reset-otp-form" class="modal-box">
              <strong>Method B: Reset using 6-Digit Email / Phone OTP</strong>
              <button type="button" class="secondary-button sm" id="ids-send-otp-btn">Send 6-Digit Reset OTP</button>
              <div id="ids-otp-step2" hidden style="display:grid;gap:8px">
                <p class="info-banner" id="ids-otp-hint"></p>
                <label>6-digit OTP code<input name="otpCode" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" placeholder="000000" /></label>
                <label>New 4–6 digit PIN<input name="newPin" type="password" inputmode="numeric" pattern="[0-9]{4,6}" minlength="4" maxlength="6" /></label>
                <button type="submit" class="primary-button sm">Verify OTP &amp; Reset PIN</button>
              </div>
              <p class="form-error" id="ids-rotp-err"></p>
            </form>
          </div>`,
          (body, close) => {
            $('#ids-reset-pw-form', body).addEventListener('submit', async (e) => {
              e.preventDefault();
              $('#ids-rpw-err', body).textContent = '';
              const fd = new FormData(e.currentTarget);
              try {
                await apiRequest('/vault/pin/reset', {
                  method: 'POST',
                  skipAuthRedirect: true,
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    accountPassword: String(fd.get('accountPassword')),
                    newPin: String(fd.get('newPin')).trim(),
                  }),
                });
                idsVaultUnlocked = true;
                close();
                toast('Vault PIN reset & unlocked!', 'ok');
                renderManagement('ids-vault');
              } catch (err) { $('#ids-rpw-err', body).textContent = err.message; }
            });
            $('#ids-send-otp-btn', body).addEventListener('click', async () => {
              $('#ids-rotp-err', body).textContent = '';
              try {
                const res = await apiRequest('/vault/pin/reset-otp', { method: 'POST', skipAuthRedirect: true });
                pinResetChallengeId = res.challengeId;
                $('#ids-otp-step2', body).hidden = false;
                $('#ids-otp-hint', body).innerHTML = `OTP sent to <strong>${esc(res.maskedDestination)}</strong>.${res.devCode ? ` Local test code: <strong>${esc(res.devCode)}</strong>` : ''}`;
              } catch (err) { $('#ids-rotp-err', body).textContent = err.message; }
            });
            $('#ids-reset-otp-form', body).addEventListener('submit', async (e) => {
              e.preventDefault();
              $('#ids-rotp-err', body).textContent = '';
              const fd = new FormData(e.currentTarget);
              try {
                await apiRequest('/vault/pin/reset', {
                  method: 'POST',
                  skipAuthRedirect: true,
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    otpChallengeId: pinResetChallengeId,
                    otpCode: String(fd.get('otpCode')).trim(),
                    newPin: String(fd.get('newPin')).trim(),
                  }),
                });
                idsVaultUnlocked = true;
                close();
                toast('Vault PIN reset via OTP & unlocked!', 'ok');
                renderManagement('ids-vault');
              } catch (err) { $('#ids-rotp-err', body).textContent = err.message; }
            });
          },
        );
      });
      return;
    }

    const idsFolderId = await ensureNamedFolder('Important IDs');
    const idItems = await apiRequest(`/folders/${idsFolderId}/children`).catch(() => []);
    root.innerHTML = `
      <div class="view-header">
        <div>
          <h1 class="view-title">🔓 Important IDs Vault (Unlocked)</h1>
          <p class="view-subtitle">Stored privately in <code>files/${esc(currentUser.username)}/Important IDs/</code> — hidden from your main Home Gallery scroll.</p>
        </div>
        <div class="header-actions">
          <input id="ids-upload-input" type="file" multiple hidden />
          <button type="button" class="primary-button" id="ids-upload-btn">+ Upload ID / Document</button>
          <button type="button" class="quiet-button" id="ids-change-pin-btn">🔑 Change PIN</button>
          <button type="button" class="secondary-button" id="ids-lock-btn">🔒 Lock Vault</button>
        </div>
      </div>
      <section class="panel"><div class="cards-grid" id="ids-cards-grid"></div></section>
    `;
    renderFileCards($('#ids-cards-grid', root), idItems);
    $('#ids-upload-btn', root).addEventListener('click', () => $('#ids-upload-input', root).click());
    $('#ids-upload-input', root).addEventListener('change', (e) => {
      if (e.target.files?.length) uploadFileList(e.target.files, { parentId: idsFolderId });
      e.target.value = '';
    });
    $('#ids-lock-btn', root).addEventListener('click', () => {
      idsVaultUnlocked = false;
      toast('Important IDs Vault locked', 'ok');
      renderManagement('ids-vault');
    });
    $('#ids-change-pin-btn', root).addEventListener('click', () => {
      openActionModal(
        'Change Important IDs Vault PIN',
        `<form id="ch-ids-pin-form">
          <label>Current 4–6 digit PIN<input name="currentPin" type="password" inputmode="numeric" pattern="[0-9]{4,6}" minlength="4" maxlength="6" required /></label>
          <label>New 4–6 digit PIN<input name="pin" type="password" inputmode="numeric" pattern="[0-9]{4,6}" minlength="4" maxlength="6" required /></label>
          <p class="form-error" id="ch-ids-err"></p>
          <div class="modal-actions"><button type="button" class="quiet-button" id="cancel-ch-pin">Cancel</button><button type="submit" class="primary-button">Update PIN</button></div>
        </form>`,
        (body, close) => {
          $('#cancel-ch-pin', body).addEventListener('click', close);
          $('#ch-ids-pin-form', body).addEventListener('submit', async (e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            try {
              await apiRequest('/vault/pin/set', {
                method: 'POST',
                skipAuthRedirect: true,
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  currentPin: String(fd.get('currentPin')).trim(),
                  pin: String(fd.get('pin')).trim(),
                }),
              });
              close();
              toast('Vault PIN updated!', 'ok');
            } catch (err) { $('#ch-ids-err', body).textContent = err.message; }
          });
        },
      );
    });
    return;
  }

  if (kind === 'backup') {
    const [runs, readiness, contactsData] = await Promise.all([
      apiRequest('/backup-progress/runs').catch(() => []),
      apiRequest('/backup-progress/readiness').catch(() => null),
      currentUser.role !== 'TEMPORARY_USER' ? apiRequest('/contacts/list').catch(() => ({ contacts: [] })) : Promise.resolve({ contacts: [] }),
    ]);
    const backedUpContacts = contactsData?.contacts || [];

    root.innerHTML = `
      <div class="view-header">
        <div>
          <h1 class="view-title">Phone Backup, Readiness &amp; Recallable Contacts</h1>
          <p class="view-subtitle">Back up photos, videos, and phone contacts automatically to your home drive so you can switch to a new iPhone or Android anytime with total peace of mind.</p>
        </div>
      </div>

      ${readiness ? `
      <section class="readiness-shield ${readiness.ready ? '' : 'warn-shield'}" style="margin-bottom:16px">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px">
          <div>
            <h2>${readiness.ready ? '🛡 Phone Upgrade Ready ✓ (100%)' : `🛡 Phone Backup Readiness — ${readiness.scorePercent}%`}</h2>
            <p>${readiness.staleWarning
              ? '⚠ Last backup was over 48 hours ago — run a quick backup today so nothing is left behind if you change phones.'
              : readiness.ready
                ? 'Everything is safely verified on your home MyNAS drive. You can upgrade or switch phones anytime without losing a single memory or contact.'
                : 'Back up both your photos/videos and phone contacts below to reach 100% Phone Upgrade Ready status.'}</p>
          </div>
          <span class="pill" style="background:rgba(255,255,255,0.2);color:#fff;font-size:12px">₹0/month to MyNAS · No Subscription</span>
        </div>
        <div class="readiness-metrics">
          <div class="readiness-chip"><span>SHA-256 Verified Media</span><strong>${readiness.verifiedBackedUpMedia} files (${formatBytes(readiness.verifiedBackedUpBytes)})</strong></div>
          <div class="readiness-chip"><span>Recallable Contacts</span><strong>${readiness.contactsCount} saved</strong></div>
          <div class="readiness-chip"><span>Last Backup</span><strong>${readiness.lastBackupAt ? formatDateTime(readiness.lastBackupAt) : 'Not run yet'}</strong></div>
          <div class="readiness-chip"><span>Est. Cloud Storage Rent Saved</span><strong>₹${(readiness.estimatedYearlySavingsInr || 1560).toLocaleString('en-IN')}/year (₹0 to MyNAS)</strong></div>
        </div>
      </section>` : ''}

      ${currentUser.role !== 'TEMPORARY_USER' ? `
      <section class="panel" style="margin-top:0;margin-bottom:16px">
        <div class="panel-head">
          <div>
            <h2>📇 Recallable Phone Contacts Backup &amp; New-Phone Restore</h2>
            <p class="view-subtitle">Save all your phone contacts on MyNAS (${backedUpContacts.length} stored${contactsData?.updatedAt ? ` · Last updated ${formatDateTime(contactsData.updatedAt)}` : ''}). When you buy a new iPhone or Android, tap <strong>Restore to New Phone</strong> to recall every number back into your Contacts app!</p>
          </div>
          <div class="header-actions">
            <input id="contacts-vcf-input" type="file" accept=".vcf,text/vcard" hidden />
            <button type="button" class="primary-button sm" id="contacts-import-vcf-btn">📥 Import .vcf Contacts</button>
            <button type="button" class="quiet-button sm" id="contacts-add-btn">+ Add Contact</button>
            <button type="button" class="secondary-button sm" id="contacts-export-vcf-btn" ${backedUpContacts.length ? '' : 'disabled'}>📲 Restore to New Phone (.vcf)</button>
          </div>
        </div>
        <div style="display:flex;gap:10px;align-items:center;margin-bottom:10px">
          <input id="contacts-search-input" type="search" placeholder="Search backed-up contacts by name, phone, or email..." style="max-width:380px" />
          <small style="color:var(--muted)">Portable backup copy also saved to <code>files/${esc(currentUser.username)}/Phone Backups/Contacts/</code></small>
        </div>
        <div class="management-list" id="contacts-list-box" style="max-height:260px;overflow:auto"></div>
      </section>` : ''}

      <section class="management-card">
        <h2>Start New Device Photo &amp; Video Backup</h2>
        <div class="two-col">
          <label>Device label<input id="bp-device-name" value="${esc(liveBackupState.deviceName)}" /></label>
          <label>Destination folder on HDD<input id="bp-target-folder" value="${esc(liveBackupState.targetFolder)}" /></label>
        </div>
        <label class="checkbox-inline"><input type="checkbox" id="bp-skip-existing" checked /> Automatically skip files already backed up on NAS (safe resume if iPhone screen locks)</label>
        <div class="header-actions">
          <button type="button" class="primary-button" id="bp-pick-media">📱 Select iPhone / Phone Photos &amp; Videos</button>
          <button type="button" class="quiet-button" id="bp-pick-any">📁 Select Any Files</button>
          <input id="bp-media-input" type="file" accept="image/*,video/*" multiple hidden />
          <input id="bp-any-input" type="file" multiple hidden />
        </div>
      </section>

      <section class="panel" id="live-backup-progress-card"></section>

      <section class="panel">
        <div class="panel-head"><h2>Cross-Device Backup Progress History</h2><button type="button" class="quiet-button sm" id="bp-refresh-runs">↻ Refresh Status</button></div>
        <div class="management-list" id="bp-history-list">
          ${runs.length ? runs.map((r) => {
            const [cls, lbl] = formatRunStatus(r.status);
            const pct = r.totalBytes ? Math.min(100, Math.round((r.uploadedBytes / r.totalBytes) * 100)) : 100;
            return `<div class="management-row">
              <div class="management-row-main">
                <strong>${esc(r.deviceName)} → <code>${esc(r.targetFolder)}</code> <span class="pill ${cls}">${lbl} (${pct}%)</span></strong>
                <small>${r.completedFiles}/${r.totalFiles} backed up · ${r.skippedDuplicates} skipped · ${r.failedFiles} failed · ${formatBytes(r.uploadedBytes)} / ${formatBytes(r.totalBytes)}${r.currentFileName ? ` · Active: ${esc(r.currentFileName)} (${r.currentFilePercent}%)` : ''}</small>
                <small>Started ${formatDateTime(r.startedAt)}${r.finishedAt ? ` · Finished ${formatDateTime(r.finishedAt)}` : ''}</small>
              </div>
            </div>`;
          }).join('') : '<p class="empty-sm">No device backup runs recorded yet.</p>'}
        </div>
      </section>
    `;

    // Render & wire Recallable Contacts panel
    const drawContactsList = (q = '') => {
      const box = $('#contacts-list-box', root);
      if (!box) return;
      const needle = q.trim().toLowerCase();
      const visible = backedUpContacts.filter((c) => !needle
        || c.name.toLowerCase().includes(needle)
        || (c.phones || []).some((p) => p.toLowerCase().includes(needle))
        || (c.emails || []).some((em) => em.toLowerCase().includes(needle))
        || (c.organization || '').toLowerCase().includes(needle));
      if (!visible.length) {
        box.innerHTML = `<p class="empty-sm">${backedUpContacts.length ? 'No contacts match your search.' : 'No contacts backed up yet. Export a .vcf file from iPhone/Android Contacts, tap "+ Add Contact", or use 1-tap Sync in the MyNAS Mobile App!'}</p>`;
        return;
      }
      box.innerHTML = visible.slice(0, 120).map((c) => `
        <div class="management-row">
          <div class="management-row-main">
            <strong>${esc(c.name)}${c.organization ? ` <small style="display:inline;color:var(--muted)">· ${esc(c.organization)}</small>` : ''}</strong>
            <small>${[...(c.phones || []).map((p) => `📞 ${esc(p)}`), ...(c.emails || []).map((em) => `✉ ${esc(em)}`)].join(' · ') || 'No phone/email'}</small>
          </div>
          ${c.phones?.[0] ? `<a class="quiet-button sm" href="tel:${esc(c.phones[0])}" style="text-decoration:none">Call</a>` : ''}
        </div>`).join('');
    };
    drawContactsList();
    $('#contacts-search-input', root)?.addEventListener('input', (e) => drawContactsList(e.target.value));
    $('#contacts-import-vcf-btn', root)?.addEventListener('click', () => $('#contacts-vcf-input', root)?.click());
    $('#contacts-vcf-input', root)?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      try {
        const vcfContent = await file.text();
        const res = await apiRequest('/contacts/backup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            deviceName: liveBackupState.deviceName,
            vcfContent,
            mergeExisting: true,
          }),
        });
        toast(`Backed up ${res.totalContacts} recallable contact(s)!`, 'ok');
        renderManagement('backup');
      } catch (err) { toast(err.message, 'error'); }
    });
    $('#contacts-add-btn', root)?.addEventListener('click', () => {
      openActionModal(
        'Add Contact to Recallable Backup',
        `<form id="add-contact-form">
          <label>Full Name<input name="name" placeholder="e.g. Mom / Dr. Sharma" required /></label>
          <div class="two-col">
            <label>Phone Number<input name="phone" type="tel" placeholder="+919876543210" required /></label>
            <label>Email (optional)<input name="email" type="email" placeholder="name@example.com" /></label>
          </div>
          <label>Organization / Note (optional)<input name="organization" placeholder="e.g. Family / Hospital" /></label>
          <p class="form-error" id="ac-err"></p>
          <div class="modal-actions"><button type="button" class="quiet-button" id="cancel-ac">Cancel</button><button type="submit" class="primary-button">Save to Backup</button></div>
        </form>`,
        (body, close) => {
          $('#cancel-ac', body).addEventListener('click', close);
          $('#add-contact-form', body).addEventListener('submit', async (e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            try {
              const res = await apiRequest('/contacts/backup', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  deviceName: liveBackupState.deviceName,
                  mergeExisting: true,
                  contacts: [{
                    name: String(fd.get('name')).trim(),
                    phones: [String(fd.get('phone')).trim()].filter(Boolean),
                    emails: [String(fd.get('email') || '').trim()].filter(Boolean),
                    ...(fd.get('organization') ? { organization: String(fd.get('organization')).trim() } : {}),
                  }],
                }),
              });
              close();
              toast(`Saved! Total recallable contacts: ${res.totalContacts}`, 'ok');
              renderManagement('backup');
            } catch (err) { $('#ac-err', body).textContent = err.message; }
          });
        },
      );
    });
    $('#contacts-export-vcf-btn', root)?.addEventListener('click', async () => {
      try {
        const res = await fetch(`${API}/contacts/export.vcf`, { headers: { Authorization: `Bearer ${token}` } });
        const filename = await downloadBlobResponse(res, 'MyNAS-Contacts.vcf');
        toast(`Downloaded ${filename} — tap it on your new iPhone or Android to import all contacts!`, 'ok');
      } catch (err) { toast(err.message, 'error'); }
    });

    refreshLiveBackupDom();
    const kickOff = (filesSelected) => {
      const deviceName = $('#bp-device-name', root).value.trim() || liveBackupState.deviceName;
      const targetFolderName = $('#bp-target-folder', root).value.trim() || 'iPhone Backup';
      const skipExisting = $('#bp-skip-existing', root).checked;
      uploadFileList(filesSelected, { managedBackup: true, deviceName, targetFolderName, skipExisting });
    };
    $('#bp-pick-media', root).addEventListener('click', () => $('#bp-media-input', root).click());
    $('#bp-pick-any', root).addEventListener('click', () => $('#bp-any-input', root).click());
    $('#bp-media-input', root).addEventListener('change', (e) => { kickOff(e.target.files); e.target.value = ''; });
    $('#bp-any-input', root).addEventListener('change', (e) => { kickOff(e.target.files); e.target.value = ''; });
    $('#bp-refresh-runs', root).addEventListener('click', () => renderManagement('backup'));

    // Auto-poll cross-device runs if another device (e.g. iPhone) is currently backing up
    if (backupPollTimer) clearInterval(backupPollTimer);
    if (runs.some((r) => r.status === 'in_progress' || r.status === 'paused') && !liveBackupState.running) {
      backupPollTimer = setInterval(() => {
        if (currentPage() === 'backup') renderManagement('backup');
        else { clearInterval(backupPollTimer); backupPollTimer = null; }
      }, 3500);
    }
    return;
  }

  if (kind === 'share-links') {
    const shares = await apiRequest('/shares');
    root.innerHTML = `
      <div class="view-header"><div><h1 class="view-title">Share Links</h1><p class="view-subtitle">Public tokenized share links you have created.</p></div></div>
      <section class="management-card">
        <div class="management-list">
          ${shares.length ? shares.map((s) => `
            <div class="management-row">
              <div class="management-row-main">
                <strong>${esc(s.fileName)} <span class="pill ${s.active ? 'ok' : 'muted'}">${s.active ? 'Active' : s.revokedAt ? 'Revoked' : 'Expired'}</span></strong>
                <small>Permission: ${esc(s.permission)} · Created ${formatDateTime(s.createdAt)}${s.expiresAt ? ` · Expires ${formatDateTime(s.expiresAt)}` : ' · No expiry'}</small>
              </div>
              ${s.active ? `<button type="button" class="danger-button sm" data-revoke-share="${esc(s.fileId)}|${esc(s.id)}">Revoke Link</button>` : ''}
            </div>`).join('') : '<p class="empty">No share links created yet. Open any file’s Actions menu to generate a secure link.</p>'}
        </div>
      </section>
    `;
    $$('[data-revoke-share]', root).forEach((btn) => {
      btn.addEventListener('click', async () => {
        const [fileId, shareId] = btn.dataset.revokeShare.split('|');
        try {
          await apiRequest(`/files/${fileId}/shares/${shareId}`, { method: 'DELETE' });
          toast('Share link revoked', 'ok');
          renderManagement('share-links');
        } catch (err) {
          toast(err.message, 'error');
        }
      });
    });
    return;
  }

  if (kind === 'audit') {
    const events = await apiRequest('/audit');
    root.innerHTML = `
      <div class="view-header">
        <div><h1 class="view-title">Audit Logs</h1><p class="view-subtitle">${events.length} recorded authentication, file, sharing, and recovery events.</p></div>
        <input id="audit-filter" class="quiet-button" placeholder="Filter events..." style="min-width:220px;text-align:left" />
      </div>
      <section class="management-card"><div class="management-list" id="audit-list"></div></section>
    `;
    const drawAudit = (filter = '') => {
      const f = filter.trim().toLowerCase();
      const visible = events.filter((e) => !f || JSON.stringify(e).toLowerCase().includes(f)).slice(0, 150);
      $('#audit-list', root).innerHTML = visible.length
        ? visible.map((e) => `<div class="management-row"><div class="management-row-main"><strong>${esc(e.event)}</strong><small>Actor: ${esc(e.userId || e.subject || 'system')} · Target: ${esc(e.name || e.result || e.fileId || '—')}${e.ipAddress ? ` · IP: ${esc(e.ipAddress)}` : ''}</small></div><small style="color:var(--muted)">${formatDateTime(e.at)}</small></div>`).join('')
        : '<p class="empty">No matching audit events.</p>';
    };
    drawAudit();
    $('#audit-filter', root).addEventListener('input', (e) => drawAudit(e.target.value));
    return;
  }

  if (kind === 'security') {
    const [summary, agentStatus, sessions, devices] = await Promise.all([
      apiRequest('/security/summary'),
      apiRequest('/security/agent/status').catch(() => null),
      apiRequest('/auth/sessions/all').catch(() => []),
      apiRequest('/auth/devices').catch(() => []),
    ]);
    const sevClass = (s) => (s === 'critical' ? 'danger' : s === 'high' ? 'danger' : s === 'warning' ? 'warn' : 'info');
    root.innerHTML = `
      <div class="view-header">
        <div>
          <h1 class="view-title">Security &amp; Automated Monitoring Agent</h1>
          <p class="view-subtitle">Read-only security monitoring, SHA-256 tamper-evident audit chain, active sessions, trusted devices, and reversible IP protection (zero external AI data sharing).</p>
        </div>
        <div class="header-actions">
          <button type="button" class="primary-button sm" id="agent-sweep-btn">↻ Run Audit Sweep</button>
        </div>
      </div>

      ${agentStatus ? `
      <section class="panel" style="margin-top:0;margin-bottom:16px">
        <div class="panel-head">
          <div>
            <h2>🛡 Automated Security Monitoring Agent</h2>
            <p class="view-subtitle">Mode: <code>${esc(agentStatus.agent.mode)}</code> · Owner Access Protected ✓ · External AI Sharing: <strong>Disabled</strong></p>
          </div>
          <div class="header-actions">
            <span class="pill ${agentStatus.auditChain.intact ? 'ok' : 'danger'}">${agentStatus.auditChain.intact ? `Audit Chain Intact ✓ (${agentStatus.auditChain.entryCount})` : `⚠ Audit Chain Broken at #${agentStatus.auditChain.brokenAtSeq}`}</span>
            <span class="pill ${agentStatus.serviceStability.unexpectedRestartAlert ? 'warn' : 'ok'}">Starts (1h): ${agentStatus.serviceStability.startsInLastHour}</span>
          </div>
        </div>
        <div class="cleanup-grid">
          <div class="cleanup-tile"><div><small>Critical / High Alerts</small><strong>${agentStatus.alertCounts.critical} Critical · ${agentStatus.alertCounts.high} High</strong></div></div>
          <div class="cleanup-tile"><div><small>Warnings / Info</small><strong>${agentStatus.alertCounts.warning} Warning · ${agentStatus.alertCounts.info} Info</strong></div></div>
          <div class="cleanup-tile"><div><small>Temporarily Blocked IPs</small><strong>${agentStatus.blockedIps.length} Active Block(s)</strong></div></div>
        </div>
        ${agentStatus.blockedIps.length ? `
        <div class="management-list" style="margin-top:12px">
          ${agentStatus.blockedIps.map((b) => `
            <div class="management-row">
              <div class="management-row-main">
                <strong>Blocked IP: <code>${esc(b.ipAddress)}</code> <span class="pill danger">${b.automated ? 'Auto-Blocked' : 'Manual'}</span></strong>
                <small>${esc(b.reason)} · Expires ${formatDateTime(b.expiresAt)}</small>
              </div>
              <button type="button" class="secondary-button sm" data-unblock-ip="${esc(b.ipAddress)}">Manual Unblock</button>
            </div>`).join('')}
        </div>` : ''}
      </section>` : ''}

      <div class="management-grid" style="margin-bottom:16px">
        <section class="management-card">
          <h2>Active Sessions (${sessions.length})</h2>
          <div class="management-list">
            ${sessions.length ? sessions.map((s) => `
              <div class="management-row">
                <div class="management-row-main">
                  <strong>${esc(s.displayName)} (@${esc(s.username)}) ${s.current ? '<span class="pill ok">Current</span>' : ''}</strong>
                  <small>${esc(s.deviceName)} · IP: <code>${esc(s.ipAddress)}</code> · Active ${formatDateTime(s.lastSeenAt)}</small>
                </div>
                ${!s.current ? `<button type="button" class="danger-button sm" data-term-session="${esc(s.jti)}">Terminate</button>` : ''}
              </div>`).join('') : '<p class="empty-sm">No active sessions recorded yet.</p>'}
          </div>
        </section>

        <section class="management-card">
          <h2>Connected &amp; Trusted Devices (${devices.length})</h2>
          <div class="management-list">
            ${devices.length ? devices.map((d) => `
              <div class="management-row">
                <div class="management-row-main">
                  <strong>${esc(d.deviceName)} <span class="pill ${d.trusted ? 'ok' : 'warn'}">${d.trusted ? 'Trusted ✓' : 'Unverified'}</span></strong>
                  <small>@${esc(d.username)} · IP: <code>${esc(d.lastIpAddress)}</code> · Last seen ${formatDateTime(d.lastSeenAt)}</small>
                </div>
                <div class="header-actions">
                  <button type="button" class="quiet-button sm" data-trust-dev="${esc(d.id)}" data-trust-next="${!d.trusted}">${d.trusted ? 'Untrust' : 'Trust'}</button>
                  <button type="button" class="danger-button sm" data-rm-dev="${esc(d.id)}">Revoke</button>
                </div>
              </div>`).join('') : '<p class="empty-sm">No registered client devices yet.</p>'}
          </div>
        </section>
      </div>

      <div class="management-grid">
        <section class="management-card">
          <h2>Security &amp; Health Alerts</h2>
          <div class="management-list">
            ${summary.alerts.length ? summary.alerts.map((a) => `
              <div class="management-row">
                <div class="management-row-main">
                  <strong><span class="pill ${sevClass(a.severity)}">${esc((a.severity || 'info').toUpperCase())}</span> ${esc(a.title)}</strong>
                  <small>${esc(a.detail)}</small>
                </div>
                <small>${formatDateTime(a.at)}</small>
              </div>`).join('') : '<p class="empty-sm">No active security alerts.</p>'}
          </div>
        </section>
        <section class="management-card">
          <h2>Recent Sign-ins</h2>
          <div class="management-list">
            ${summary.recentLogins.length ? summary.recentLogins.slice(0, 12).map((e) => `
              <div class="management-row">
                <div class="management-row-main">
                  <strong>Sign-in (${esc(e.result || 'success')})</strong>
                  <small>User ID: ${esc(e.subject || '—')}${e.ipAddress ? ` · IP: ${esc(e.ipAddress)}` : ''}</small>
                </div>
                <small>${formatDateTime(e.at)}</small>
              </div>`).join('') : '<p class="empty-sm">No sign-in records yet.</p>'}
          </div>
        </section>
      </div>
    `;

    $('#agent-sweep-btn', root)?.addEventListener('click', async () => {
      try {
        const res = await apiRequest('/security/agent/scan', { method: 'POST' });
        toast(`Security sweep complete: ${res.totalAlerts} alert(s) (${res.highOrCriticalCount} high/critical)`, 'ok');
        renderManagement('security');
      } catch (err) { toast(err.message, 'error'); }
    });
    $$('[data-unblock-ip]', root).forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await apiRequest('/security/agent/unblock-ip', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ipAddress: btn.dataset.unblockIp }),
          });
          toast(`Unblocked IP ${btn.dataset.unblockIp}`, 'ok');
          renderManagement('security');
        } catch (err) { toast(err.message, 'error'); }
      });
    });
    $$('[data-term-session]', root).forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await apiRequest(`/auth/sessions/${btn.dataset.termSession}`, { method: 'DELETE' });
          toast('Session terminated immediately', 'ok');
          renderManagement('security');
        } catch (err) { toast(err.message, 'error'); }
      });
    });
    $$('[data-trust-dev]', root).forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await apiRequest(`/auth/devices/${btn.dataset.trustDev}/trust`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ trusted: btn.dataset.trustNext === 'true' }),
          });
          toast('Device trust status updated', 'ok');
          renderManagement('security');
        } catch (err) { toast(err.message, 'error'); }
      });
    });
    $$('[data-rm-dev]', root).forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await apiRequest(`/auth/devices/${btn.dataset.rmDev}`, { method: 'DELETE' });
          toast('Device removed & its active sessions terminated', 'ok');
          renderManagement('security');
        } catch (err) { toast(err.message, 'error'); }
      });
    });
    return;
  }

  if (kind === 'storage') {
    const [storage, health, devices, recovery, backups, portability, driveLock, vault] = await Promise.all([
      apiRequest('/storage'),
      apiRequest('/storage/health').catch(() => null),
      apiRequest('/storage/devices').catch(() => []),
      currentUser.role === 'ADMIN' ? apiRequest('/recovery/status').catch(() => null) : Promise.resolve(null),
      currentUser.role === 'ADMIN' ? apiRequest('/backups/jobs').catch(() => []) : Promise.resolve([]),
      apiRequest('/storage/portability').catch(() => null),
      apiRequest('/drive-lock/status').catch(() => null),
      apiRequest('/vault/status').catch(() => null),
    ]);
    const pct = storage.totalBytes ? Math.min(100, Math.round((storage.usedBytes / storage.totalBytes) * 100)) : 0;

    root.innerHTML = `
      <div class="view-header">
        <div><h1 class="view-title">Storage &amp; Disaster Recovery</h1><p class="view-subtitle">External HDD/SSD health, encrypted drive unlock, personal data export, and dual-resident metadata backup for Raspberry Pi replacement.</p></div>
        <div class="header-actions">
          ${currentUser.role === 'ADMIN' ? '<button type="button" class="primary-button sm" id="storage-remount-btn">🔌 Detect &amp; Mount / Remount HDD / SSD</button>' : ''}
          ${currentUser.role !== 'TEMPORARY_USER' ? '<button type="button" class="secondary-button sm" id="export-my-data-btn">📦 Export My Data (ZIP)</button>' : ''}
        </div>
      </div>

      <div class="management-grid">
        <section class="management-card">
          <h2>Primary Data Volume (External HDD / SSD)</h2>
          <div>
            <strong>${formatBytes(storage.usedBytes)} used</strong> of ${formatBytes(storage.totalBytes)} (${pct}%)
            <div class="progress-track" style="margin:8px 0"><div class="progress-fill ${pct > 90 ? 'danger' : pct > 75 ? 'warn' : ''}" style="width:${pct}%"></div></div>
            <small style="color:var(--muted)">Available: ${formatBytes(storage.availableBytes)} · State: <span class="pill ok">${esc(health?.state || storage.status)}</span></small>
            ${currentUser.role === 'ADMIN' ? `
            <div class="header-actions" style="margin-top:10px">
              <button type="button" class="secondary-button sm" id="storage-detect-mount-btn">🔍 Detect &amp; Mount New USB Drive</button>
              <button type="button" class="quiet-button sm" id="storage-force-remount-btn">↻ Remount Current HDD / SSD</button>
            </div>
            <small style="display:block;margin-top:6px;color:var(--muted)">Plug in your USB HDD/SSD into a blue USB 3.0 port anytime — existing files are never formatted or erased.</small>` : ''}
          </div>
        </section>

        <section class="management-card">
          <h2>Attached Physical Drives (Raspberry Pi Linux)</h2>
          <div class="management-list">
            ${devices.length ? devices.map((d) => `
              <div class="management-row">
                <div class="management-row-main">
                  <strong>${esc(d.name)} <span class="pill ${d.locked ? 'warn' : 'ok'}">${d.locked ? 'Locked' : 'Ready'}</span></strong>
                  <small>${esc(d.manufacturer || 'Drive')} · ${formatBytes(d.capacityBytes)} · ${esc(d.encryptionType)}</small>
                </div>
                <button type="button" class="quiet-button sm" data-unlock="${esc(d.id)}" ${d.encrypted && d.locked ? '' : 'disabled'}>${d.encrypted && d.locked ? 'Unlock' : 'Available'}</button>
              </div>`).join('') : '<p class="empty-sm">Linux block-device discovery runs automatically on your Raspberry Pi appliance.</p>'}
          </div>
        </section>
      </div>

      ${driveLock ? `
      <section class="panel">
        <div class="panel-head">
          <div>
            <h2>🔒 Storage Drive Password Lock (${esc(driveLock.driveLabel)})</h2>
            <p class="view-subtitle">Only the <strong>Family Admin</strong> unlocks your Seagate HDD / SSD once (or enables auto-unlock on boot) — all other family members access MyNAS automatically without ever re-entering the drive password.</p>
          </div>
          <span class="pill ${!driveLock.enabled ? 'muted' : driveLock.locked ? 'warn' : 'ok'}">${!driveLock.enabled ? 'Not Enabled' : driveLock.locked ? '🔒 Locked' : '🔓 Unlocked for Family'}</span>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:12px;align-items:center;justify-content:space-between">
          <div style="font-size:12px;color:var(--muted)">
            Saved in Encrypted Vault: <b>${driveLock.hasSavedPassword ? 'Yes (AES-256-GCM)' : 'No'}</b> · Auto-unlock on Pi boot: <b>${driveLock.autoUnlockOnBoot ? 'On' : 'Off'}</b>
            ${driveLock.unlockedAt ? ` · Unlocked by ${esc(driveLock.unlockedBy || 'admin')} (${formatDateTime(driveLock.unlockedAt)})` : ''}
          </div>
          <div class="header-actions">
            ${currentUser.role === 'ADMIN' && driveLock.enabled && driveLock.locked ? '<button type="button" class="primary-button sm" id="dl-open-unlock-btn">🔓 Unlock Drive</button>' : ''}
            ${currentUser.role === 'ADMIN' && !driveLock.enabled ? '<button type="button" class="primary-button sm" id="dl-configure-btn">Set Drive Password</button>' : ''}
            ${currentUser.role === 'ADMIN' && driveLock.enabled && !driveLock.locked ? '<button type="button" class="quiet-button sm" id="dl-lock-now-btn">🔒 Lock Drive Now</button>' : ''}
            ${currentUser.role === 'ADMIN' && driveLock.enabled ? '<button type="button" class="secondary-button sm" id="dl-reset-pw-btn">Reset / Change Password</button>' : ''}
            ${currentUser.role === 'ADMIN' && driveLock.hasSavedPassword ? '<button type="button" class="quiet-button sm" id="dl-forget-btn">Forget Saved Password</button>' : ''}
            ${currentUser.role === 'ADMIN' && driveLock.enabled ? '<button type="button" class="danger-button sm" id="dl-disable-btn">Disable Lock</button>' : ''}
          </div>
        </div>
      </section>` : ''}

      ${vault ? `
      <section class="panel cleanup-panel">
        <div class="panel-head">
          <div>
            <h2>🔐 My Personal Offline Folder Lock (<code>files/${esc(vault.ownerFolder)}/</code>)</h2>
            <p class="view-subtitle">Protects <strong>your personal folder on the Seagate HDD</strong> with <strong>your own password (AES-256-GCM)</strong>. Even if another family member plugs the HDD directly into a laptop, they cannot open your <code>.mynasvault</code> files without your password — open <code>OPEN_MY_FILES_OFFLINE.html</code> on the drive to unlock your folder offline.</p>
          </div>
          <span class="pill ${vault.enabled ? 'ok' : 'muted'}">${vault.enabled ? '🔐 AES-256-GCM Active' : 'Not Enabled'}</span>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:12px;align-items:center;justify-content:space-between">
          <div style="font-size:12px;color:var(--muted)">
            Encrypted files: <b>${vault.encryptedFileCount}</b> · Unencrypted files: <b>${vault.unencryptedFileCount}</b> · Key file: <code>${esc(vault.vaultKeyRelativePath)}</code> (${vault.vaultKeyPresentOnDrive ? 'Present ✓' : 'Not created yet'})
          </div>
          <div class="header-actions">
            ${!vault.initialized ? '<button type="button" class="primary-button sm" id="vault-enable-btn">🔒 Enable Personal Folder Password Lock</button>' : ''}
            ${vault.initialized && !vault.enabled ? '<button type="button" class="primary-button sm" id="vault-resume-btn">Resume Encrypting New Uploads</button>' : ''}
            ${vault.enabled ? '<button type="button" class="quiet-button sm" id="vault-pause-btn">Pause for New Uploads</button>' : ''}
            ${vault.initialized && vault.unencryptedFileCount > 0 ? `<button type="button" class="secondary-button sm" id="vault-enc-existing-btn">⚡ Encrypt Existing (${vault.unencryptedFileCount})</button>` : ''}
            ${vault.initialized ? '<button type="button" class="quiet-button sm" id="vault-chpw-btn">🔑 Change Offline Folder Password</button>' : ''}
          </div>
        </div>
      </section>` : ''}

      ${portability ? `
      <section class="panel cleanup-panel">
        <div class="panel-head">
          <div>
            <h2>Direct PC / Mac Plug-In &amp; Anti-Corruption Guard</h2>
            <p class="view-subtitle">Unplug this single HDD/SSD from your Raspberry Pi and plug it directly into Windows or Mac — every photo, video, and document opens cleanly with zero corruption.</p>
          </div>
          <span class="pill ${portability.filesystem.windowsReadable ? 'ok' : 'warn'}">${esc(portability.filesystem.type.toUpperCase())} · ${portability.filesystem.windowsReadable ? 'Windows &amp; Mac Ready ✓' : 'Linux-only FS'}</span>
        </div>
        <div class="cleanup-grid">
          <div class="cleanup-tile">
            <div>
              <strong>📁 Single-Drive Readable Layout</strong>
              <small style="margin-top:4px">${portability.counts.humanReadableFiles} of ${portability.counts.totalFiles} files live directly in <code>files/&lt;username&gt;/...</code> with Windows/Mac-safe names.${portability.counts.legacyUuidFiles > 0 ? ` (${portability.counts.legacyUuidFiles} legacy file(s) can be migrated.)` : ''}</small>
            </div>
            ${currentUser.role === 'ADMIN' && portability.counts.legacyUuidFiles > 0 ? '<button type="button" class="primary-button sm" id="migrate-readable-btn">Migrate Legacy Files</button>' : '<span class="pill ok">100% Human-Readable ✓</span>'}
          </div>
          <div class="cleanup-tile">
            <div>
              <strong>🛡 Anti-Corruption Durability</strong>
              <small style="margin-top:4px">Hardware <code>fsync</code> on every upload + atomic rename metadata writes + ${portability.counts.sha256ProtectedFiles}/${portability.counts.totalFiles} SHA-256 checksums tracked.</small>
            </div>
            <button type="button" class="secondary-button sm" id="verify-disk-sha-btn">Verify All File Checksums Now</button>
          </div>
          <div class="cleanup-tile">
            <div>
              <strong>🌐 Offline PC/Mac Catalog</strong>
              <small style="margin-top:4px"><code>OPEN_MY_FILES_OFFLINE.html</code> (${portability.offlineArtifacts.offlineCatalogReady ? 'Ready ✓' : 'Pending'}) and <code>README_HOW_TO_ACCESS_YOUR_FILES.txt</code> sit at the root of the drive.</small>
            </div>
            <div class="header-actions">
              <button type="button" class="quiet-button sm" id="refresh-offline-cat-btn">↻ Refresh Catalog</button>
              ${currentUser.role === 'ADMIN' ? '<button type="button" class="quiet-button sm" id="storage-safe-eject-btn">⏏ Safe Eject</button>' : ''}
            </div>
          </div>
        </div>
        <p class="form-copy" style="margin-top:10px">${esc(portability.recommendation)}</p>
        <div id="integrity-report" style="margin-top:10px"></div>
      </section>` : ''}

      ${recovery ? `
      <section class="panel">
        <div class="panel-head">
          <div>
            <h2>Dual-Resident Metadata Backup (Burned-Pi Protection)</h2>
            <p class="view-subtitle">Metadata is mirrored atomically with SHA-256 checksums on BOTH your External HDD and Raspberry Pi disk. If the Pi burns or fails, plug your HDD into a replacement Pi and click Rebuild.</p>
          </div>
          <div class="header-actions">
            <button type="button" class="quiet-button sm" id="rec-verify-btn">Verify Integrity</button>
            <button type="button" class="primary-button sm" id="rec-sync-btn">↻ Sync Both Mirrors</button>
            <button type="button" class="secondary-button sm" id="rec-rebuild-btn">Rebuild from HDD</button>
          </div>
        </div>
        <div class="mirror-grid">
          <div class="mirror-box">
            <div style="display:flex;justify-content:space-between;align-items:center"><strong>1. External HDD / SSD Mirror</strong><span class="pill ${recovery.mirrors.hdd.verified ? 'ok' : 'warn'}">${recovery.mirrors.hdd.verified ? 'SHA-256 Verified' : 'Needs Sync'}</span></div>
            <small>Last sync: ${formatDateTime(recovery.mirrors.hdd.createdAt)} · Snapshots kept: ${recovery.mirrors.hdd.historyCount}</small>
            <code>${esc(recovery.mirrors.hdd.path)}</code>
            ${recovery.mirrors.hdd.bundleSha256 ? `<small>Digest: <code>${esc(recovery.mirrors.hdd.bundleSha256.slice(0, 24))}…</code></small>` : ''}
          </div>
          <div class="mirror-box">
            <div style="display:flex;justify-content:space-between;align-items:center"><strong>2. Raspberry Pi Local Mirror</strong><span class="pill ${recovery.mirrors.piLocal.verified ? 'ok' : 'warn'}">${recovery.mirrors.piLocal.verified ? 'SHA-256 Verified' : 'Needs Sync'}</span></div>
            <small>Last sync: ${formatDateTime(recovery.mirrors.piLocal.createdAt)} · Snapshots kept: ${recovery.mirrors.piLocal.historyCount}</small>
            <code>${esc(recovery.mirrors.piLocal.path)}</code>
            ${recovery.mirrors.piLocal.bundleSha256 ? `<small>Digest: <code>${esc(recovery.mirrors.piLocal.bundleSha256.slice(0, 24))}…</code></small>` : ''}
          </div>
        </div>
        <div id="recovery-report" style="margin-top:12px"></div>
      </section>` : ''}

      ${currentUser.role === 'ADMIN' ? `
      <section class="panel">
        <div class="panel-head"><h2>Full Data Backup Jobs</h2><button type="button" class="quiet-button sm" id="new-backup-job-btn">+ New Backup Job</button></div>
        <div class="management-list">
          ${backups.length ? backups.map((b) => `<div class="management-row"><div class="management-row-main"><strong>${esc(b.name)}</strong><small>Retention: ${b.retentionCount} snapshots · Last result: ${esc(b.lastResult || 'Never run')}${b.lastRunAt ? ` (${formatDateTime(b.lastRunAt)})` : ''}</small></div><button type="button" class="quiet-button sm" data-run-backup="${esc(b.id)}">Run Snapshot</button></div>`).join('') : '<p class="empty-sm">No backup jobs configured. Set MYNAS_BACKUP_ROOT on a second drive to run full snapshots.</p>'}
        </div>
      </section>` : ''}
    `;

    $('#storage-remount-btn', root)?.addEventListener('click', () => void triggerExternalDriveRemount(true, 'storage'));
    $('#storage-detect-mount-btn', root)?.addEventListener('click', () => void triggerExternalDriveRemount(false, 'storage'));
    $('#storage-force-remount-btn', root)?.addEventListener('click', () => void triggerExternalDriveRemount(true, 'storage'));
    $('#export-my-data-btn', root)?.addEventListener('click', async () => {
      try {
        toast('Packaging your personal data export (files + manifest + contacts)...');
        const res = await fetch(`${API}/export/my-data`, { headers: { Authorization: `Bearer ${token}` } });
        const filename = await downloadBlobResponse(res, 'MyNAS-MyData.zip');
        toast(`Exported ${filename}`, 'ok');
      } catch (err) { toast(err.message, 'error'); }
    });
    $('#rec-sync-btn', root)?.addEventListener('click', async () => {
      try {
        await apiRequest('/recovery/sync', { method: 'POST' });
        toast('Synced metadata to both External HDD and Pi local mirror', 'ok');
        renderManagement('storage');
      } catch (err) { toast(err.message, 'error'); }
    });
    $('#dl-open-unlock-btn', root)?.addEventListener('click', () => promptDriveUnlock(driveLock));
    $('#dl-configure-btn', root)?.addEventListener('click', () => openConfigureDriveLockModal(driveLock));
    $('#dl-reset-pw-btn', root)?.addEventListener('click', () => openResetDrivePasswordModal());
    $('#dl-lock-now-btn', root)?.addEventListener('click', async () => {
      try {
        await apiRequest('/drive-lock/lock', { method: 'POST' });
        toast('Storage drive locked — password required to view files', 'ok');
        renderManagement('storage');
      } catch (err) { toast(err.message, 'error'); }
    });
    $('#dl-forget-btn', root)?.addEventListener('click', async () => {
      try {
        await apiRequest('/drive-lock/saved-password', { method: 'DELETE' });
        toast('Saved drive password removed from vault', 'ok');
        renderManagement('storage');
      } catch (err) { toast(err.message, 'error'); }
    });
    $('#dl-disable-btn', root)?.addEventListener('click', () => {
      openActionModal(
        'Disable Storage Drive Password?',
        `<form id="dl-dis-form"><p class="form-copy">Enter either the current drive password or your Admin account password to remove the drive lock.</p><label>Current drive password (optional)<input type="password" name="currentDrivePassword" /></label><label>OR Administrator account password<input type="password" name="adminAccountPassword" /></label><p class="form-error" id="dl-dis-err"></p><div class="modal-actions"><button type="button" class="quiet-button" id="cancel-dldis">Cancel</button><button type="submit" class="danger-button">Disable Drive Lock</button></div></form>`,
        (body, close) => {
          $('#cancel-dldis', body).addEventListener('click', close);
          $('#dl-dis-form', body).addEventListener('submit', async (e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            try {
              await apiRequest('/drive-lock/disable', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  ...(fd.get('currentDrivePassword') ? { currentDrivePassword: String(fd.get('currentDrivePassword')) } : {}),
                  ...(fd.get('adminAccountPassword') ? { adminAccountPassword: String(fd.get('adminAccountPassword')) } : {}),
                }),
              });
              close();
              toast('Drive lock disabled', 'ok');
              renderManagement('storage');
            } catch (err) { $('#dl-dis-err', body).textContent = err.message; }
          });
        },
      );
    });
    $('#vault-enable-btn', root)?.addEventListener('click', () => {
      openActionModal(
        'Enable Personal Offline Folder Lock (AES-256-GCM)',
        `<form id="vault-en-form">
          <p class="form-copy">Enter your personal MyNAS password (or choose a dedicated folder password). Your files in <code>files/${esc(currentUser.username)}/</code> will be encrypted so nobody else can open them if the Seagate HDD is plugged into a laptop.</p>
          <label>Personal folder password (min 6 chars)<input type="password" name="password" minlength="6" required /></label>
          <label class="checkbox-inline"><input type="checkbox" name="encryptExisting" checked /> Encrypt all my existing files on the HDD right now</label>
          <p class="form-error" id="vault-en-err"></p>
          <div class="modal-actions"><button type="button" class="quiet-button" id="cancel-ven">Cancel</button><button type="submit" class="primary-button">Enable Folder Lock</button></div>
        </form>`,
        (body, close) => {
          $('#cancel-ven', body).addEventListener('click', close);
          $('#vault-en-form', body).addEventListener('submit', async (e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            try {
              const out = await apiRequest('/vault/enable', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ password: String(fd.get('password')), encryptExisting: fd.get('encryptExisting') === 'on' }),
              });
              close();
              toast(`Personal folder lock enabled! Encrypted ${out.migratedCount} existing file(s).`, 'ok');
              renderManagement('storage');
            } catch (err) { $('#vault-en-err', body).textContent = err.message; }
          });
        },
      );
    });
    $('#vault-resume-btn', root)?.addEventListener('click', async () => {
      try {
        await apiRequest('/vault/toggle', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ enabled: true }) });
        toast('New uploads will be encrypted with your personal folder password', 'ok');
        renderManagement('storage');
      } catch (err) { toast(err.message, 'error'); }
    });
    $('#vault-pause-btn', root)?.addEventListener('click', async () => {
      try {
        await apiRequest('/vault/toggle', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ enabled: false }) });
        toast('Paused encrypting new uploads (existing encrypted files remain protected)', 'ok');
        renderManagement('storage');
      } catch (err) { toast(err.message, 'error'); }
    });
    $('#vault-enc-existing-btn', root)?.addEventListener('click', async () => {
      try {
        const out = await apiRequest('/vault/encrypt-existing', { method: 'POST' });
        toast(`Encrypted ${out.encryptedCount} existing file(s) with AES-256-GCM`, 'ok');
        renderManagement('storage');
      } catch (err) { toast(err.message, 'error'); }
    });
    $('#vault-chpw-btn', root)?.addEventListener('click', () => {
      openActionModal(
        'Change Personal Offline Folder Password',
        `<form id="vault-chpw-form">
          <p class="form-copy">Instantly updates <code>files/${esc(currentUser.username)}/MYNAS_VAULT_KEY.json</code> without re-encrypting your files. Changing your MyNAS account password also syncs this automatically.</p>
          <label>Current folder password (optional while signed in)<input type="password" name="currentVaultPassword" /></label>
          <label>New personal folder password (min 6 chars)<input type="password" name="newVaultPassword" minlength="6" required /></label>
          <p class="form-error" id="vault-chpw-err"></p>
          <div class="modal-actions"><button type="button" class="quiet-button" id="cancel-vcp">Cancel</button><button type="submit" class="primary-button">Update Folder Password</button></div>
        </form>`,
        (body, close) => {
          $('#cancel-vcp', body).addEventListener('click', close);
          $('#vault-chpw-form', body).addEventListener('submit', async (e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            try {
              await apiRequest('/vault/change-password', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  ...(fd.get('currentVaultPassword') ? { currentVaultPassword: String(fd.get('currentVaultPassword')) } : {}),
                  newVaultPassword: String(fd.get('newVaultPassword')),
                }),
              });
              close();
              toast('Personal offline folder password updated!', 'ok');
              renderManagement('storage');
            } catch (err) { $('#vault-chpw-err', body).textContent = err.message; }
          });
        },
      );
    });
    $('#verify-disk-sha-btn', root)?.addEventListener('click', async () => {
      try {
        const rep = await apiRequest('/storage/verify-integrity', { method: 'POST' });
        $('#integrity-report', root).innerHTML = `<div class="info-banner"><strong>Anti-Corruption Checksum Audit:</strong> ${rep.healthy ? '0 corrupted files — 100% healthy ✓' : `⚠ Corrupted: ${rep.corrupted.length}, Missing: ${rep.missing.length}`} · Verified ${rep.verifiedCount} of ${rep.checkedFiles} file(s) on disk.</div>`;
        toast(rep.healthy ? `All ${rep.verifiedCount} files passed SHA-256 verification!` : 'Integrity issues detected — see report', rep.healthy ? 'ok' : 'error');
      } catch (err) { toast(err.message, 'error'); }
    });
    $('#refresh-offline-cat-btn', root)?.addEventListener('click', async () => {
      try {
        await apiRequest('/storage/refresh-offline-catalog', { method: 'POST' });
        toast('Updated OPEN_MY_FILES_OFFLINE.html & README on drive root', 'ok');
        renderManagement('storage');
      } catch (err) { toast(err.message, 'error'); }
    });
    $('#migrate-readable-btn', root)?.addEventListener('click', async () => {
      try {
        const out = await apiRequest('/storage/migrate-readable', { method: 'POST' });
        toast(`Migrated ${out.migratedCount} legacy file(s) to human-readable folders`, 'ok');
        renderManagement('storage');
      } catch (err) { toast(err.message, 'error'); }
    });
    $('#storage-safe-eject-btn', root)?.addEventListener('click', async () => {
      try {
        const res = await apiRequest('/hardware/safe-eject', { method: 'POST' });
        toast(res.message, 'ok');
      } catch (err) { toast(err.message, 'error'); }
    });
    $('#rec-verify-btn', root)?.addEventListener('click', async () => {
      try {
        const rep = await apiRequest('/recovery/verify', { method: 'POST' });
        $('#recovery-report', root).innerHTML = `<div class="info-banner"><strong>Integrity Check:</strong> ${rep.healthy ? 'Healthy ✓' : 'Attention needed'} · Indexed files: ${rep.indexedFilesCount} · Files on disk: ${rep.diskFilesCount} · Missing: ${rep.missingFromDisk.length} · Unindexed orphans: ${rep.unindexedOnDisk.length}</div>`;
      } catch (err) { toast(err.message, 'error'); }
    });
    $('#rec-rebuild-btn', root)?.addEventListener('click', () => {
      openActionModal(
        'Rebuild NAS Metadata from External HDD?',
        `<p class="form-copy">This restores users, quotas, folders, file index, shares, and adopts any unindexed files on disk from the verified HDD recovery bundle, then syncs both mirrors.</p>
         <div class="modal-actions"><button type="button" class="quiet-button" id="cancel-reb">Cancel</button><button type="button" class="primary-button" id="confirm-reb">Rebuild Now</button></div>`,
        (body, close) => {
          $('#cancel-reb', body).addEventListener('click', close);
          $('#confirm-reb', body).addEventListener('click', async () => {
            try {
              const out = await apiRequest('/recovery/rebuild', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ source: 'hdd' }) });
              close();
              toast(`Rebuilt ${out.restoredEntries} entries & ${out.restoredUsers} users from ${out.sourceUsed}`, 'ok');
              renderManagement('storage');
            } catch (err) { toast(err.message, 'error'); }
          });
        },
      );
    });
    $('#new-backup-job-btn', root)?.addEventListener('click', () => {
      openActionModal(
        'Create Scheduled Incremental Backup Job',
        `<form id="bjob-form">
          <label>Job name<input name="name" placeholder="e.g. daily-external-backup" required /></label>
          <div class="two-col">
            <label>Snapshots to keep<input type="number" name="retentionCount" min="1" max="100" value="7" required /></label>
            <label>Auto-run every (hours, optional)<input type="number" name="scheduleIntervalHours" min="1" max="720" value="24" placeholder="e.g. 24 for Daily" /></label>
          </div>
          <label class="checkbox-inline"><input type="checkbox" name="incremental" checked /> Incremental snapshot (skip copying unchanged files via SHA-256 verification)</label>
          <div class="modal-actions"><button type="button" class="quiet-button" id="cancel-bj">Cancel</button><button type="submit" class="primary-button">Create Job</button></div>
        </form>`,
        (body, close) => {
          $('#cancel-bj', body).addEventListener('click', close);
          $('#bjob-form', body).addEventListener('submit', async (e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            const schedRaw = String(fd.get('scheduleIntervalHours') || '').trim();
            try {
              await apiRequest('/backups/jobs', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  name: fd.get('name'),
                  retentionCount: Number(fd.get('retentionCount')),
                  ...(schedRaw ? { scheduleIntervalHours: Number(schedRaw) } : {}),
                  incremental: fd.get('incremental') === 'on',
                }),
              });
              close();
              toast('Scheduled incremental backup job created', 'ok');
              renderManagement('storage');
            } catch (err) { toast(err.message, 'error'); }
          });
        },
      );
    });
    $$('[data-run-backup]', root).forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await apiRequest(`/backups/jobs/${btn.dataset.runBackup}/run`, { method: 'POST' });
          toast('Backup snapshot completed', 'ok');
          renderManagement('storage');
        } catch (err) { toast(err.message, 'error'); }
      });
    });
    $$('[data-unlock]', root).forEach((btn) => {
      btn.addEventListener('click', () => {
        openActionModal(
          'Unlock Encrypted Drive',
          `<form id="unlock-form"><p class="form-copy">Enter the LUKS drive passphrase. It is sent directly to the local Raspberry Pi unlock helper and is never logged.</p><label>Drive password<input type="password" name="password" required /></label><label class="checkbox-inline"><input type="checkbox" name="remember" /> Remember for auto-unlock on this trusted NAS</label><div class="modal-actions"><button type="button" class="quiet-button" id="cancel-ul">Cancel</button><button type="submit" class="primary-button">Unlock Drive</button></div></form>`,
          (body, close) => {
            $('#cancel-ul', body).addEventListener('click', close);
            $('#unlock-form', body).addEventListener('submit', async (e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              try {
                await apiRequest(`/storage/devices/${btn.dataset.unlock}/unlock`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ password: fd.get('password'), remember: fd.get('remember') === 'on' }),
                });
                close();
                toast('Drive unlocked', 'ok');
                renderManagement('storage');
              } catch (err) { toast(err.message, 'error'); }
            });
          },
        );
      });
    });
    return;
  }

  if (kind === 'health') {
    const [health, db, storageHealth, hw] = await Promise.all([
      apiRequest('/health'),
      currentUser.role === 'ADMIN' ? apiRequest('/database/health').catch(() => null) : Promise.resolve(null),
      apiRequest('/storage/health').catch(() => null),
      apiRequest('/hardware/health').catch(() => null),
    ]);
    root.innerHTML = `
      <div class="view-header">
        <div><h1 class="view-title">Device Health, SMART Drives &amp; Safe Power</h1><p class="view-subtitle">Raspberry Pi 5 power-supply guard, SMART early-wear warnings, and crash-safe shutdown.</p></div>
        ${currentUser.role === 'ADMIN' ? `
        <div class="header-actions">
          <button type="button" class="secondary-button sm" id="health-remount-hdd-btn">🔌 Remount HDD / SSD</button>
          <button type="button" class="quiet-button sm" data-hw-act="safe-eject">⏏ Safely Eject HDD</button>
          <button type="button" class="quiet-button sm" data-hw-act="safe-reboot">↻ Safe Reboot</button>
          <button type="button" class="danger-button sm" data-hw-act="safe-shutdown">⏻ Safe Shutdown</button>
        </div>` : ''}
      </div>

      ${hw?.warnings?.length ? `<div style="display:grid;gap:8px;margin-bottom:16px">${hw.warnings.map((w) => `<div class="health-warn-banner">⚠ ${esc(w)}</div>`).join('')}</div>` : ''}

      <div class="management-grid">
        <section class="management-card">
          <h2>Appliance &amp; Power Supply Telemetry</h2>
          <div class="management-list">
            <div class="management-row"><div class="management-row-main"><strong>Device Name</strong><small>${esc(health.deviceName)} (${esc(hw?.platform || 'node')} / ${esc(hw?.arch || '')})</small></div><span class="pill ok">${esc(health.status)}</span></div>
            <div class="management-row"><div class="management-row-main"><strong>Uptime &amp; CPU</strong><small>${Math.floor((health.uptimeSeconds || 0) / 60)} min app uptime · ${hw?.cpuCores || '—'} cores${hw?.cpuTempC != null ? ` · CPU ${hw.cpuTempC}°C` : ''}</small></div></div>
            <div class="management-row"><div class="management-row-main"><strong>Memory Usage</strong><small>${hw?.memory ? `${hw.memory.usedPercent}% used (${formatBytes(hw.memory.freeBytes)} free of ${formatBytes(hw.memory.totalBytes)})` : '—'}</small></div></div>
            <div class="management-row"><div class="management-row-main"><strong>Raspberry Pi Power &amp; Voltage Guard</strong><small>${hw?.power?.available ? (hw.power.warning || 'Stable 5V power supply detected ✓') : 'Recommended: Official 27W Raspberry Pi 5 USB-C PSU (active monitoring runs on Raspberry Pi OS)'}</small></div><span class="pill ${hw?.power?.warning ? 'warn' : 'ok'}">${hw?.power?.warning ? 'Check PSU' : 'Protected'}</span></div>
            ${db ? `<div class="management-row"><div class="management-row-main"><strong>Metadata Store Mode</strong><small>${esc(db.mode)} ${db.connected ? '(PostgreSQL connected)' : '(Dual-Mirror JSON + Human-Readable HDD active)'}</small></div></div>` : ''}
          </div>
        </section>

        <section class="management-card">
          <h2>SMART External Drive Health</h2>
          <div class="management-list">
            <div class="management-row"><div class="management-row-main"><strong>Primary Data Mount</strong><small>${esc(storageHealth?.state || health.storageState)} · ${storageHealth?.capacity?.freePercent != null ? `${storageHealth.capacity.freePercent}% free` : '—'}</small></div><span class="pill ${health.storageState === 'connected' ? 'ok' : 'danger'}">${esc(health.storageState)}</span></div>
            ${hw?.drives?.length ? hw.drives.map((d) => `
              <div class="management-row">
                <div class="management-row-main">
                  <strong>${esc(d.model)} (${esc(d.device)})</strong>
                  <small>${formatBytes(d.capacityBytes)} · ${d.temperatureC != null ? `${d.temperatureC}°C · ` : ''}${d.powerOnHours != null ? `${d.powerOnHours}h power-on · ` : ''}Reallocated: ${d.reallocatedSectors ?? '—'}</small>
                  ${d.warningMessage ? `<small style="color:var(--red)">${esc(d.warningMessage)}</small>` : ''}
                </div>
                <span class="pill ${d.smartStatus === 'PASSED' ? 'ok' : d.smartStatus === 'UNAVAILABLE' ? 'muted' : 'danger'}">${esc(d.smartStatus)}</span>
              </div>`).join('') : '<p class="empty-sm">SMART early-wear drive monitoring (<code>smartctl</code>) runs automatically when deployed on your Raspberry Pi 5 with external USB HDD/SSD.</p>'}
          </div>
        </section>
      </div>
    `;

    $('#health-remount-hdd-btn', root)?.addEventListener('click', () => void triggerExternalDriveRemount(true, 'health'));

    $$('[data-hw-act]', root).forEach((btn) => {
      btn.addEventListener('click', () => {
        const act = btn.dataset.hwAct;
        const labelMap = { 'safe-eject': 'Safely Eject External HDD', 'safe-reboot': 'Safe Reboot Raspberry Pi', 'safe-shutdown': 'Safe Shutdown Raspberry Pi' };
        openActionModal(
          `${labelMap[act]}?`,
          `<p class="form-copy">MyNAS will first sync SHA-256 metadata to BOTH your External HDD and Raspberry Pi disk, flush filesystem buffers, and then execute <strong>${esc(labelMap[act])}</strong>.</p>
           <div class="modal-actions"><button type="button" class="quiet-button" id="cancel-hw">Cancel</button><button type="button" class="primary-button" id="confirm-hw">Sync &amp; Proceed</button></div>`,
          (body, close) => {
            $('#cancel-hw', body).addEventListener('click', close);
            $('#confirm-hw', body).addEventListener('click', async () => {
              try {
                const res = await apiRequest(`/hardware/${act}`, { method: 'POST' });
                close();
                toast(res.message, 'ok');
              } catch (err) { toast(err.message, 'error'); }
            });
          },
        );
      });
    });
    return;
  }

  // Settings, QR Pairing, Plug-and-Play Wi-Fi Manager & Anywhere Remote Access
  const [device, qrInfo, wifiStatus, wifiSaved] = await Promise.all([
    currentUser.role === 'ADMIN' ? apiRequest('/device').catch(() => null) : Promise.resolve(null),
    apiRequest('/onboarding/qr-info').catch(() => null),
    currentUser.role === 'ADMIN' ? apiRequest('/wifi/status').catch(() => null) : Promise.resolve(null),
    currentUser.role === 'ADMIN' ? apiRequest('/wifi/saved').catch(() => []) : Promise.resolve([]),
  ]);
  const originUrl = window.location.origin;
  const qrSvg = qrInfo && window.MyNasQR ? window.MyNasQR.renderQrSvg(qrInfo.deepLink, 190) : '';

  root.innerHTML = `
    <div class="view-header"><div><h1 class="view-title">Wi-Fi, Remote Access, QR Pairing &amp; Settings</h1><p class="view-subtitle">Connect your Raspberry Pi to any Wi-Fi network from your phone/browser, pair family via QR code, and access anywhere over HTTPS.</p></div></div>
    <div class="management-grid">
      <section class="management-card">
        <h2>📱 60-Second Phone Pairing QR Code</h2>
        <p class="form-copy">Family members simply scan this QR code inside the <strong>MyNAS Android / iOS app</strong> to connect automatically over Home Wi-Fi and Remote HTTPS — zero URL typing required.</p>
        <div class="qr-card-wrap">
          <div class="qr-frame">${qrSvg}</div>
          <div style="flex:1;min-width:180px;display:grid;gap:8px">
            <div><strong>Box ID:</strong> <code>${esc(qrInfo?.deviceCode || 'mynas')}</code></div>
            <div><strong>Setup Hotspot:</strong> <code>${esc(qrInfo?.setupHotspotSsid || wifiStatus?.setupHotspotSsid || 'MyNAS-Setup')}</code></div>
            <div><strong>Any-Router Local Name:</strong><br/><small>${esc(qrInfo?.mdnsUrl || 'http://mynas.local:3000')}</small></div>
            <div><strong>Home Wi-Fi IP:</strong><br/><small>${esc(qrInfo?.lanUrl || originUrl)}</small></div>
            <div><strong>Anywhere HTTPS:</strong><br/><small>${esc(qrInfo?.remoteUrl || originUrl)}</small></div>
            <div class="header-actions">
              <button type="button" class="secondary-button sm" id="copy-qr-link-btn">Copy Pairing Link</button>
              <button type="button" class="quiet-button sm" id="print-qr-btn">Print Box Sticker</button>
            </div>
          </div>
        </div>
      </section>

      <section class="management-card">
        <h2>🌐 Anywhere Remote Access (Cloudflare Tunnel)</h2>
        <p class="form-copy">Keep your Raspberry Pi at home. An outbound encrypted Cloudflare Tunnel lets you and your family open MyNAS over HTTPS from any country without router port forwarding or VPN apps.</p>
        ${device ? `
        <form id="remote-form">
          <div class="management-row"><div class="management-row-main"><strong>Device ID</strong><small>${esc(device.deviceId)}</small></div><span class="pill info">${esc(device.remoteAccess?.status || 'not configured')}</span></div>
          <label>Public HTTPS Remote URL (e.g. https://home.yourdomain.com)
            <input name="endpoint" value="${esc(device.remoteAccess?.endpoint || '')}" placeholder="https://home.yourdomain.com" />
          </label>
          <label class="checkbox-inline"><input type="checkbox" name="enabled" ${device.remoteAccess?.enabled ? 'checked' : ''} /> Enable remote access endpoint</label>
          <div class="modal-actions"><button type="submit" class="primary-button sm">Save Remote Config</button></div>
        </form>
        <p class="form-copy" style="margin-top:6px">On your Raspberry Pi, run:</p>
        <pre class="code-block">sudo bash scripts/enable-cloudflare-tunnel.sh &lt;YOUR_CLOUDFLARE_TUNNEL_TOKEN&gt; https://home.yourdomain.com</pre>
        ` : '<p class="empty-sm">Administrator role is required to configure remote access.</p>'}
      </section>
    </div>

    ${wifiStatus ? `
    <section class="panel cleanup-panel">
      <div class="panel-head">
        <div>
          <h2>📶 Raspberry Pi Wi-Fi &amp; Auto-Setup Hotspot (Any-Network Mode)</h2>
          <p class="view-subtitle">Connect your MyNAS Raspberry Pi to any home Wi-Fi directly from here or the Mobile App. If moved to a new home without known Wi-Fi, the Pi automatically broadcasts its private password-protected <code>${esc(wifiStatus.setupHotspotSsid)}</code> hotspot on <code>10.42.0.1</code> after 45 seconds.</p>
        </div>
        <span class="pill ${wifiStatus.hotspotActive ? 'warn' : wifiStatus.connected ? 'ok' : 'muted'}">
          ${wifiStatus.hotspotActive ? '📡 Setup Hotspot Active' : wifiStatus.wifiConnected ? `Wi-Fi: ${esc(wifiStatus.currentSsid || 'Connected')}` : wifiStatus.ethernetConnected ? 'Ethernet Connected' : 'Offline'}
        </span>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:12px;align-items:center;justify-content:space-between;margin-bottom:10px">
        <div style="font-size:12px;color:var(--muted)">
          Current IP: <code>${esc(wifiStatus.ipAddress || '—')}</code> · Any-Router Name: <code>${esc(wifiStatus.mdnsUrl)}</code> · Private Setup SSID: <code>${esc(wifiStatus.setupHotspotSsid)}</code>
          ${wifiStatus.note ? `<br/><span>${esc(wifiStatus.note)}</span>` : ''}
        </div>
        <div class="header-actions">
          <button type="button" class="primary-button sm" id="wifi-scan-btn" ${wifiStatus.wifiControlAvailable ? '' : 'disabled'}>🔍 Scan Nearby Wi-Fi</button>
          <button type="button" class="secondary-button sm" id="wifi-manual-btn" ${wifiStatus.wifiControlAvailable ? '' : 'disabled'}>+ Connect Wi-Fi Manually</button>
          ${wifiStatus.wifiControlAvailable ? (wifiStatus.hotspotActive
            ? '<button type="button" class="quiet-button sm" id="wifi-stop-hs-btn">Stop Setup Hotspot</button>'
            : '<button type="button" class="quiet-button sm" id="wifi-start-hs-btn">Start Setup Hotspot</button>') : ''}
        </div>
      </div>
      <div id="wifi-scan-results" class="management-list"></div>
      ${wifiSaved?.length ? `
      <div style="margin-top:10px;padding-top:10px;border-top:1px solid var(--line)">
        <strong style="font-size:12px">Saved Wi-Fi Networks on This Raspberry Pi</strong>
        <div class="management-list" style="margin-top:6px">
          ${wifiSaved.map((p) => `<div class="management-row"><div class="management-row-main"><strong>📶 ${esc(p.name)}</strong><small>Auto-connect: ${p.autoconnect ? 'Yes' : 'No'}</small></div><button type="button" class="danger-button sm" data-wifi-forget="${esc(p.name)}">Forget</button></div>`).join('')}
        </div>
      </div>` : ''}
    </section>` : ''}

    <section class="panel">
      <div class="panel-head"><h2>Account &amp; Security Preferences</h2></div>
      <div class="management-list">
        <div class="management-row"><div class="management-row-main"><strong>Account</strong><small>${esc(currentUser.displayName)} (@${esc(currentUser.username)})</small></div><button type="button" class="quiet-button sm" id="settings-edit-profile">Edit Profile / OTP</button></div>
        <div class="management-row"><div class="management-row-main"><strong>Password &amp; Sessions</strong><small>Changing your password signs out all other devices immediately.</small></div><button type="button" class="quiet-button sm" id="settings-change-pw">Change Password</button></div>
      </div>
    </section>
  `;

  const openWifiConnectModal = (prefillSsid = '') => {
    openActionModal(
      prefillSsid ? `Connect Raspberry Pi to "${prefillSsid}"` : 'Connect Raspberry Pi to Wi-Fi',
      `<form id="wifi-conn-form">
        <label>Wi-Fi Network Name (SSID)<input name="ssid" value="${esc(prefillSsid)}" placeholder="e.g. JioFiber_5G" required /></label>
        <label>Wi-Fi Password (leave blank only for Open Wi-Fi)<input type="password" name="password" placeholder="Enter Wi-Fi password" /></label>
        <p class="form-copy">If the password is wrong while in Setup Hotspot mode, MyNAS automatically restores its Setup Hotspot so you are never locked out.</p>
        <p class="form-error" id="wc-err"></p>
        <div class="modal-actions"><button type="button" class="quiet-button" id="cancel-wc">Cancel</button><button type="submit" class="primary-button">Connect Wi-Fi</button></div>
      </form>`,
      (body, close) => {
        $('#cancel-wc', body).addEventListener('click', close);
        $('#wifi-conn-form', body).addEventListener('submit', async (e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          $('#wc-err', body).textContent = 'Connecting Raspberry Pi to Wi-Fi (may take 10–20 seconds)...';
          try {
            const out = await apiRequest('/wifi/connect', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ ssid: String(fd.get('ssid')).trim(), password: String(fd.get('password') || '') }),
            });
            close();
            toast(out.message || 'Connected to Wi-Fi!', 'ok');
            renderManagement('settings');
          } catch (err) { $('#wc-err', body).textContent = err.message; }
        });
      },
    );
  };

  $('#wifi-manual-btn', root)?.addEventListener('click', () => openWifiConnectModal(''));
  $('#wifi-scan-btn', root)?.addEventListener('click', async () => {
    const out = $('#wifi-scan-results', root);
    out.innerHTML = '<p class="empty-sm">Scanning nearby Wi-Fi networks...</p>';
    try {
      const nets = await apiRequest('/wifi/scan');
      if (!nets.length) {
        out.innerHTML = '<p class="empty-sm">No nearby Wi-Fi networks detected — use "+ Connect Wi-Fi Manually" to enter a hidden SSID.</p>';
        return;
      }
      out.innerHTML = nets.map((n) => `
        <div class="management-row">
          <div class="management-row-main">
            <strong>📶 ${esc(n.ssid)} ${n.inUse ? '<span class="pill ok">Connected</span>' : ''}</strong>
            <small>Signal: ${n.signal}% · Security: ${esc(n.security)}</small>
          </div>
          <button type="button" class="secondary-button sm" data-wifi-pick="${esc(n.ssid)}">${n.inUse ? 'Reconnect' : 'Connect'}</button>
        </div>`).join('');
      $$('[data-wifi-pick]', out).forEach((btn) => btn.addEventListener('click', () => openWifiConnectModal(btn.dataset.wifiPick)));
    } catch (err) {
      out.innerHTML = `<p class="form-error">${esc(err.message)}</p>`;
    }
  });
  $$('[data-wifi-forget]', root).forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        await apiRequest(`/wifi/saved/${encodeURIComponent(btn.dataset.wifiForget)}`, { method: 'DELETE' });
        toast(`Forgot Wi-Fi "${btn.dataset.wifiForget}"`, 'ok');
        renderManagement('settings');
      } catch (err) { toast(err.message, 'error'); }
    });
  });
  $('#wifi-start-hs-btn', root)?.addEventListener('click', async () => {
    try {
      const out = await apiRequest('/wifi/hotspot/start', { method: 'POST' });
      toast(`Setup Hotspot "${out.ssid}" active at ${out.hotspotIp}`, 'ok');
      renderManagement('settings');
    } catch (err) { toast(err.message, 'error'); }
  });
  $('#wifi-stop-hs-btn', root)?.addEventListener('click', async () => {
    try {
      await apiRequest('/wifi/hotspot/stop', { method: 'POST' });
      toast('Setup Hotspot stopped', 'ok');
      renderManagement('settings');
    } catch (err) { toast(err.message, 'error'); }
  });

  $('#copy-qr-link-btn', root)?.addEventListener('click', async () => {
    await navigator.clipboard.writeText(qrInfo?.deepLink || originUrl).catch(() => {});
    toast('Pairing deep link copied', 'ok');
  });
  $('#print-qr-btn', root)?.addEventListener('click', () => window.print());
  $('#settings-edit-profile', root)?.addEventListener('click', openProfileModal);
  $('#settings-change-pw', root)?.addEventListener('click', () => $('#change-password-modal').showModal());
  $('#remote-form', root)?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    try {
      await apiRequest('/device/remote-access', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: fd.get('enabled') === 'on', endpoint: String(fd.get('endpoint') || '').trim() || undefined }),
      });
      toast('Remote access configuration saved', 'ok');
      renderManagement('settings');
    } catch (err) { toast(err.message, 'error'); }
  });
}

async function triggerExternalDriveRemount(forceRemount = false, refreshKind = 'storage') {
  try {
    toast(forceRemount ? 'Detecting & remounting external USB HDD/SSD...' : 'Scanning for connected external USB HDD/SSD...');
    const res = await apiRequest('/storage/manager/remount', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ forceRemount }),
    });
    toast(res.message || 'External drive mounted and ready!', res.executedOnHardware ? 'ok' : 'info');
    void refreshShellTelemetry();
    if (refreshKind) void renderManagement(refreshKind);
  } catch (err) {
    toast(err.message, 'error');
  }
}

/* ---------------- MASTER ROUTER ---------------- */
async function render() {
  if (!token || !currentUser) return;
  updateActiveNav();
  refreshShellTelemetry();
  const p = currentPage();
  try {
    if (p === 'dashboard') return await renderDashboard();
    if (p === 'photos') return await renderPhotos();
    if (p === 'videos') return await renderVideos();
    if (['files', 'music', 'docs', 'shared', 'favorites', 'trash'].includes(p)) return await renderFilesPage(p);
    return await renderManagement(p);
  } catch (error) {
    showView('dashboard');
    $('#dashboard-view').innerHTML = `<section class="panel"><p class="empty">${esc(error.message)}</p></section>`;
  }
}

function hydrateSession(userObj, initialRecoveryCodes = null) {
  currentUser = userObj;
  $('#login-screen').classList.add('hidden');
  $('#profile-avatar').textContent = (currentUser.displayName || currentUser.username || 'U').slice(0, 1).toUpperCase();
  $('#profile-name').textContent = currentUser.displayName;
  const rolePretty = currentUser.role === 'ADMIN' ? 'Admin' : currentUser.role === 'TEMPORARY_USER' ? 'Guest' : 'Family';
  $('#profile-role').textContent = rolePretty;
  $('#profile-menu-summary').innerHTML = `<strong>${esc(currentUser.displayName)}</strong>@${esc(currentUser.username)} · ${esc(rolePretty)}${currentUser.maskedEmail ? `<br/>${esc(currentUser.maskedEmail)}` : ''}`;

  const isAdmin = currentUser.role === 'ADMIN';
  const isGuest = currentUser.role === 'TEMPORARY_USER';
  const canManageTemp = isAdmin || (currentUser.role === 'FAMILY_USER' && currentUser.permissions?.canCreateTempUsers);

  // Role-Tailored Navigation: clean, zero server-jargon sidebar for Family Members & focused Shared Album view for Temporary Guests
  const setHidden = (sel, val) => { const el = $(sel); if (el) el.hidden = val; };
  setHidden('#family-album-link', isGuest);
  setHidden('#backup-link', isGuest);
  setHidden('#ids-vault-link', isGuest);
  setHidden('#music-link', isGuest);
  setHidden('#docs-link', isGuest);
  setHidden('#favorites-link', isGuest);
  setHidden('#trash-link', isGuest);
  setHidden('#people-heading', isGuest);
  setHidden('#users-link', !canManageTemp);
  setHidden('#share-links-nav', isGuest);
  setHidden('#audit-link', !isAdmin);
  setHidden('#guardian-link', !isAdmin);
  setHidden('#security-link', !isAdmin);
  setHidden('#appliance-heading', isGuest);
  setHidden('#storage-link', isGuest);
  setHidden('#health-link', !isAdmin);
  setHidden('#settings-link', !isAdmin);
  setHidden('#sidebar-storage-mini', isGuest);
  setHidden('#notifications-button', isGuest);
  const guardianFooterBtn = $('#open-guardian-from-notif');
  if (guardianFooterBtn) guardianFooterBtn.hidden = !isAdmin;
  const securityFooterBtn = $('#open-security-from-notif');
  if (securityFooterBtn) securityFooterBtn.hidden = !isAdmin;
  const profileSettingsLink = $('#profile-menu a[href="#settings"]');
  if (profileSettingsLink) profileSettingsLink.hidden = !isAdmin;
  const storageSpan = $('#storage-link span:last-child');
  if (storageSpan) storageSpan.textContent = isAdmin ? 'Storage & Recovery' : 'My Storage & Lock';

  if (currentUser.passwordSetupRequired) {
    $('#password-setup-error').textContent = '';
    $('#password-setup-modal').showModal();
  } else {
    void checkPostLoginGates(initialRecoveryCodes);
  }
}

let activeRecoveryCodesList = [];
let activeRecoveryModalMode = 'initial'; // 'initial' | 'mandatory' | 'manual'

function buildPrintableRecoveryCardHtml(codes) {
  const uname = esc(currentUser?.username || 'Family Admin');
  const issuedDate = new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
  return `<!doctype html><html><head><meta charset="utf-8"><title>MyNAS Emergency Recovery Card</title>
    <style>
      body{font-family:Inter,Arial,sans-serif;padding:32px;max-width:640px;margin:0 auto;color:#162235}
      .card{border:2px solid #1976e9;border-radius:16px;padding:24px}
      h1{margin:0 0 6px;font-size:22px;color:#1976e9}
      .meta{font-size:13px;color:#55657d;margin-bottom:16px}
      .grid{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:18px 0}
      .code{border:1px solid #cbd7e6;border-radius:8px;padding:10px 14px;font-family:monospace;font-size:17px;font-weight:800;letter-spacing:2px;display:flex;justify-content:space-between}
      .code span{color:#7a8ba3;font-size:12px;letter-spacing:0}
      .warn{background:#fff4e5;border:1px solid #f0b565;border-radius:10px;padding:12px;font-size:12.5px;line-height:1.5}
      ul{font-size:13px;line-height:1.55;padding-left:18px}
    </style></head><body><div class="card">
    <h1>🔑 MyNAS Emergency Recovery Card</h1>
    <div class="meta">Family Admin: <strong>@${uname}</strong> · Issued: ${esc(issuedDate)} · 100% Offline (Zero SMS / Email)</div>
    <ul>
      <li><strong>Only for the Family Admin (Owner):</strong> Use one code below on <em>Forgot Password</em> if you ever forget your Admin password.</li>
      <li><strong>Static &amp; Single-Use:</strong> These codes do NOT rotate. Each code stays valid forever until used once (cross off each code after use).</li>
      <li><strong>Keep Safe:</strong> Store this printed card in a secure home cupboard or drawer.</li>
    </ul>
    <div class="grid">${codes.map((c, i) => `<div class="code"><span>#${i + 1}</span>${esc(c)}</div>`).join('')}</div>
    <div class="warn"><strong>Important:</strong> Once these 8 codes are used, regenerate a fresh set of 8 codes inside <b>Device Guardian</b>. MyNAS reminds you at 2 codes remaining and requires regeneration when 1 code remains.</div>
    </div><script>window.print();</script></body></html>`;
}

function showRecoveryCodesInModal(codes, mode) {
  activeRecoveryCodesList = codes;
  activeRecoveryModalMode = mode;
  const modal = $('#owner-recovery-modal');
  const strict = mode === 'initial' || mode === 'mandatory';
  modal.dataset.strict = strict ? 'true' : 'false';
  $('#rc-optional-close').hidden = strict;
  $('#rc-mandatory-step1').hidden = true;
  $('#rc-codes-stage').hidden = false;
  $('#rc-modal-badge').textContent = mode === 'mandatory'
    ? 'Mandatory Regeneration · Step 2 of 2'
    : mode === 'initial'
      ? 'Initial Family Admin Setup · Important'
      : 'Fresh Emergency Recovery Codes';
  $('#rc-modal-badge').className = `pill ${mode === 'mandatory' ? 'danger' : 'info'}`;
  $('#rc-modal-title').textContent = mode === 'mandatory'
    ? '🔑 Save Your 8 New Emergency Recovery Codes'
    : '🔑 Your 8 Emergency Recovery Codes (Family Admin Only)';
  $('#rc-codes-grid').innerHTML = codes.map((c, i) => `
    <div class="rc-code-pill">
      <span class="rc-code-idx">#${i + 1}</span>
      <span>${esc(c)}</span>
    </div>`).join('');
  $('#rc-copy-btn').textContent = '📋 Copy All 8 Codes';
  $('#rc-saved-check').checked = false;
  $('#rc-confirm-btn').disabled = true;
  $('#rc-confirm-btn').textContent = mode === 'mandatory'
    ? '✓ I Saved These 8 New Codes — Unlock MyNAS'
    : '✓ I Saved These 8 Codes — Continue to MyNAS';
  $('#rc-modal-err').textContent = '';
  if (!modal.open) modal.showModal();
}

function openMandatoryRecoveryBlockerModal() {
  activeRecoveryModalMode = 'mandatory';
  activeRecoveryCodesList = [];
  const modal = $('#owner-recovery-modal');
  modal.dataset.strict = 'true';
  $('#rc-optional-close').hidden = true;
  $('#rc-modal-badge').textContent = 'CRITICAL · CANNOT BE IGNORED';
  $('#rc-modal-badge').className = 'pill danger';
  $('#rc-modal-title').textContent = '🚨 Regenerate Recovery Codes Required';
  $('#rc-mandatory-step1').hidden = false;
  $('#rc-codes-stage').hidden = true;
  $('#rc-modal-err').textContent = '';
  if (!modal.open) modal.showModal();
}

async function regenerateAndShowRecoveryCodes(mode = 'manual') {
  try {
    const res = await apiRequest('/auth/recovery-codes/generate', { method: 'POST' });
    showRecoveryCodesInModal(res.codes, mode);
    const banner = $('#recovery-reminder-banner');
    if (banner) banner.hidden = true;
  } catch (err) {
    toast(err.message, 'error');
  }
}

async function checkPostLoginGates(prefetchedInitialCodes = null) {
  const banner = $('#recovery-reminder-banner');
  if (banner) banner.hidden = true;

  if (currentUser?.role === 'ADMIN') {
    if (Array.isArray(prefetchedInitialCodes) && prefetchedInitialCodes.length) {
      showRecoveryCodesInModal(prefetchedInitialCodes, 'initial');
      return;
    }
    try {
      const rc = await apiRequest('/auth/recovery-codes/status');
      // 1. STRICT MANDATORY BLOCKER: Only 1 (or 0) codes left -> cannot ignore or proceed!
      if (rc.initialized && rc.mandatoryRegenerate) {
        openMandatoryRecoveryBlockerModal();
        return;
      }
      // 2. INITIAL ADMIN SETUP: First time Admin signs in without having generated/saved their 8 codes!
      if (!rc.initialized || rc.mustShowInitialSetup) {
        const gen = await apiRequest('/auth/recovery-codes/generate', { method: 'POST' });
        showRecoveryCodesInModal(gen.codes, 'initial');
        return;
      }
      // 3. 2-CODES-LEFT REMINDER: Show persistent warning banner + notification!
      if (rc.reminderLevel === 'low_2_left' && banner) {
        banner.hidden = false;
      }
    } catch {
      // Proceed cleanly
    }
  }
  await checkDriveLockAfterLogin();
}

async function checkDriveLockAfterLogin() {
  try {
    const st = await apiRequest('/drive-lock/status');
    if (st?.enabled && st.locked) {
      promptDriveUnlock(st);
      return;
    }
  } catch {
    // Proceed cleanly
  }
  render();
}

function promptDriveUnlock(statusInfo = {}) {
  const modal = $('#drive-unlock-modal');
  const isAdmin = currentUser?.role === 'ADMIN';
  $('#drive-unlock-title').textContent = `🔒 ${statusInfo.driveLabel || 'Storage Drive'} Locked`;
  $('#drive-unlock-copy').textContent = isAdmin
    ? `Enter the password for ${statusInfo.driveLabel || 'your Seagate HDD / SSD'} once. After you unlock it, all family members can access their files without re-entering the drive password.`
    : `${statusInfo.driveLabel || 'The family storage drive'} is currently locked by the Family Admin.`;
  $('#drive-unlock-error').textContent = '';
  $('#drive-unlock-password').value = '';
  $('#drive-unlock-admin-fields').hidden = !isAdmin;
  $('#drive-unlock-member-wait').hidden = isAdmin;
  $('#drive-unlock-saved-btn').hidden = !isAdmin || !statusInfo.hasSavedPassword;
  $('#open-drive-reset-from-unlock').hidden = !isAdmin;
  if (!modal.open) modal.showModal();
}

function openConfigureDriveLockModal(current) {
  openActionModal(
    'Set Storage Drive Password (Seagate HDD / SSD)',
    `<form id="dl-cfg-form">
      <p class="form-copy">Only the <strong>Family Admin</strong> enters/unlocks this password once — other family members are never asked to re-enter the drive password.</p>
      <label>Drive label<input name="driveLabel" value="${esc(current?.driveLabel || 'Seagate External HDD')}" required /></label>
      <label>Drive password (min 6 chars — you can use the same password you use today)<input type="password" name="password" minlength="6" required /></label>
      <label class="checkbox-inline"><input type="checkbox" name="savePassword" checked /> Save password encrypted inside MyNAS (AES-256-GCM)</label>
      <label class="checkbox-inline"><input type="checkbox" name="autoUnlockOnBoot" checked /> Auto-unlock automatically when Raspberry Pi boots (recommended for family access)</label>
      <p class="form-error" id="dl-cfg-err"></p>
      <div class="modal-actions"><button type="button" class="quiet-button" id="cancel-dlcfg">Cancel</button><button type="submit" class="primary-button">Enable Drive Password</button></div>
    </form>`,
    (body, close) => {
      $('#cancel-dlcfg', body).addEventListener('click', close);
      $('#dl-cfg-form', body).addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        try {
          await apiRequest('/drive-lock/configure', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              driveLabel: String(fd.get('driveLabel') || '').trim(),
              password: String(fd.get('password')),
              savePassword: fd.get('savePassword') === 'on',
              autoUnlockOnBoot: fd.get('autoUnlockOnBoot') === 'on',
            }),
          });
          close();
          toast('Drive password protection enabled!', 'ok');
          renderManagement('storage');
        } catch (err) { $('#dl-cfg-err', body).textContent = err.message; }
      });
    },
  );
}

function openResetDrivePasswordModal() {
  openActionModal(
    'Reset / Change Storage Drive Password',
    `<form id="dl-rst-form">
      <p class="form-copy">Verify either your <b>current drive password</b> OR your <b>Administrator account password</b> (if you forgot the drive password) to set a new drive password.</p>
      <label>Current drive password (if known)<input type="password" name="currentDrivePassword" /></label>
      <label>OR Administrator account password (recovery)<input type="password" name="adminAccountPassword" /></label>
      <label>New drive password (min 6 chars)<input type="password" name="newPassword" minlength="6" required /></label>
      <label class="checkbox-inline"><input type="checkbox" name="savePassword" checked /> Save new password in AES-256-GCM vault</label>
      <p class="form-error" id="dl-rst-err"></p>
      <div class="modal-actions"><button type="button" class="quiet-button" id="cancel-dlrst">Cancel</button><button type="submit" class="primary-button">Reset Drive Password</button></div>
    </form>`,
    (body, close) => {
      $('#cancel-dlrst', body).addEventListener('click', close);
      $('#dl-rst-form', body).addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        try {
          await apiRequest('/drive-lock/reset-password', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              ...(fd.get('currentDrivePassword') ? { currentDrivePassword: String(fd.get('currentDrivePassword')) } : {}),
              ...(fd.get('adminAccountPassword') ? { adminAccountPassword: String(fd.get('adminAccountPassword')) } : {}),
              newPassword: String(fd.get('newPassword')),
              savePassword: fd.get('savePassword') === 'on',
            }),
          });
          close();
          if ($('#drive-unlock-modal').open) $('#drive-unlock-modal').close();
          toast('Drive password reset & unlocked!', 'ok');
          render();
        } catch (err) { $('#dl-rst-err', body).textContent = err.message; }
      });
    },
  );
}

function openProfileModal() {
  $('#profile-edit-name').value = currentUser.displayName || '';
  $('#profile-edit-email').value = currentUser.email || '';
  $('#profile-edit-phone').value = currentUser.phone || '';
  $('#profile-error').textContent = '';
  $('#profile-modal').showModal();
}

/* ---------------- AUTH TABS & EVENT WIRING ---------------- */
function setAuthTab(tab) {
  $$('.login-tab').forEach((btn) => {
    const sel = btn.dataset.authTab === tab;
    btn.classList.toggle('selected', sel);
    btn.setAttribute('aria-selected', String(sel));
  });
  $('#login-form').hidden = tab !== 'password';
  $('#reset-form').hidden = tab !== 'reset';
}

$$('.login-tab').forEach((btn) => btn.addEventListener('click', () => setAuthTab(btn.dataset.authTab)));
$('#go-reset-tab').addEventListener('click', () => setAuthTab('reset'));

$('#login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('#login-error').textContent = '';
  const fd = new FormData(e.currentTarget);
  try {
    const mfaVal = String(fd.get('mfaCode') || '').trim();
    const session = await apiRequest('/auth/login', {
      method: 'POST',
      skipAuthRedirect: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: fd.get('username'),
        password: fd.get('password'),
        ...(mfaVal ? { mfaCode: mfaVal } : {}),
      }),
    });
    saveToken(session.accessToken, $('#remember-me').checked);
    const me = await apiRequest('/auth/me');
    hydrateSession(me);
    toast(`Signed in as ${me.displayName}`, 'ok');
  } catch (err) {
    if (String(err.message || '').includes('MFA_REQUIRED')) {
      $('#login-mfa-wrap').hidden = false;
      $('#login-mfa')?.focus();
    }
    $('#login-error').textContent = err.message;
  }
});

$('#reset-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('#reset-error').textContent = '';
  try {
    const res = await apiRequest('/auth/password/reset-recovery', {
      method: 'POST',
      skipAuthRedirect: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: $('#reset-identifier').value.trim(),
        recoveryCode: $('#reset-code').value.trim(),
        newPassword: $('#reset-new-password').value,
      }),
    });
    e.currentTarget.reset();
    toast(res.message || 'Password reset successfully. Sign in with your new password.', res.mandatoryRegenerate ? 'error' : 'ok');
    setAuthTab('password');
    if (res.message) $('#login-error').textContent = res.message;
  } catch (err) {
    $('#reset-error').textContent = err.message;
  }
});

// Strict non-dismissible Owner Recovery Codes modal wiring
$('#owner-recovery-modal')?.addEventListener('cancel', (e) => {
  if ($('#owner-recovery-modal').dataset.strict === 'true') {
    e.preventDefault();
    toast('You must generate and save your 8 Emergency Recovery Codes before continuing.', 'error');
  }
});
$('#rc-optional-close')?.addEventListener('click', () => {
  if ($('#owner-recovery-modal').dataset.strict !== 'true') {
    $('#owner-recovery-modal').close();
  }
});
$('#rc-generate-now-btn')?.addEventListener('click', () => {
  void regenerateAndShowRecoveryCodes('mandatory');
});
$('#recovery-banner-regen-btn')?.addEventListener('click', () => {
  void regenerateAndShowRecoveryCodes('manual');
});
$('#rc-copy-btn')?.addEventListener('click', async () => {
  if (!activeRecoveryCodesList.length) return;
  const formatted = [
    `MyNAS Family Admin Emergency Recovery Codes (@${currentUser?.username || 'admin'})`,
    'Important: Keep these 8 static single-use codes safe. Do NOT share them.',
    '',
    ...activeRecoveryCodesList.map((c, i) => `${i + 1}. ${c}`),
    '',
    'Once used, regenerate a fresh set of 8 codes inside Device Guardian.',
  ].join('\n');
  try {
    await navigator.clipboard.writeText(formatted);
    $('#rc-copy-btn').textContent = '✓ Copied All 8 Codes!';
    toast('All 8 Emergency Recovery Codes copied to clipboard!', 'ok');
  } catch {
    toast('Select the codes above and copy manually (Ctrl+C)', 'info');
  }
});
$('#rc-print-btn')?.addEventListener('click', () => {
  if (!activeRecoveryCodesList.length) return;
  const w = window.open('', '_blank', 'width=720,height=780');
  if (w) {
    w.document.open();
    w.document.write(buildPrintableRecoveryCardHtml(activeRecoveryCodesList));
    w.document.close();
  } else {
    toast('Allow popups to print your Emergency Recovery Card', 'info');
  }
});
$('#rc-saved-check')?.addEventListener('change', (e) => {
  $('#rc-confirm-btn').disabled = !e.target.checked;
});
$('#rc-confirm-btn')?.addEventListener('click', async () => {
  $('#rc-modal-err').textContent = '';
  try {
    await apiRequest('/auth/recovery-codes/acknowledge', { method: 'POST' });
    const modal = $('#owner-recovery-modal');
    modal.dataset.strict = 'false';
    modal.close();
    const banner = $('#recovery-reminder-banner');
    if (banner) banner.hidden = true;
    toast('Emergency Recovery Codes saved & confirmed!', 'ok');
    await checkDriveLockAfterLogin();
  } catch (err) {
    $('#rc-modal-err').textContent = err.message;
  }
});

// Shell & modal listeners (Desktop open/close collapsible sidebar + Mobile slide-over drawer)
function applyDesktopSidebarState(collapsed) {
  const isMobile = window.innerWidth <= 820;
  $('#app-shell').classList.toggle('sidebar-collapsed', !isMobile && collapsed);
  $('#topbar-brand-mini').hidden = isMobile ? false : !collapsed;
}
let desktopSidebarCollapsed = localStorage.getItem('mynas.sidebarCollapsed') === 'true';
applyDesktopSidebarState(desktopSidebarCollapsed);
window.addEventListener('resize', () => applyDesktopSidebarState(desktopSidebarCollapsed));

$('#menu-toggle').addEventListener('click', () => {
  if (window.innerWidth <= 820) {
    $('#sidebar').classList.toggle('open');
    $('#sidebar-scrim').classList.toggle('open');
  } else {
    desktopSidebarCollapsed = !desktopSidebarCollapsed;
    localStorage.setItem('mynas.sidebarCollapsed', String(desktopSidebarCollapsed));
    applyDesktopSidebarState(desktopSidebarCollapsed);
  }
});
$('#sidebar-close-btn')?.addEventListener('click', () => {
  if (window.innerWidth <= 820) {
    closeMobileSidebar();
  } else {
    desktopSidebarCollapsed = true;
    localStorage.setItem('mynas.sidebarCollapsed', 'true');
    applyDesktopSidebarState(true);
  }
});
$('#mobile-more-btn').addEventListener('click', () => {
  $('#sidebar').classList.add('open');
  $('#sidebar-scrim').classList.add('open');
});
$('#sidebar-scrim').addEventListener('click', closeMobileSidebar);

$('#sidebar-upload-btn').addEventListener('click', () => $('#global-upload-input').click());
$('#mobile-upload-btn').addEventListener('click', () => $('#global-upload-input').click());
$('#global-upload-input').addEventListener('change', (e) => {
  uploadFileList(e.target.files);
  e.target.value = '';
});
$('#pause-upload-btn').addEventListener('click', () => activeUploadController?.togglePause());
$('#cancel-upload-btn').addEventListener('click', () => activeUploadController?.cancel());

// Theme (Dark / Light Mode) toggle
applyTheme(localStorage.getItem('mynas.theme') || 'light');
$('#theme-toggle-btn')?.addEventListener('click', () => {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  applyTheme(next);
  toast(next === 'dark' ? 'Dark Mode enabled' : 'Light Mode enabled');
});

// Multi-select Batch Action Bar controls
$('#batch-clear-btn')?.addEventListener('click', clearGallerySelection);
$('#batch-fav-btn')?.addEventListener('click', async () => {
  const ids = [...selectedGalleryIds];
  if (!ids.length) return;
  let ok = 0;
  for (const id of ids) {
    try { await apiRequest(`/files/${id}/favorite`, { method: 'POST' }); ok += 1; } catch {}
  }
  clearGallerySelection();
  toast(`Added ${ok} item(s) to Favorites`, 'ok');
  render();
});
$('#batch-family-btn')?.addEventListener('click', async () => {
  const ids = [...selectedGalleryIds];
  if (!ids.length) return;
  let ok = 0;
  for (const id of ids) {
    try {
      await apiRequest('/family-album/add', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileId: id }),
      });
      ok += 1;
    } catch {}
  }
  clearGallerySelection();
  toast(ok ? `Added ${ok} item(s) to Family Shared Album!` : 'Only your own photos/videos can be added to Family Album', ok ? 'ok' : 'error');
  render();
});
$('#batch-zip-btn')?.addEventListener('click', async () => {
  const ids = [...selectedGalleryIds];
  if (!ids.length) return;
  await downloadFilesZip(ids);
});
$('#batch-trash-btn')?.addEventListener('click', () => {
  const ids = [...selectedGalleryIds];
  if (!ids.length) return;
  openActionModal(
    `Move ${ids.length} item(s) to Trash?`,
    `<p class="form-copy">Move all <strong>${ids.length} selected item(s)</strong> to Trash? You can restore them anytime from Trash.</p>
     <div class="modal-actions"><button type="button" class="quiet-button" id="cancel-btrash">Cancel</button><button type="button" class="danger-button" id="confirm-btrash">Move to Trash</button></div>`,
    (body, close) => {
      $('#cancel-btrash', body).addEventListener('click', close);
      $('#confirm-btrash', body).addEventListener('click', async () => {
        let ok = 0;
        for (const id of ids) {
          try { await apiRequest(`/files/${id}`, { method: 'DELETE' }); ok += 1; } catch {}
        }
        close();
        clearGallerySelection();
        toast(`Moved ${ok} item(s) to Trash`, 'ok');
        render();
      });
    },
  );
});

$('#refresh-button').addEventListener('click', render);
window.addEventListener('hashchange', () => {
  clearGallerySelection();
  render();
});

let searchTimer;
$('#search-input').addEventListener('input', (e) => {
  $('#clear-search-btn').hidden = !e.target.value;
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    const p = currentPage();
    if (!['files', 'photos', 'videos', 'music', 'docs', 'shared', 'favorites', 'trash'].includes(p)) {
      location.hash = '#files';
    } else {
      render();
    }
  }, 180);
});
$('#clear-search-btn').addEventListener('click', () => {
  $('#search-input').value = '';
  $('#clear-search-btn').hidden = true;
  render();
});

// Dropdowns
$('#profile-menu-button').addEventListener('click', (e) => {
  e.stopPropagation();
  const menu = $('#profile-menu');
  const next = !menu.hidden;
  closeAllDropdowns();
  menu.hidden = next;
  $('#profile-menu-button').setAttribute('aria-expanded', String(!next));
});
$('#notifications-button').addEventListener('click', (e) => {
  e.stopPropagation();
  const menu = $('#notifications-menu');
  const next = !menu.hidden;
  closeAllDropdowns();
  menu.hidden = next;
  if (!next) void loadNotificationsCenter();
});
$('#notifications-menu')?.addEventListener('click', (e) => e.stopPropagation());
$$('[data-notif-filter]').forEach((btn) => {
  btn.addEventListener('click', () => {
    notifFilterMode = btn.dataset.notifFilter;
    renderNotificationsCenter();
  });
});
$('#notif-mark-all-btn')?.addEventListener('click', async () => {
  try {
    await apiRequest('/notifications/read', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ all: true }),
    });
    latestNotificationsCache = latestNotificationsCache.map((n) => ({ ...n, read: true }));
    renderNotificationsCenter();
    toast('All notifications marked as read', 'ok');
  } catch (err) { toast(err.message, 'error'); }
});
$('#notif-clear-read-btn')?.addEventListener('click', async () => {
  try {
    const res = await apiRequest('/notifications/clear', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'read' }),
    });
    latestNotificationsCache = latestNotificationsCache.filter((n) => !n.read);
    renderNotificationsCenter();
    toast(`Cleared ${res.removedCount} read notification(s)`, 'ok');
  } catch (err) { toast(err.message, 'error'); }
});
$('#notif-clear-all-btn')?.addEventListener('click', async () => {
  try {
    const res = await apiRequest('/notifications/clear', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'all' }),
    });
    latestNotificationsCache = [];
    renderNotificationsCenter();
    toast(`Cleared ${res.removedCount} notification(s)`, 'ok');
  } catch (err) { toast(err.message, 'error'); }
});
document.addEventListener('click', closeAllDropdowns);
$('#open-guardian-from-notif')?.addEventListener('click', () => { closeAllDropdowns(); location.hash = '#guardian'; });
$('#open-security-from-notif').addEventListener('click', () => { closeAllDropdowns(); location.hash = '#security'; });
$('#open-profile-modal-btn').addEventListener('click', () => { closeAllDropdowns(); openProfileModal(); });
$('#open-password-modal-btn').addEventListener('click', () => { closeAllDropdowns(); $('#change-password-modal').showModal(); });
$('#logout-button').addEventListener('click', async () => {
  try { await apiRequest('/auth/logout', { method: 'POST' }); } catch {}
  signOut(true);
});

// Dialog close & preview controls
$('#action-modal-close').addEventListener('click', () => $('#action-modal').close());
$('#preview-close').addEventListener('click', () => { stopSlideshow(); $('#preview-stage').innerHTML = ''; $('#preview-modal').close(); });
$('#preview-modal').addEventListener('close', stopSlideshow);
$('#preview-slideshow')?.addEventListener('click', () => toggleSlideshow());
$('#preview-info-btn')?.addEventListener('click', () => {
  const drawer = $('#preview-info-drawer');
  if (drawer) drawer.hidden = !drawer.hidden;
});
$('#preview-prev').addEventListener('click', () => { lightboxIndex = (lightboxIndex - 1 + lightboxList.length) % lightboxList.length; renderLightboxItem(); });
$('#preview-next').addEventListener('click', () => { lightboxIndex = (lightboxIndex + 1) % lightboxList.length; renderLightboxItem(); });
document.addEventListener('keydown', (e) => {
  if (!$('#preview-modal').open) return;
  if (e.key === 'ArrowLeft' && lightboxList.length > 1) { lightboxIndex = (lightboxIndex - 1 + lightboxList.length) % lightboxList.length; renderLightboxItem(); }
  if (e.key === 'ArrowRight' && lightboxList.length > 1) { lightboxIndex = (lightboxIndex + 1) % lightboxList.length; renderLightboxItem(); }
});
$$('[data-close-dialog]').forEach((btn) => btn.addEventListener('click', () => $(`#${btn.dataset.closeDialog}`).close()));

$('#user-role-select').addEventListener('change', updateUserModalFields);
$('#temp-duration-select').addEventListener('change', updateUserModalFields);
$('#temp-add-folder-btn').addEventListener('click', () => {
  const selectEl = $('#temp-folder-select');
  const folderId = selectEl.value;
  if (!folderId) {
    toast('Select one of your folders from the dropdown first', 'error');
    selectEl.focus();
    return;
  }
  const match = ownFoldersForPicker.find((f) => f.id === folderId);
  selectedTempFolders.set(folderId, match?.displayPath || match?.name || folderId);
  selectEl.value = '';
  renderSelectedTempFolderChips();
});
$('#user-quota-gb').addEventListener('input', updateQuotaPoolPreview);
$$('#quota-presets [data-qgb]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const val = btn.dataset.qgb;
    if (val === 'all' && latestFamilyPool) {
      $('#user-quota-gb').value = String(Math.floor((latestFamilyPool.unallocatedBytes || 0) / 1e9));
    } else {
      $('#user-quota-gb').value = val;
    }
    updateQuotaPoolPreview();
  });
});

$('#user-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('#user-error').textContent = '';
  const fd = new FormData(e.currentTarget);
  const tempOnly = $('#user-modal').dataset.tempOnly === 'true';
  const role = tempOnly ? 'TEMPORARY_USER' : fd.get('role');
  const payload = {
    username: String(fd.get('username')).trim(),
    displayName: String(fd.get('displayName')).trim(),
    password: String(fd.get('password')),
    folderEncryptionEnabled: fd.get('folderEncryptionEnabled') === 'on',
    ...(fd.get('email') ? { email: String(fd.get('email')).trim() } : {}),
    ...(fd.get('phone') ? { phone: String(fd.get('phone')).trim() } : {}),
  };

  if (role === 'TEMPORARY_USER') {
    const preset = String(fd.get('durationPreset') || '24');
    if (preset === 'custom') {
      if (!fd.get('expiresAt')) { $('#user-error').textContent = 'Select a custom expiry date & time.'; return; }
      payload.expiresAt = new Date(String(fd.get('expiresAt'))).toISOString();
    } else {
      payload.durationHours = Number(preset);
    }
    const folderIdSet = new Set(selectedTempFolders.keys());
    const directFolderId = String($('#temp-folder-select').value || '').trim();
    if (directFolderId) folderIdSet.add(directFolderId);
    if (folderIdSet.size) payload.sharedFolderIds = [...folderIdSet];
    payload.sharePermission = String(fd.get('sharePermission') || 'DOWNLOAD');
    payload.allowUpload = fd.get('allowUpload') === 'on';
  }

  if (!tempOnly) {
    payload.role = role;
    const quotaGbRaw = String(fd.get('quotaGb') || '').trim();
    if (quotaGbRaw !== '') {
      const gb = Number(quotaGbRaw);
      if (!Number.isFinite(gb) || gb < 0) { $('#user-error').textContent = 'Enter a valid quota in GB.'; return; }
      payload.quotaBytes = Math.round(gb * 1e9);
    }
    if (role === 'FAMILY_USER') {
      payload.permissions = {
        canCreateTempUsers: fd.get('canCreateTempUsers') === 'on',
        canManageOwnTempUsers: fd.get('canManageOwnTempUsers') === 'on',
        canCreateShares: fd.get('canCreateShares') === 'on',
      };
    }
  }

  try {
    await apiRequest(tempOnly ? '/users/temporary' : '/users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    $('#user-modal').close();
    e.currentTarget.reset();
    selectedTempFolders.clear();
    renderSelectedTempFolderChips();
    toast(role === 'TEMPORARY_USER' ? 'Temporary guest created with timeline access' : 'Permanent family member created', 'ok');
    render();
  } catch (err) {
    $('#user-error').textContent = err.message;
  }
});

$('#password-setup-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const fd = new FormData(e.currentTarget);
  const pw = String(fd.get('password'));
  if (pw !== String(fd.get('confirmPassword'))) { $('#password-setup-error').textContent = 'Passwords do not match.'; return; }
  try {
    await apiRequest('/auth/password/setup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: pw }) });
    $('#password-setup-modal').close();
    signOut(false);
    $('#login-error').textContent = 'Password activated! Sign in with your new password.';
  } catch (err) {
    $('#password-setup-error').textContent = err.message;
  }
});

$('#change-password-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const fd = new FormData(e.currentTarget);
  const newPassword = String(fd.get('newPassword'));
  if (newPassword !== String(fd.get('confirmNewPassword'))) { $('#change-password-error').textContent = 'New passwords do not match.'; return; }
  try {
    await apiRequest('/auth/password/change', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ currentPassword: String(fd.get('currentPassword')), newPassword }),
    });
    $('#change-password-modal').close();
    signOut(false);
    toast('Password updated. Sign in with your new password.', 'ok');
  } catch (err) {
    $('#change-password-error').textContent = err.message;
  }
});

$('#profile-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const fd = new FormData(e.currentTarget);
  try {
    const updated = await apiRequest('/auth/profile', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        displayName: String(fd.get('displayName')).trim(),
        email: String(fd.get('email') || '').trim(),
        phone: String(fd.get('phone') || '').trim(),
      }),
    });
    $('#profile-modal').close();
    hydrateSession(updated);
    toast('Profile & OTP contact updated', 'ok');
  } catch (err) {
    $('#profile-error').textContent = err.message;
  }
});

// Drive unlock modal form listeners
$('#drive-unlock-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('#drive-unlock-error').textContent = '';
  const fd = new FormData(e.currentTarget);
  try {
    await apiRequest('/drive-lock/unlock', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        password: String(fd.get('password') || ''),
        savePassword: fd.get('savePassword') === 'on',
        autoUnlockOnBoot: fd.get('autoUnlockOnBoot') === 'on',
      }),
    });
    $('#drive-unlock-modal').close();
    toast('Storage drive unlocked!', 'ok');
    render();
  } catch (err) {
    $('#drive-unlock-error').textContent = err.message;
  }
});
$('#drive-unlock-saved-btn').addEventListener('click', async () => {
  $('#drive-unlock-error').textContent = '';
  try {
    await apiRequest('/drive-lock/unlock', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ useSaved: true }),
    });
    $('#drive-unlock-modal').close();
    toast('Drive unlocked using saved encrypted vault password!', 'ok');
    render();
  } catch (err) {
    $('#drive-unlock-error').textContent = err.message;
  }
});
$('#open-drive-reset-from-unlock').addEventListener('click', () => {
  $('#drive-unlock-modal').close();
  openResetDrivePasswordModal();
});
$('#drive-unlock-recheck-btn').addEventListener('click', async () => {
  try {
    const st = await apiRequest('/drive-lock/status');
    if (!st?.enabled || !st.locked) {
      $('#drive-unlock-modal').close();
      toast('Storage drive is unlocked! Loading your files...', 'ok');
      render();
    } else {
      toast('Drive is still locked — waiting for Family Admin to unlock it.', 'error');
    }
  } catch (err) {
    toast(err.message, 'error');
  }
});

// Factory 60-second claim onboarding + First-Time Home Wi-Fi Setup
$('#setup-wifi-select')?.addEventListener('change', (e) => {
  if (e.target.value) $('#setup-wifi-ssid').value = e.target.value;
});
$('#setup-wifi-scan-btn')?.addEventListener('click', async () => {
  const msg = $('#setup-wifi-msg');
  msg.textContent = 'Scanning nearby Wi-Fi networks...';
  try {
    const claimCode = ($('#claim-code-input')?.value || '').trim();
    const nets = await apiRequest('/wifi/setup/scan', {
      method: 'POST',
      skipAuthRedirect: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...(claimCode ? { claimCode } : {}) }),
    });
    const sel = $('#setup-wifi-select');
    sel.innerHTML = `<option value="">-- Found ${nets.length} Wi-Fi network(s) --</option>${nets.map((n) => `<option value="${esc(n.ssid)}">📶 ${esc(n.ssid)} (${n.signal}% · ${esc(n.security)})</option>`).join('')}`;
    msg.textContent = nets.length ? 'Select your Home Wi-Fi above and enter its password.' : 'No networks returned — type your Wi-Fi name manually below.';
  } catch (err) {
    msg.textContent = err.message;
  }
});
$('#setup-wifi-connect-btn')?.addEventListener('click', async () => {
  const msg = $('#setup-wifi-msg');
  const ssid = ($('#setup-wifi-ssid').value || $('#setup-wifi-select').value || '').trim();
  const password = $('#setup-wifi-pass').value || '';
  const claimCode = ($('#claim-code-input')?.value || '').trim();
  if (!ssid) { msg.textContent = 'Choose or type your Home Wi-Fi name first.'; return; }
  msg.textContent = `Connecting MyNAS Box to "${ssid}"...`;
  try {
    const out = await apiRequest('/wifi/setup/connect', {
      method: 'POST',
      skipAuthRedirect: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ssid, password, ...(claimCode ? { claimCode } : {}) }),
    });
    msg.textContent = out.message || `Connected to "${ssid}"! Switch your phone back to Home Wi-Fi and open your MyNAS URL.`;
  } catch (err) {
    msg.textContent = err.message;
  }
});

$('#claim-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('#claim-error').textContent = '';
  const fd = new FormData(e.currentTarget);
  try {
    const res = await apiRequest('/onboarding/claim', {
      method: 'POST',
      skipAuthRedirect: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        applianceName: String(fd.get('applianceName') || '').trim(),
        username: String(fd.get('username') || '').trim(),
        displayName: String(fd.get('displayName') || '').trim(),
        password: String(fd.get('password')),
        ...(fd.get('email') ? { email: String(fd.get('email')).trim() } : {}),
        ...(fd.get('phone') ? { phone: String(fd.get('phone')).trim() } : {}),
        ...(fd.get('claimCode') ? { claimCode: String(fd.get('claimCode')).trim() } : {}),
      }),
    });
    saveToken(res.accessToken, true);
    $('.login-tabs').hidden = false;
    $('#claim-form').hidden = true;
    hydrateSession(res.user, res.initialRecoveryCodes || null);
    toast(`Welcome! ${res.applianceName} is ready. Save your 8 Emergency Recovery Codes now.`, 'ok');
  } catch (err) {
    $('#claim-error').textContent = err.message;
  }
});

// Bootstrap existing session or 60-second fresh appliance claim wizard
if (token) {
  apiRequest('/auth/me').then(hydrateSession).catch(() => signOut(false));
} else {
  apiRequest('/wifi/setup/info', { skipAuthRedirect: true }).then((st) => {
    if (st?.needsSetup) {
      $('.login-tabs').hidden = true;
      $('#login-form').hidden = true;
      $('#reset-form').hidden = true;
      $('#claim-form').hidden = false;
      $('#claim-banner').textContent = `New MyNAS Box (${st.deviceCode}) detected! ${st.hotspotActive ? 'Connect it to your Home Wi-Fi below, then create your Family Admin account.' : 'Create your Family Admin account to finish 60-second setup.'}`;
      $('#claim-code-wrap').hidden = !st.claimCodeRequired;
      $('#setup-wifi-box').hidden = !st.wifiControlAvailable;
    }
  }).catch(() => {});
}
