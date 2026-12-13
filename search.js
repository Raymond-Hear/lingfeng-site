(() => {
  const trigger = document.querySelector('.search-toggle');
  const wordmark = document.querySelector('.wordmark');
  if (!trigger || !wordmark || !window.HTMLDialogElement) return;
  const root = new URL('.', wordmark.href);
  const dialog = document.createElement('dialog');
  dialog.className = 'site-search';
  dialog.id = 'site-search';
  dialog.setAttribute('aria-label', '站内搜索');
  dialog.innerHTML = `
    <div class="search-field">
      <svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.65">
        <circle cx="10.5" cy="10.5" r="7.25"></circle><path d="M16 16l5 5" stroke-linecap="round"></path>
      </svg>
      <input autofocus type="search" autocomplete="off" spellcheck="false" maxlength="100"
        aria-label="搜索文章、作品、随想等" placeholder="搜索文章、作品、随想…" enterkeyhint="search">
      <button type="button" class="search-close" aria-label="关闭搜索">
        <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round">
          <path d="M5 5l14 14M5 19L19 5"></path>
        </svg>
      </button>
    </div>
    <div class="search-info">
      <p role="status" aria-atomic="true"></p>
      <span aria-hidden="true">↑ ↓ 选择　↵ 打开　Esc 关闭</span>
    </div>
    <div class="search-scroll">
      <div class="search-results"></div>
      <button type="button" class="search-more" hidden>显示更多结果</button>
    </div>`;
  document.body.append(dialog);
  const field = dialog.querySelector('input');
  const status = dialog.querySelector('[role="status"]');
  const scroll = dialog.querySelector('.search-scroll');
  const results = dialog.querySelector('.search-results');
  const more = dialog.querySelector('.search-more');
  let loading;
  let records;
  let hits;
  let terms;
  let previousFocus;

  function fold(text) {
    return text.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
  }

  function rank(record) {
    let score = 0;
    for (const term of terms) {
      if (record.heading === term) score += 10;
      else if (record.heading.includes(term)) score += 5;
      else if (record.tags.includes(term)) score += 3;
      else if (record.text.includes(term)) score += 1;
      else return 0;
    }
    return score;
  }

  function snippet(summary) {
    const text = summary.replace(/\s+/g, ' ').trim();
    const folded = fold(text);
    const offsets = terms.map(term => folded.indexOf(term)).filter(n => n >= 0);
    let start = offsets.length ? Math.max(0, Math.min(...offsets) - 13) : 0;
    let end = start + 76;
    if (/[\uDC00-\uDFFF]/.test(text[start])) start--;
    if (/[\uDC00-\uDFFF]/.test(text[end])) end++;
    return (start ? '…' : '') + text.slice(start, end) + (text.length > end ? '…' : '');
  }

  function highlight(element, text) {
    const folded = fold(text);
    // Normalizing ligatures and combining marks may move the original text offsets.
    if (folded.length !== text.length) return element.append(text);
    let offset = 0;
    while (offset < text.length) {
      let start = -1;
      let length = 0;
      for (const term of terms) {
        const hit = folded.indexOf(term, offset);
        if (hit >= 0 && (start < 0 || hit < start || (hit === start && term.length > length))) {
          start = hit;
          length = term.length;
        }
      }
      if (start < 0) return element.append(text.slice(offset));
      const mark = document.createElement('mark');
      mark.textContent = text.slice(start, start + length);
      element.append(text.slice(offset, start), mark);
      offset = start + length;
    }
  }

  function resultLink({ item }) {
    const link = document.createElement('a');
    link.className = 'search-result';
    link.href = new URL(item.url, root).href;
    const external = link.origin !== root.origin;
    if (external) {
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
    }
    const meta = document.createElement('span');
    meta.className = 'search-meta';
    meta.textContent = [item.kind, item.topic, item.date, external && '外链 ↗'].filter(Boolean).join('　');
    const title = document.createElement('strong');
    highlight(title, item.title);
    link.append(meta, title);
    if (item.summary) {
      const detail = document.createElement('span');
      detail.className = 'search-excerpt';
      highlight(detail, snippet(item.summary));
      link.append(detail);
    }
    return link;
  }

  function showMore() {
    const start = results.childElementCount;
    results.append(...hits.slice(start, start + 12).map(resultLink));
    more.hidden = results.childElementCount >= hits.length;
    if (start) results.children[start].focus();
  }

  function render() {
    if (!records) return;
    results.replaceChildren();
    scroll.scrollTop = 0;
    more.hidden = true;
    const query = fold(field.value);
    if (!query) {
      const topics = new Set(records.filter(r => r.item.kind === '文章' && r.item.topic).map(r => r.item.topic));
      status.textContent = topics.size ? '从一个主题开始' : '输入关键词查找内容';
      for (const topic of topics) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'search-topic';
        button.textContent = topic;
        button.addEventListener('click', () => {
          field.value = topic;
          field.focus();
          render();
        });
        results.append(button);
      }
      return;
    }
    terms = [...new Set(query.split(' '))];
    hits = records.map(record => ({ item: record.item, score: rank(record) }))
      .filter(hit => hit.score).sort((a, b) => b.score - a.score);
    status.textContent = hits.length ? `找到 ${hits.length} 条结果` : '没有找到相关内容，试试更短的关键词。';
    showMore();
  }

  async function loadIndex() {
    const response = await fetch(new URL('search-index.json', root));
    if (!response.ok) throw new Error('Search index unavailable');
    const data = await response.json();
    return data.map(item => ({
      item, heading: fold(item.title), tags: fold([item.kind, item.topic, item.date].join(' ')),
      text: fold(item.summary),
    }));
  }

  async function openSearch() {
    if (dialog.open) return field.focus();
    previousFocus = document.activeElement;
    dialog.showModal();
    field.focus();
    field.select();
    if (records || loading) return;
    status.textContent = '正在载入搜索索引…';
    try {
      loading = loadIndex();
      records = await loading;
      render();
    } catch {
      status.textContent = location.protocol === 'file:' ? '请通过网站或本地预览服务使用搜索。' : '搜索暂时无法使用，请稍后重新打开。';
    } finally {
      loading = null;
    }
  }

  trigger.setAttribute('aria-haspopup', 'dialog');
  trigger.setAttribute('aria-controls', dialog.id);
  trigger.setAttribute('aria-keyshortcuts', 'Control+k Meta+k');
  trigger.addEventListener('click', openSearch);
  trigger.hidden = false;
  document.addEventListener('keydown', event => {
    if (!event.isComposing && !event.altKey && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      openSearch();
    }
  });
  field.addEventListener('input', event => { if (!event.isComposing) render(); });
  field.addEventListener('compositionend', render);
  more.addEventListener('click', showMore);
  dialog.querySelector('.search-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', event => {
    if (event.target === dialog || event.target.closest('a')) dialog.close();
  });
  dialog.addEventListener('close', () => {
    if (document.activeElement === document.body) {
      (previousFocus?.isConnected && previousFocus !== document.body ? previousFocus : trigger).focus({ preventScroll: true });
    }
  });
  dialog.addEventListener('keydown', event => {
    if (event.isComposing) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      dialog.close();
    } else if (event.key === 'Enter' && event.target === field) {
      event.preventDefault();
      results.querySelector('a')?.click();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const options = [field, ...results.children];
      if (!more.hidden) options.push(more);
      const offset = event.key === 'ArrowDown' ? 1 : -1;
      const index = Math.max(0, options.indexOf(document.activeElement));
      options[(index + offset + options.length) % options.length].focus();
    }
  });
})();
