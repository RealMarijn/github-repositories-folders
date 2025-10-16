(function(){
  const ext = typeof browser !== 'undefined' ? browser : chrome;

  function openOptions() {
    try {
      if (ext?.runtime?.openOptionsPage) {
        const ret = ext.runtime.openOptionsPage();
        if (ret && typeof ret.then === 'function') {
          ret.then(() => window.close()).catch(() => {
            try {
              if (ext?.tabs?.create && ext?.runtime?.getURL) {
                ext.tabs.create({ url: ext.runtime.getURL('options.html') });
              }
            } finally {
              setTimeout(() => window.close(), 100);
            }
          });
          return;
        }
        // Non-promise case
        setTimeout(() => window.close(), 100);
        return;
      }
      // Fallback: open options page URL directly
      if (ext?.tabs?.create && ext?.runtime?.getURL) {
        ext.tabs.create({ url: ext.runtime.getURL('options.html') });
        setTimeout(() => window.close(), 100);
      }
    } catch (e) {
      console.warn('[GH Folders][Popup] Failed to open options', e);
    }
  }

  function boot() {
    const btn = document.getElementById('openOptions');
    if (btn) btn.addEventListener('click', openOptions);
    // Auto-open on popup load
    openOptions();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
