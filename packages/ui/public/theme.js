// Applies the saved theme before the first paint. A file rather than an inline script, so the
// desktop app's Content-Security-Policy can forbid inline scripts (docs/desktop.md).
try {
  const theme = localStorage.getItem('rabbit-ui.theme');
  if (theme === 'light' || theme === 'dark') {
    document.documentElement.dataset.theme = theme;
  }
} catch {
  // blocked storage: the default theme stays
}
