const toggle = document.querySelector('.theme-toggle');
const colorPreference = window.matchMedia('(prefers-color-scheme: dark)');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

function savedTheme() {
  try {
    return localStorage.getItem('lingfeng-theme');
  } catch {
    return null;
  }
}

let preference = savedTheme();

function applyTheme(theme) {
  const dark = theme === 'dark';
  const root = document.documentElement;
  root.setAttribute('data-theme-switching', '');
  root.dataset.theme = dark ? 'dark' : 'light';
  requestAnimationFrame(() => requestAnimationFrame(() => root.removeAttribute('data-theme-switching')));
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#10211f' : '#fcfbf6');
  toggle.setAttribute('aria-label', dark ? '切换浅色模式' : '切换深色模式');
  toggle.title = toggle.getAttribute('aria-label');
}

applyTheme(preference ?? (colorPreference.matches ? 'dark' : 'light'));
toggle.hidden = false;
toggle.addEventListener('click', () => {
  preference = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  applyTheme(preference);
  try {
    localStorage.setItem('lingfeng-theme', preference);
  } catch {}
});

colorPreference.addEventListener('change', (event) => {
  if (!preference) applyTheme(event.matches ? 'dark' : 'light');
});

function initializeWeChat(item, signal) {
  const button = item.querySelector('button');
  const card = item.querySelector('.wechat-card');
  let pinned = false;

  function show(open) {
    card.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
  }

  function close() {
    pinned = false;
    show(false);
  }

  item.addEventListener('pointerenter', (event) => {
    if (event.pointerType === 'mouse') show(true);
  });
  item.addEventListener('pointerleave', () => {
    if (!pinned && !card.contains(document.activeElement)) show(false);
  });
  button.addEventListener('click', () => {
    if (pinned) close();
    else {
      pinned = true;
      show(true);
    }
  });
  document.addEventListener('pointerdown', (event) => {
    if (!item.contains(event.target)) close();
  }, { signal });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.defaultPrevented || card.hidden) return;
    close();
    if (item.contains(document.activeElement) || document.activeElement === document.body) {
      button.focus({ preventScroll: true });
    }
  }, { signal });
  item.addEventListener('focusout', (event) => {
    if (event.relatedTarget && !item.contains(event.relatedTarget)) close();
  });
}

function initializeFilter(region, signal) {
  const menu = region.querySelector('[data-filter-menu]');
  const buttons = [...menu.querySelectorAll('button')];
  const items = [...region.querySelectorAll('[data-filter-item]')];
  const empty = region.querySelector('[data-filter-empty]');
  const status = region.querySelector('[data-filter-status]');
  const parameter = menu.dataset.filterMenu;
  const pathname = location.pathname;

  function updateFilter() {
    if (location.pathname !== pathname) return;
    const value = new URL(location.href).searchParams.get(parameter) ?? '';
    const active = (parameter === 'topic' || buttons.some((button) => button.dataset.filter === value)) ? value : '';
    for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset.filter === active));
    const visible = items.filter((item) => {
      item.hidden = active !== '' && item.dataset.filterItem !== active;
      return !item.hidden;
    }).length;
    if (empty) empty.hidden = visible !== 0;
    if (status) status.textContent = active ? `「${active}」有 ${visible} 篇文章` : `共 ${visible} 篇文章`;
  }

  function selectFilter(value) {
    const url = new URL(location.href);
    if (value) url.searchParams.set(parameter, value);
    else url.searchParams.delete(parameter);
    if (url.href !== location.href) history.pushState(null, '', url);
    updateFilter();
  }

  menu.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-filter]');
    if (button && button.getAttribute('aria-pressed') !== 'true') selectFilter(button.dataset.filter);
  });
  empty?.querySelector('[data-filter-reset]')?.addEventListener('click', () => {
    selectFilter('');
    buttons[0].focus({ preventScroll: true });
  });
  window.addEventListener('popstate', updateFilter, { signal });
  updateFilter();
  menu.hidden = false;
}

