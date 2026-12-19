/* ==========================================================
   SOBEJAN SRIKANTHAN — Theme toggle
   The inline script in each page's <head> sets the initial
   data-theme before first paint; this file wires up the toggle,
   remembers an explicit choice and follows OS changes otherwise.
   ========================================================== */

(() => {
    const STORAGE_KEY = 'theme';
    const THEMES = ['light', 'dark'];
    const TRANSITION_MS = 300; // keep in step with --duration-theme

    const root = document.documentElement;
    const osDarkQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const toggle = document.getElementById('themeToggle');

    const readSavedTheme = () => {
        try {
            const saved = localStorage.getItem(STORAGE_KEY);
            return THEMES.includes(saved) ? saved : null;
        } catch (err) {
            return null; // storage blocked: fall back to the OS setting
        }
    };

    const saveTheme = (theme) => {
        try {
            localStorage.setItem(STORAGE_KEY, theme);
        } catch (err) {
            console.warn('Theme choice could not be saved; it will reset on reload.', err);
        }
    };

    const systemTheme = () => (osDarkQuery.matches ? 'dark' : 'light');

    let transitionTimer;
    const crossFade = () => {
        if (reducedMotionQuery.matches) return;
        root.classList.add('theme-transition');
        clearTimeout(transitionTimer);
        transitionTimer = setTimeout(() => root.classList.remove('theme-transition'), TRANSITION_MS);
    };

    const syncToggle = (theme) => {
        if (!toggle) return;
        const isDark = theme === 'dark';
        toggle.setAttribute('aria-pressed', String(isDark));
        toggle.setAttribute('aria-label', isDark ? 'Switch to light theme' : 'Switch to dark theme');
    };

    const applyTheme = (theme, { animate = false } = {}) => {
        if (animate) crossFade();
        root.dataset.theme = theme;
        root.style.colorScheme = theme;
        syncToggle(theme);
    };

    applyTheme(readSavedTheme() ?? systemTheme());

    if (toggle) {
        toggle.addEventListener('click', () => {
            const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
            saveTheme(next);
            applyTheme(next, { animate: true });
        });
    }

    // Follow live OS changes only until the visitor picks a theme.
    osDarkQuery.addEventListener('change', () => {
        if (readSavedTheme()) return;
        applyTheme(systemTheme(), { animate: true });
    });
})();
