(function(){
  const ext = typeof browser !== 'undefined' ? browser : chrome;

  async function getAllStorage() {
    return new Promise(resolve => {
      try {
        ext.storage.local.get(null, data => resolve(data || {}));
      } catch { resolve({}); }
    });
  }
  async function setAllStorage(obj) {
    return new Promise(resolve => {
      try { ext.storage.local.set(obj, () => resolve()); } catch { resolve(); }
    });
  }
  function download(filename, data) {
    const url = 'data:application/json;charset=utf-8,' + encodeURIComponent(data);
    const fallback = () => { const a = document.createElement('a'); a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove(); };
    try {
      if (ext.downloads && ext.downloads.download) {
        const p = ext.downloads.download({ url, filename, saveAs: true, conflictAction: 'overwrite' });
        if (p && typeof p.then === 'function') p.catch(() => fallback());
      } else { fallback(); }
    } catch { fallback(); }
  }
  function nowISO(){ return new Date().toISOString().replace(/[:]/g, '-'); }

  // Settings: sync toggle
  async function getSettings() {
    try {
      const res = await new Promise(resolve => ext.storage.local.get(['settings'], d => resolve(d || {})));
      return res.settings || { syncEnabled: false };
    } catch { return { syncEnabled: false }; }
  }
  async function setSettings(settings) {
    return new Promise(resolve => {
      try { ext.storage.local.set({ settings }, () => resolve()); } catch { resolve(); }
    });
  }

  // Initialize sync toggle
  (async () => {
    const el = document.getElementById('syncToggle');
    if (!el) return;
    const s = await getSettings();
    el.checked = !!s.syncEnabled;
    el.addEventListener('change', async () => {
      await setSettings({ syncEnabled: !!el.checked });
  const statusEl = document.getElementById('syncStatus');
  if (statusEl) statusEl.textContent = el.checked ? 'Sync enabled' : 'Sync disabled';
    });
  })();

  document.getElementById('exportBtn').addEventListener('click', async () => {
    const data = await getAllStorage();
    const filtered = {};
    for (const [key, val] of Object.entries(data)) {
      if (val && typeof val === 'object' && (Array.isArray(val.folders) || val.repoToFolder)) {
        filtered[key] = {
          folders: Array.isArray(val.folders) ? val.folders : [],
          repoToFolder: val.repoToFolder || {},
          collapsedFolders: Array.isArray(val.collapsedFolders) ? val.collapsedFolders : [],
        };
      }
    }
    const payload = JSON.stringify({ meta:{ name:'github-repository-folders', version:1 }, data: filtered }, null, 2);
    download(`github-folders-export-${nowISO()}.json`, payload);
  });

  document.getElementById('importBtn').addEventListener('click', async () => {
    const file = document.getElementById('importFile').files?.[0];
    if (!file) return;
    let parsed;
    try { parsed = JSON.parse(await file.text()); } catch { alert('Invalid JSON'); return; }
    const incoming = parsed?.data ?? parsed;
    if (!incoming || typeof incoming !== 'object') { alert('Invalid format'); return; }
    const current = await getAllStorage();

    for (const [user, val] of Object.entries(incoming)) {
      if (!val || typeof val !== 'object') continue;
      const incFolders = Array.isArray(val.folders) ? val.folders : [];
      const incMap = (val.repoToFolder && typeof val.repoToFolder === 'object') ? val.repoToFolder : {};
      const incCollapsed = Array.isArray(val.collapsedFolders) ? val.collapsedFolders : [];

      const existing = current[user] || { folders: [], repoToFolder: {}, collapsedFolders: [] };
      const exFolders = Array.isArray(existing.folders) ? existing.folders : [];
      const exMap = (existing.repoToFolder && typeof existing.repoToFolder === 'object') ? existing.repoToFolder : {};
      const exCollapsed = Array.isArray(existing.collapsedFolders) ? existing.collapsedFolders : [];

      // Merge folders: keep existing order, append any incoming that don't exist
      const folderSet = new Set(exFolders);
      const mergedFolders = exFolders.slice();
      for (const f of incFolders) { if (typeof f === 'string' && !folderSet.has(f)) { folderSet.add(f); mergedFolders.push(f); } }

      // Merge repo assignments: existing wins on conflicts
      const mergedMap = { ...exMap };
      for (const [repo, folder] of Object.entries(incMap)) {
        if (!(repo in mergedMap) && typeof folder === 'string') {
          mergedMap[repo] = folder;
          if (!folderSet.has(folder)) { folderSet.add(folder); mergedFolders.push(folder); }
        }
      }

      // Merge collapsed folders: union (keep existing + add incoming)
      const collapsedSet = new Set(exCollapsed);
      for (const f of incCollapsed) { if (typeof f === 'string') collapsedSet.add(f); }
      const mergedCollapsed = Array.from(collapsedSet);

      current[user] = {
        folders: mergedFolders,
        repoToFolder: mergedMap,
        collapsedFolders: mergedCollapsed,
      };
    }
    await setAllStorage(current);
    alert('Import complete. Reload any open GitHub tabs to apply.');
  });

  document.getElementById('viewData').addEventListener('click', async () => {
    const data = await getAllStorage();
    const el = document.getElementById('dataView');
    el.textContent = JSON.stringify(data, null, 2);
    el.hidden = false;
  });
})();
