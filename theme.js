// Resolve the palette before loading styles or the landscape.
try {
  document.documentElement.dataset.theme = localStorage.getItem('lingfeng-theme') ||
    (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
} catch {}
