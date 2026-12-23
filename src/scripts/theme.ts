// A swap replaces <html>'s attributes, theme included. Docs pages always name
// a theme, as Starlight's ThemeProvider does; the rest leave "auto" to CSS.
const stored = (): 'light' | 'dark' | null => {
  try {
    const theme = localStorage.getItem('starlight-theme');
    return theme === 'light' || theme === 'dark' ? theme : null;
  } catch {
    return null;
  }
};

document.addEventListener('astro:after-swap', () => {
  const root = document.documentElement;
  const theme = stored();
  if (theme) root.dataset.theme = theme;
  else if (document.querySelector('starlight-theme-select'))
    root.dataset.theme = matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  else delete root.dataset.theme;
});