function initializeShareReveal(signal) {
  const section = document.getElementById('shares');
  if (!section || reducedMotion.matches || location.hash ||
      typeof IntersectionObserver !== 'function' || typeof Element.prototype.animate !== 'function') return;

  const rows = [...section.querySelectorAll('[data-reveal]')].filter(
    (row) => row.getBoundingClientRect().top >= window.innerHeight && !row.contains(document.activeElement)
  );
  if (!rows.length) return;
  const animations = new Map();

  function reveal(row, delay) {
    const pending = row.hasAttribute('data-pending');
    row.removeAttribute('data-pending');
    observer.unobserve(row);
    animations.get(row)?.cancel();
    animations.delete(row);
    if (!pending || delay === undefined || reducedMotion.matches) return;

    const animation = row.firstElementChild.animate(
      [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'translateY(0)' }],
      { duration: 200, delay, easing: 'ease-out', fill: 'backwards' }
    );
    animations.set(row, animation);
    animation.onfinish = () => animations.delete(row);
  }

  const observer = new IntersectionObserver((entries) => {
    const entering = new Set(entries.filter((entry) => entry.intersectionRatio >= 0.15).map((entry) => entry.target));
    let index = 0;
    for (const row of rows) {
      if (entering.has(row) && row.hasAttribute('data-pending')) reveal(row, Math.min(index++, 2) * 50);
    }
  }, { threshold: 0.15 });

  function revealAll() {
    for (const row of rows) reveal(row);
  }

  section.addEventListener('focusin', (event) => {
    const row = event.target.closest('[data-reveal]');
    if (row) reveal(row);
  }, { signal });
  window.addEventListener('hashchange', revealAll, { signal });
  reducedMotion.addEventListener('change', (event) => {
    if (event.matches) revealAll();
  }, { signal });
  signal.addEventListener('abort', revealAll, { once: true });

  for (const row of rows) {
    observer.observe(row);
    row.setAttribute('data-pending', '');
  }
}

let pageInteractions;

function initializePageInteractions() {
  pageInteractions?.abort();
  pageInteractions = new AbortController();
  const { signal } = pageInteractions;
  for (const more of document.querySelectorAll('.more-nav, .notes-archive')) {

    document.addEventListener('pointerdown', (event) => {
      if (more.open && !more.contains(event.target)) more.open = false;
    }, { signal });
    more.addEventListener('focusout', (event) => {
      if (event.relatedTarget && !more.contains(event.relatedTarget)) more.open = false;
    });
    more.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && more.open) {
        event.preventDefault();
        more.open = false;
        more.querySelector('summary').focus();
      }
    });
    more.addEventListener('click', (event) => {
      if (event.target.closest('a')) more.open = false;
    });
  }
  for (const book of document.querySelectorAll('.notebook')) {
    const pages = book.querySelectorAll('figure');
    if (pages.length < 2) continue;
    const controls = book.querySelector('.flip');
    controls.hidden = false;
    let current = 0;
    controls.querySelectorAll('button').forEach((button, i) => {
      button.addEventListener('click', () => {
        pages[current].hidden = true;
        current = (current + pages.length + (i ? 1 : -1)) % pages.length;
        const page = pages[current];
        page.hidden = false;
        if (!reducedMotion.matches) page.animate?.(
          [{opacity: .4, transform: 'translateX(' + (i ? 8 : -8) + 'px)'}, {opacity:1, transform:'none'}],
          {duration:240, easing:'ease-out'});
      });
    });
  }
  for (const route of document.querySelectorAll('.paths details')) {
    route.addEventListener('toggle', () => {
      if (route.open && route.getBoundingClientRect().top < 0) route.scrollIntoView({block:'start'});
    });
  }
  document.querySelectorAll('.wechat').forEach((item) => initializeWeChat(item, signal));
  document.querySelectorAll('[data-filter-region]').forEach((region) => initializeFilter(region, signal));
}

initializePageInteractions();
initializeShareReveal(pageInteractions.signal);

