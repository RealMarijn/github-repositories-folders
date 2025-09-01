// GitHub Repository Folders - Content Script
// Injects UI on https://github.com/<user>?tab=repositories to organize repos into folders.

(() => {
  // Simple cross-browser storage
  const ext = typeof browser !== 'undefined' ? browser : chrome;
  const log = (...args) => console.debug('[GH Folders]', ...args);

  // Settings: stored in local under key 'settings' => { syncEnabled: boolean }
  async function getSettings() {
    try {
      const res = await new Promise(resolve => ext.storage.local.get(['settings'], d => resolve(d || {})));
      const s = res && res.settings ? res.settings : {};
      return { syncEnabled: !!s.syncEnabled };
    } catch {
      return { syncEnabled: false };
    }
  }

  // --- Utilities ---
  const bySel = s => document.querySelector(s);
  const bySelAll = s => Array.from(document.querySelectorAll(s));

  function getViewedUsername() {
    // URL can be /<user>?tab=repositories or /<org>?tab=repositories
    const m = location.pathname.match(/^\/([^/]+)(?:\/)?$/);
    // If you visit https://github.com/<user>?tab=repositories, pathname is '/<user>'
    const hasRepoTab = new URLSearchParams(location.search).get('tab') === 'repositories';
    if (m && hasRepoTab) return m[1];
    // Fallback: use meta or profile name for robustness
    const meta = document.querySelector('meta[name="user-login"]');
    if (meta && hasRepoTab) return meta.getAttribute('content');
    return null;
  }

  async function storageGetMerged(key, settings) {
    // Merge sync + local (local wins). If sync disabled or unavailable, return local only.
    const hasSync = !!(ext.storage && ext.storage.sync);
    const wantSync = settings?.syncEnabled && hasSync;
    try {
      const [localData, syncData] = await Promise.all([
        new Promise(resolve => ext.storage.local.get(key ? [key] : null, d => resolve(d || {}))),
        wantSync ? new Promise(resolve => ext.storage.sync.get(key ? [key] : null, d => resolve(d || {}))) : Promise.resolve({})
      ]);
      const merged = { ...syncData, ...localData };
      return key ? merged[key] : merged;
    } catch (e) {
      console.warn('storage get merged failed', e);
      return key ? undefined : {};
    }
  }

  async function storageSetBoth(obj, settings) {
    // Always write to local; optionally mirror to sync
    try {
      await new Promise(resolve => ext.storage.local.set(obj, () => resolve()));
    } catch (e) {
      console.warn('storage local set failed', e);
    }
    try {
      if (settings?.syncEnabled && ext.storage && ext.storage.sync) {
        await new Promise(resolve => ext.storage.sync.set(obj, () => resolve()));
      }
    } catch (e) {
      console.warn('storage sync set failed', e);
    }
  }

  function debounce(fn, ms) {
    let t; return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
  }

  // --- Page detection ---
  function isRepositoriesTab() {
    return new URLSearchParams(location.search).get('tab') === 'repositories';
  }

  // GitHub frequently re-renders; use a root observer and idempotent inject
  const init = debounce(async () => {
    if (!isRepositoriesTab()) return;
    const username = getViewedUsername();
    if (!username) { log('No username detected on this page.'); return; }

    const list = getListRoot();
    if (!list) { log('Repo list root not found'); return; }
    else { log('Repo list root found:', list.id || list.tagName); }

  // Load user-specific state
  log('Initializing for user:', username);
    const settings = await getSettings();
    const stored = (await storageGetMerged(username, settings)) || { folders: [], repoToFolder: {}, collapsedFolders: [] };
    const state = {
      username,
      folders: Array.isArray(stored.folders) ? stored.folders : [],
      repoToFolder: stored.repoToFolder || {},
      collapsed: new Set(Array.isArray(stored.collapsedFolders) ? stored.collapsedFolders : []),
      _lastRenderSig: null,
      _settings: settings,
    };

  // Ensure no legacy toolbar remains
    const oldToolbar = bySel('#gh-folders-toolbar');
    if (oldToolbar) oldToolbar.remove();
  // Ensure buttons on each repo
    injectRepoButtons(state);
  // Render grouping
  renderFolders(state);
  // Observe only the repo list for changes, not the whole document
  setupListObserver(state);
  }, 150);

  // --- UI Injection ---
  function getListRoot() {
    return (
      bySel('ul[data-testid="user-repositories-list"]') ||
      bySel('#user-repositories-list') ||
      bySel('div#user-repositories-list')
    );
  }

  function getRepoItems() {
    const root = getListRoot();
    if (!root) return [];
    return Array.from(root.querySelectorAll('li[itemprop="owns"]'));
  }

  function injectTopControls(state) {
    if (bySel('#gh-folders-toolbar')) return;

    const container = document.createElement('div');
    container.id = 'gh-folders-toolbar';
  container.style.display = 'flex';
  container.style.gap = '8px';
  container.style.alignItems = 'center';
  container.style.margin = '8px 0 12px 0';
  container.style.padding = '8px 10px';
  container.style.borderRadius = '6px';
  container.style.border = '1px solid var(--borderColor-default, #30363d)';
  container.style.background = 'var(--bgColor-muted, #0d1117)';
  container.style.color = 'var(--fgColor-default, #c9d1d9)';

    const addBtn = document.createElement('button');
    addBtn.textContent = 'New folder';
    addBtn.className = 'btn btn-sm';
    addBtn.onclick = async () => {
      const name = prompt('Folder name');
      if (!name) return;
      const trimmed = name.trim();
      if (!trimmed) return;
      if (state.folders.includes(trimmed)) return;
      state.folders.push(trimmed);
      await persist(state);
      renderFolders(state);
      injectRepoButtons(state);
    };

    const resetBtn = document.createElement('button');
    resetBtn.textContent = 'Reset view';
    resetBtn.className = 'btn btn-sm';
    resetBtn.onclick = async () => {
      // Expand all folders and force a re-render
      state.collapsed = new Set();
      await persist(state);
      renderFolders(state, { force: true });
      injectRepoButtons(state);
    };

    container.appendChild(addBtn);
    container.appendChild(resetBtn);

    const listRoot = getListRoot();
    const parent = listRoot?.parentElement || bySel('div.container-xl');
    if (parent && listRoot && parent.contains(listRoot) && parent.insertBefore) {
      parent.insertBefore(container, listRoot);
    } else if (parent) {
      parent.prepend(container);
    } else {
      document.body.prepend(container);
    }
  }

  function injectRepoButtons(state) {
  const items = getRepoItems();
  log('Inject repo buttons, items:', items.length);
    items.forEach(li => {
      if (li.querySelector('.gh-folder-add-btn')) return;
      const head = li.querySelector('div.d-flex') || li;
      const repoName = li.querySelector('a[itemprop="name codeRepository"]')?.textContent?.trim();
      if (!repoName) return;

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.textContent = 'Add to folder';
  btn.title = 'Add to folder';
      btn.className = 'btn btn-sm gh-folder-add-btn';
      btn.style.marginLeft = '6px';
      btn.addEventListener('click', e => {
        e.stopPropagation();
        showFolderPopup(e.currentTarget, state, repoName);
      });
      head.appendChild(btn);
    });
  }

  async function persist(state) {
    await storageSetBoth({
      [state.username]: {
        folders: state.folders,
  repoToFolder: state.repoToFolder,
  collapsedFolders: Array.from(state.collapsed || []),
      },
    }, state._settings);
  }

  function showFolderPopup(anchorEl, state, repoName) {
    const existing = bySel('#gh-folder-popup');
    if (existing) existing.remove();

    const popup = document.createElement('div');
    popup.id = 'gh-folder-popup';
    popup.style.position = 'absolute';
  popup.style.background = 'var(--bgColor-overlay, #161b22)';
  popup.style.border = '1px solid var(--borderColor-default, #30363d)';
  popup.style.boxShadow = '0 4px 12px rgba(0,0,0,0.4)';
    popup.style.borderRadius = '6px';
    popup.style.padding = '10px';
    popup.style.zIndex = '9999';
    popup.style.minWidth = '220px';
  popup.style.color = 'var(--fgColor-default, #c9d1d9)';

    const title = document.createElement('div');
    title.textContent = `Add "${repoName}" to folders`;
    title.style.fontWeight = '600';
    title.style.marginBottom = '8px';
    popup.appendChild(title);

    const current = state.repoToFolder[repoName] || null;

    // None option
    const noneLabel = document.createElement('label');
    noneLabel.style.display = 'flex'; noneLabel.style.alignItems = 'center'; noneLabel.style.gap = '8px'; noneLabel.style.margin = '4px 0';
    const noneRadio = document.createElement('input');
    noneRadio.type = 'radio'; noneRadio.name = 'gh-folder-choice'; noneRadio.checked = current === null || current === undefined;
  noneRadio.addEventListener('change', async () => {
      if (noneRadio.checked) {
        delete state.repoToFolder[repoName];
        await persist(state);
        renderFolders(state);
        injectRepoButtons(state);
    popup.remove();
      }
    });
    noneLabel.appendChild(noneRadio);
    noneLabel.appendChild(document.createTextNode('None'));
    popup.appendChild(noneLabel);

    state.folders.forEach(folder => {
      const label = document.createElement('label');
      label.style.display = 'flex';
      label.style.alignItems = 'center';
      label.style.gap = '8px';
      label.style.margin = '4px 0';
      const rb = document.createElement('input');
      rb.type = 'radio';
      rb.name = 'gh-folder-choice';
      rb.checked = current === folder;
    rb.addEventListener('change', async () => {
        if (rb.checked) {
          state.repoToFolder[repoName] = folder;
          await persist(state);
          renderFolders(state);
          injectRepoButtons(state);
      popup.remove();
        }
      });
      label.appendChild(rb);
      label.appendChild(document.createTextNode(folder));
      popup.appendChild(label);
    });

    const addRow = document.createElement('div');
    addRow.style.display = 'flex';
    addRow.style.gap = '6px';
    addRow.style.marginTop = '8px';
    const input = document.createElement('input');
  input.type = 'text';
  input.placeholder = 'New folder name';
  input.className = 'form-control form-control-sm';
  input.style.background = 'var(--bgColor-input, #0d1117)';
  input.style.color = 'var(--fgColor-default, #c9d1d9)';
  input.style.border = '1px solid var(--borderColor-default, #30363d)';
    const add = document.createElement('button');
    add.textContent = 'Add';
    add.className = 'btn btn-sm';
    add.addEventListener('click', async () => {
      const name = input.value.trim();
      if (!name) return;
      if (!state.folders.includes(name)) {
        state.folders.push(name);
      }
      state.repoToFolder[repoName] = name;
      await persist(state);
      renderFolders(state);
      injectRepoButtons(state);
      // Close popup after assignment
      popup.remove();
    });
    addRow.appendChild(input);
    addRow.appendChild(add);
    popup.appendChild(addRow);

    document.body.appendChild(popup);
    positionPopup(anchorEl, popup);

    setTimeout(() => {
      function onDocClick(ev) {
        if (!popup.contains(ev.target)) {
          popup.remove();
          document.removeEventListener('mousedown', onDocClick);
        }
      }
      document.addEventListener('mousedown', onDocClick);
    });
  }

  function positionPopup(anchor, popup) {
    const r = anchor.getBoundingClientRect();
    const scrollX = window.scrollX || document.documentElement.scrollLeft;
    const scrollY = window.scrollY || document.documentElement.scrollTop;
    let left = r.right + scrollX + 6;
    let top = r.top + scrollY;
    const approxW = 260; const approxH = 240;
    if (left + approxW > scrollX + window.innerWidth) {
      left = r.left + scrollX - approxW - 6;
    }
    if (top + approxH > scrollY + window.innerHeight) {
      top = r.bottom + scrollY - approxH;
    }
    popup.style.left = `${left}px`;
    popup.style.top = `${top}px`;
  }

  function renderFolders(state, opts = {}) {
  const list = getListRoot();
    if (!list) return;

    // Gather current repo items
  const items = getRepoItems();
  log('Render folders, repos found:', items.length, 'folders:', state.folders.length);

    // Skip redundant renders using a simple signature unless forced
    const names = items.map(li => li.querySelector('a[itemprop="name codeRepository"]')?.textContent?.trim()).filter(Boolean).sort();
    const sig = JSON.stringify({ n: names, f: state.folders, m: state.repoToFolder });
    if (!opts.force && state._lastRenderSig === sig) {
      return;
    }
    state._lastRenderSig = sig;
    const repoMap = new Map();
    items.forEach(li => {
      const name = li.querySelector('a[itemprop="name codeRepository"]')?.textContent?.trim();
      if (name) repoMap.set(name, li);
    });

  // Remove existing folder groups
  list.querySelectorAll('.gh-folder-group').forEach(n => n.remove());

    // Pull repo items out of the list to re-insert under groups
    items.forEach(li => li.remove());

    // Build grouped structure
    const used = new Set();
  state.folders.forEach(folder => {
  const group = document.createElement('div');
      group.className = 'gh-folder-group';
      group.style.margin = '16px 0 8px 0';
      group.style.padding = '0';

      const head = document.createElement('div');
      head.style.display = 'flex';
      head.style.alignItems = 'center';
      head.style.gap = '8px';
      head.style.background = 'var(--bgColor-muted, #0d1117)';
      head.style.border = '1px solid var(--borderColor-default, #30363d)';
      head.style.borderRadius = '6px';
      head.style.padding = '6px 10px';
      head.style.color = 'var(--fgColor-default, #c9d1d9)';
      head.style.cursor = 'pointer';
  const caret = document.createElement('span'); caret.textContent = state.collapsed?.has(folder) ? '▸' : '▾';
      const icon = document.createElement('span'); icon.textContent = '📁';
  const title = document.createElement('span'); title.style.fontWeight = '600';
      const del = document.createElement('button'); del.textContent = '×'; del.title = 'Delete folder'; del.className = 'btn btn-sm'; del.style.marginLeft = 'auto';
      del.addEventListener('click', async () => {
        if (!confirm(`Delete folder "${folder}"? (Repos become unfoldered)`)) return;
        state.folders = state.folders.filter(f => f !== folder);
        for (const [repo, f] of Object.entries(state.repoToFolder)) {
          if (f === folder) {
            delete state.repoToFolder[repo];
          }
        }
        if (state.collapsed) state.collapsed.delete(folder);
        await persist(state);
        renderFolders(state);
        injectRepoButtons(state);
      });
      head.appendChild(caret); head.appendChild(icon); head.appendChild(title); head.appendChild(del);
      group.appendChild(head);

  const ul = document.createElement('ul');
      ul.style.listStyle = 'none';
      ul.style.margin = '6px 0 0 22px';
      ul.style.padding = '0';
      ul.style.color = 'var(--fgColor-default, #c9d1d9)';
      const repos = Object.entries(state.repoToFolder)
        .filter(([, f]) => f === folder)
        .map(([repo]) => repo)
        .sort((a, b) => a.localeCompare(b));
      // Present repos on this page
      repos.forEach(name => {
        const li = repoMap.get(name);
        if (li && !used.has(name)) { ul.appendChild(li); used.add(name); }
      });
      // Synthetic items for repos on other pages
      const missing = repos.filter(name => !used.has(name));
      if (missing.length) {
        missing.forEach(name => {
          const li = document.createElement('li');
          li.className = 'gh-folder-synthetic';
          li.style.padding = '8px 0';
          const a = document.createElement('a');
          a.href = `https://github.com/${state.username}/${name}`;
          a.textContent = name;
          a.style.color = 'var(--fgColor-accent, #58a6ff)';
          a.style.fontWeight = '600';
          a.target = '_self';
          const note = document.createElement('span');
          note.textContent = ' • on another page';
          note.style.color = '#8b949e';
          note.style.marginLeft = '6px';
          li.appendChild(a); li.appendChild(note);
          ul.appendChild(li);
        });
      }
      // Set title with count
      title.textContent = `${folder} (${repos.length})`;
      // Collapsible behavior
      const isCollapsed = state.collapsed?.has(folder);
      ul.style.display = isCollapsed ? 'none' : '';
      head.addEventListener('click', async (e) => {
        if (e.target === del) return;
        const collapsed = state.collapsed || new Set();
        if (ul.style.display === 'none') {
          ul.style.display = '';
          caret.textContent = '▾';
          collapsed.delete(folder);
        } else {
          ul.style.display = 'none';
          caret.textContent = '▸';
          collapsed.add(folder);
        }
        state.collapsed = collapsed;
        await persist(state);
      });

      group.appendChild(ul);
      list.appendChild(group);
    });

    // Unfoldered
    const ungrouped = items.filter(li => {
      const name = li.querySelector('a[itemprop="name codeRepository"]')?.textContent?.trim();
      return name && !used.has(name);
    });
    if (ungrouped.length) {
      const group = document.createElement('div');
      group.className = 'gh-folder-group';
      group.style.margin = '16px 0 8px 0';
      group.style.padding = '0';
      const head = document.createElement('div');
      head.style.display = 'flex'; head.style.alignItems = 'center'; head.style.gap = '8px';
      head.style.background = 'var(--bgColor-muted, #0d1117)'; head.style.border = '1px solid var(--borderColor-default, #30363d)'; head.style.borderRadius = '6px'; head.style.padding = '6px 10px'; head.style.color = 'var(--fgColor-default, #c9d1d9)';
      head.style.cursor = 'pointer';
      const caret = document.createElement('span'); caret.textContent = '▾';
      const icon = document.createElement('span'); icon.textContent = '🗂️';
      const title = document.createElement('span'); title.textContent = 'Unfoldered'; title.style.fontWeight = '600';
      head.appendChild(caret); head.appendChild(icon); head.appendChild(title);
      group.appendChild(head);
      const ul = document.createElement('ul'); ul.style.listStyle = 'none'; ul.style.margin = '6px 0 0 22px'; ul.style.padding = '0';
      ungrouped.forEach(li => ul.appendChild(li));
      head.addEventListener('click', () => {
        if (ul.style.display === 'none') { ul.style.display = ''; caret.textContent = '▾'; }
        else { ul.style.display = 'none'; caret.textContent = '▸'; }
      });
      group.appendChild(ul);
      list.appendChild(group);
    }
  }

  // Observe only the repos list; avoid spamming with full-document observers
  let listObserver;
  function setupListObserver(state) {
    const root = getListRoot();
    if (!root) return;
    if (listObserver) listObserver.disconnect();
    listObserver = new MutationObserver(debounce(() => {
      injectRepoButtons(state);
      renderFolders(state);
    }, 300));
    listObserver.observe(root, { childList: true, subtree: true });
  }

  window.addEventListener('popstate', init);
  window.addEventListener('load', init);
  document.addEventListener('pjax:end', init, true);
  document.addEventListener('turbo:render', init, true);
  // Apply updates when storage changes (e.g., after Import via popup)
  try {
    (typeof browser !== 'undefined' ? browser : chrome).storage.onChanged.addListener((changes, area) => {
      if (area !== 'local' && area !== 'sync') return;
      const user = getViewedUsername();
      if (!user) return;
      if (Object.prototype.hasOwnProperty.call(changes, user)) {
        log('Storage changed for user; re-rendering');
        init();
      }
      if (Object.prototype.hasOwnProperty.call(changes, 'settings')) {
        log('Settings changed; re-initializing');
        init();
      }
    });
  } catch {}
  init();
})();