const backToTop = document.querySelector('.back-to-top');
if (backToTop) {
  const pageTop = document.querySelector('.wordmark');
  const showAfter = 240;
  function updateBackToTop() {
    backToTop.hidden = window.scrollY < showAfter;
  }

  window.addEventListener('scroll', updateBackToTop, { passive: true });
  window.addEventListener('pageshow', updateBackToTop);
  backToTop.addEventListener('click', () => {
    pageTop.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: reducedMotion.matches ? 'instant' : 'smooth' });
    updateBackToTop();
  });
  updateBackToTop();
}

function initializeMusic() {
  const widget = document.querySelector('.music-widget');
  if (!widget) return;

  const button = widget.querySelector('.music-toggle');
  const slot = widget.querySelector('.music-frame');
  const preferenceKey = 'lingfeng-site-music';

  function updatePlayer(enabled) {

    if (enabled) {
      const frame = document.createElement('iframe');
      frame.title = '网易云音乐播放器';
      frame.allow = 'autoplay';
      frame.tabIndex = -1;
      frame.src = slot.dataset.player;
      slot.replaceChildren(frame);
    } else {
      slot.replaceChildren();
    }
    button.setAttribute('aria-pressed', String(enabled));
    button.title = enabled ? '关闭音乐' : '播放音乐';
    try { sessionStorage.setItem(preferenceKey, enabled ? 'on' : 'off'); } catch {}
  }

  let preference;
  try { preference = sessionStorage.getItem(preferenceKey); } catch {}
  if (preference === 'on') updatePlayer(true);
  button.addEventListener('click', () => {
    updatePlayer(!slot.firstElementChild);
  });
  widget.hidden = false;
}

initializeMusic();

function initializeMascot() {
  const cursor = document.querySelector('.mascot-cursor');
  const dock = document.querySelector('.mascot-dock');
  if (!cursor || !dock) return;

  const root = document.documentElement;
  const control = dock.querySelector('.mascot-switch');
  const runner = cursor.querySelector('.mascot-runner');
  const sprite = runner.querySelector('.mascot-sprite');
  const heart = runner.querySelector('.mascot-heart');
  const mouse = matchMedia('(any-pointer: fine) and (any-hover: hover) and (min-width: 801px)');
  const nativeControls = 'input, textarea, select, [contenteditable]:not([contenteditable="false"]), .mascot-switch, .music-widget';
  const storageKey = 'lingfeng-mascot-cursor';

  let preferred = false;
  let ready = false;
  let enabled = false;
  let frame = 0;
  let latest;
  let lastX;
  let idleTimer;
  let jump;
  let pop;

  try { preferred = localStorage.getItem(storageKey) === 'on'; } catch {}

  function hide() {
    cancelAnimationFrame(frame);
    frame = 0;
    clearTimeout(idleTimer);
    lastX = undefined;
    cursor.removeAttribute('data-running');
    cursor.hidden = true;
    root.classList.remove('mascot-cursor-active');
    jump?.cancel();
    pop?.cancel();
  }

  function sync() {
    const available = ready && mouse.matches && !reducedMotion.matches;
    enabled = available && preferred;
    control.hidden = !available;
    control.setAttribute('aria-pressed', String(enabled));
    control.title = enabled ? '关闭跑步光标' : '开启跑步光标';
    if (!enabled) hide();
  }

  function tracks(event) {
    return enabled && event.pointerType === 'mouse' && !event.target.closest?.(nativeControls);
  }

  function draw(event) {
    const x = event.clientX;
    const y = event.clientY;
    if (lastX === undefined) {
      lastX = x;
    } else if (Math.abs(x - lastX) >= 2) {
      cursor.toggleAttribute('data-facing-left', x < lastX);
      lastX = x;
    }
    cursor.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    cursor.toggleAttribute('data-edge-x', x > window.innerWidth - 69);
    cursor.toggleAttribute('data-edge-y', y > window.innerHeight - 60);
    cursor.toggleAttribute('data-action', Boolean(event.target.closest?.('a[href], button, summary, label, [role="button"]')));
    cursor.hidden = false;
    root.classList.add('mascot-cursor-active');
  }

  document.addEventListener('pointermove', (event) => {
    if (!tracks(event)) {
      if (frame || !cursor.hidden) hide();
      return;
    }
    latest = event;
    if (!frame) {
      frame = requestAnimationFrame(() => {
        frame = 0;
        draw(latest);
        cursor.setAttribute('data-running', '');
        clearTimeout(idleTimer);
        idleTimer = setTimeout(() => cursor.removeAttribute('data-running'), 150);
      });
    }
  }, { passive: true });

  document.addEventListener('pointerdown', (event) => {
    if (!tracks(event)) {
      hide();
      return;
    }
    if (event.button !== 0) return;
    draw(event);
    jump?.cancel();
    pop?.cancel();
    jump = sprite.animate([
      { transform: 'none' },
      { transform: 'translateY(3px) scale(1.13, .84)', offset: .15 },
      { transform: 'translateY(-12px) rotate(-13deg) scale(.96, 1.08)', offset: .46 },
      { transform: 'translateY(1px) rotate(4deg)', offset: .82 },
      { transform: 'none' },
    ], { duration: 460, easing: 'ease-out' });
    const side = cursor.hasAttribute('data-edge-x') ? -1 : 1;
    pop = heart.animate([
      { opacity: 0, transform: 'scale(.4)' },
      { opacity: 1, transform: `translate(${side * 6}px, -9px) scale(1.1)`, offset: .28 },
      { opacity: 0, transform: `translate(${side * 10}px, -25px) scale(.9)` },
    ], { duration: 475, easing: 'ease-out' });
  }, { passive: true });

  root.addEventListener('pointerleave', hide);
  window.addEventListener('blur', hide);
  window.addEventListener('resize', hide, { passive: true });
  document.addEventListener('contextmenu', hide);
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Tab' || event.key === 'Escape') hide();
  });
  control.addEventListener('click', () => {
    preferred = !preferred;
    try { localStorage.setItem(storageKey, preferred ? 'on' : 'off'); } catch {}
    sync();
  });
  mouse.addEventListener('change', sync);
  reducedMotion.addEventListener('change', sync);

  Promise.all([...dock.querySelectorAll('img')].map((image) => image.decode())).then(() => {
    ready = true;
    sync();
  }).catch(() => { dock.hidden = true; });
}

initializeMascot();

function initializeSiteNavigation() {
  if (!['http:', 'https:'].includes(location.protocol)) return;

  const wordmark = document.querySelector('.wordmark');
  const siteRoot = new URL('.', wordmark.href);
  const meta = 'meta[name="robots"], meta[name="description"], link[rel="canonical"], meta[property^="og:"]';
  let shell = document.querySelector('.shell');
  let nav = document.querySelector('.site-header nav');
  let footer = document.querySelector('.wide-footer');
  let renderedPath = location.pathname;
  let pending;
  const scrollPositions = new Map();
  const questions = new Map();
  function rememberPage() {
    scrollPositions.set(renderedPath, window.scrollY);
    const routes = [...document.querySelectorAll('.paths details')];
    if (routes.length) questions.set(renderedPath, routes.findIndex(item => item.open));
  }

  // These elements stay mounted even when the URL moves in or out of /entry/.
  wordmark.href = wordmark.href;
  document.querySelectorAll('head link[href]').forEach((link) => { link.href = link.href; });
  document.querySelectorAll('.wordmark img, .mascot-dock img, .mascot-cursor img').forEach((image) => {
    image.src = image.src;
  });

  function isSitePage(url) {
    if (url.origin !== siteRoot.origin || !url.pathname.startsWith(siteRoot.pathname)) return false;
    const path = url.pathname.slice(siteRoot.pathname.length);
    return path === '' || /^(?:entry\/)?[\w-]+\.html$/.test(path);
  }

  // pushState does not update CSS :target. Mirror the active fragment for
  // note highlighting and for fragment changes on a mounted page.
  function markFragment() {
    document.querySelector('[data-fragment]')?.removeAttribute('data-fragment');
    if (!location.hash) return;
    let target;
    try { target = document.getElementById(decodeURIComponent(location.hash.slice(1))); } catch {}
    target?.setAttribute('data-fragment','');
    return target;
  }
  window.addEventListener('hashchange', markFragment);
  markFragment();

  function scrollToPage(url, restore) {
    const target = markFragment();
    const saved = restore ? scrollPositions.get(url.pathname) : undefined;
    if (saved !== undefined) {
      window.scrollTo({ top: saved, behavior: 'instant' });
      return;
    }

    if (target) {
      target.scrollIntoView({ behavior: 'instant' });
      if (!target.matches('a,button,input')) target.tabIndex = -1;
      target.focus({ preventScroll: true });
    }
    else window.scrollTo({ top: 0, behavior: 'instant' });
  }

  async function openPage(url, restore = false) {
    pending?.abort();
    const request = new AbortController();
    pending = request;
    if (restore) rememberPage();

    try {
      const response = await fetch(url, { signal: request.signal });
      if (!response.ok || !response.headers.get('content-type')?.includes('text/html') ||
          !isSitePage(new URL(response.url))) {
        throw new Error('Page unavailable');
      }

      const html = await response.text();
      if (request.signal.aborted) return;
      // Avoid loading images against the previous page's base URL.
      const page = document.createElement('template');
      page.innerHTML = html;
      const fragment = page.content;
      const nextShell = fragment.querySelector('.shell');
      const nextNav = fragment.querySelector('.site-header nav');
      const nextMain = nextShell?.querySelector('#main');
      if (!nextMain || !nextNav) throw new Error('Page layout unavailable');

      if (!restore) {
        rememberPage();
        history.pushState(null, '', url);
      }

      // Only replace the page content and links. Moving the music iframe reloads it.
      shell.replaceWith(nextShell);
      nav.replaceWith(nextNav);
      wordmark.ariaCurrent = fragment.querySelector('.wordmark')?.ariaCurrent ?? null;
      const dock = footer?.querySelector('.mascot-dock');
      footer?.remove();
      footer = fragment.querySelector('.wide-footer');
      if (dock) footer?.querySelector('.mascot-dock')?.replaceWith(dock);
      if (footer) nextShell.after(footer);
      shell = nextShell;
      nav = nextNav;
      renderedPath = url.pathname;
      document.title = fragment.querySelector('title').textContent;
      document.head.querySelectorAll(meta).forEach(node => node.remove());
      document.head.append(...fragment.querySelectorAll(meta));
      if (!reducedMotion.matches && !restore && !url.hash) {
        nextMain.animate?.([{ opacity: .65, transform: 'translateY(4px)' }, { opacity: 1, transform: 'none' }], { duration: 225, easing: 'ease-out' });
      }
      if (restore && questions.has(renderedPath)) {
        nextMain.querySelectorAll('.paths details').forEach((item, i) => {
          item.open = i === questions.get(renderedPath);
        });
      }
      initializePageInteractions();
      nextMain.tabIndex = -1;
      nextMain.focus({ preventScroll: true });
      scrollToPage(url, restore);
      initializeShareReveal(pageInteractions.signal);
    } catch (error) {
      if (!request.signal.aborted) location.assign(url);
    } finally {
      if (pending === request) pending = undefined;
    }
  }

  document.addEventListener('click', (event) => {
    if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest('a[href]');
    if (!link || (link.target && link.target !== '_self') || link.hasAttribute('download')) return;
    const url = new URL(link.href);
    if (!isSitePage(url)) return;

    if (url.pathname === renderedPath && url.search === location.search) {
      pending?.abort();
      if (!url.hash && url.href === location.href) {
        event.preventDefault();
        scrollToPage(url, false);
      }
      if (url.hash || url.href === location.href) return;
    }

    event.preventDefault();
    openPage(url);
  });

  window.addEventListener('popstate', () => {
    const url = new URL(location.href);
    if (url.pathname === renderedPath) pending?.abort();
    else openPage(url, true);
  });
}

initializeSiteNavigation();
