function getParam(name) {
  return new URLSearchParams(location.search).get(name);
}

async function loadManifest() {
  const res = await fetch('./data/manifest.json', { cache: 'no-store' });
  if (!res.ok) throw new Error('Failed to load manifest.json');
  return res.json();
}

async function loadArticleMarkdown(file) {
  const res = await fetch(`./articles/${encodeURIComponent(file)}`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`Failed to load article: ${file}`);
  return res.text();
}

async function loadBilingualJson(articleId) {
  const file = `${encodeURIComponent(articleId)}.json`;
  const res = await fetch(`./data/bilingual/${file}`, { cache: 'no-store' });
  if (!res.ok) {
    throw new Error(
      `缺少离线中文对照数据：web/data/bilingual/${articleId}.json。` +
        `请先运行 generate_bilingual_llm_jobs.mjs 并用 llm_translate_prompts 生成中文。`
    );
  }
  return res.json();
}

function parseMarkdownToParagraphs(md) {
  // Minimal parser: split by blank lines; remove leading '# ...' title.
  const lines = md.split(/\r?\n/);
  const nonTitle = [];
  for (const line of lines) {
    if (line.startsWith('# ')) continue;
    nonTitle.push(line);
  }
  const text = nonTitle.join('\n').trim();
  return text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
}

function tokenizeBold(text) {
  // Split into {type:'text'|'word', value}
  const tokens = [];
  const re = /\*\*(.+?)\*\*/g;
  let lastIndex = 0;
  let match;
  while ((match = re.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ type: 'text', value: text.slice(lastIndex, match.index) });
    }
    tokens.push({ type: 'word', value: match[1] });
    lastIndex = re.lastIndex;
  }
  if (lastIndex < text.length) tokens.push({ type: 'text', value: text.slice(lastIndex) });
  return tokens;
}

function stripHeadingPrefix(s) {
  const t = String(s || '').trimStart();
  // English headings like "## Title..."
  const noHashes = t.replace(/^#{1,6}\s+/, '');
  // Sometimes translation returns spaced hashes like "# # ..."
  return noHashes.replace(/^(#\s*){2,6}/, '').trimStart();
}

function normalizeAnswer(s) {
  // Tolerant normalization for gap answers:
  // - case-insensitive
  // - treat hyphens/underscores as spaces
  // - ignore surrounding punctuation
  // - collapse multiple spaces
  return String(s || '')
    .trim()
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[-_]+/g, ' ')
    .replace(/[^a-z0-9\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function makeBlankMask(word) {
  const plain = String(word);
  const len = plain.replace(/\s+/g, '').length;
  const count = Math.max(4, Math.min(12, len));
  return '_'.repeat(count);
}

function createGapNode(word) {
  const correct = normalizeAnswer(word);

  const wrap = document.createElement('span');
  wrap.className = 'gap';

  const input = document.createElement('input');
  input.className = 'gap-input';
  input.autocomplete = 'off';
  input.spellcheck = false;

  function check() {
    const v = normalizeAnswer(input.value);
    input.classList.remove('good', 'bad');
    if (!v) return;
    const ok = v === correct;
    input.classList.add(ok ? 'good' : 'bad');
  }

  wrap.appendChild(input);

  return { wrap, check };
}

function renderEnglishInline(el, en) {
  const tokens = tokenizeBold(stripHeadingPrefix(String(en || '')));
  for (const t of tokens) {
    if (t.type === 'text') {
      el.appendChild(document.createTextNode(t.value));
    } else {
      const strong = document.createElement('strong');
      strong.textContent = t.value;
      el.appendChild(strong);
    }
  }
}

async function main() {
  const id = getParam('id');
  const titleEl = document.getElementById('articleTitle');
  const metaEl = document.getElementById('articleMeta');
  const pairsEl = document.getElementById('pairs');

  if (!id) {
    titleEl.textContent = '缺少文章参数';
    return;
  }

  const manifest = await loadManifest();
  const article = manifest.articles.find((a) => a.id === id);
  if (!article) {
    titleEl.textContent = `未找到文章：${id}`;
    return;
  }

  titleEl.textContent = article.id;

  const bilingual = await loadBilingualJson(article.id);
  const sentences = Array.isArray(bilingual?.sentences) ? bilingual.sentences : [];
  const gapControllers = [];

  pairsEl.innerHTML = '';
  for (const s of sentences) {
    const row = document.createElement('div');
    row.className = 'pair';

    const left = document.createElement('div');
    left.className = 'cell';
    const lt = document.createElement('div');
    lt.className = 'cell-title';
    lt.textContent = '中文';
    const ltxt = document.createElement('div');
    ltxt.textContent = stripHeadingPrefix(String(s.zh || '').trim());
    left.appendChild(lt);
    left.appendChild(ltxt);

    const right = document.createElement('div');
    right.className = 'cell';
    const rhead = document.createElement('div');
    rhead.className = 'cell-head';

    const rt = document.createElement('div');
    rt.className = 'cell-title';
    rt.textContent = '填空';

    const checkSentenceBtn = document.createElement('button');
    checkSentenceBtn.type = 'button';
    checkSentenceBtn.className = 'btn btn-secondary btn-small';
    checkSentenceBtn.textContent = '检查本句';

    const rtxt = document.createElement('div');


    const toggleRow = document.createElement('div');
    toggleRow.className = 'cell-toggle-row';
    const toggleBtn = document.createElement('button');
    toggleBtn.type = 'button';
    toggleBtn.className = 'btn btn-secondary btn-small';
    toggleBtn.textContent = '显示英文原句';
    const enBox = document.createElement('div');
    enBox.className = 'cell-en';
    enBox.hidden = true;
    renderEnglishInline(enBox, s.en);

    toggleBtn.addEventListener('click', () => {
      enBox.hidden = !enBox.hidden;
      toggleBtn.textContent = enBox.hidden ? '显示英文原句' : '隐藏英文原句';
    });

    toggleRow.appendChild(toggleBtn);
    left.appendChild(toggleRow);
    left.appendChild(enBox);

    const sentenceChecks = [];

    const tokens = tokenizeBold(stripHeadingPrefix(String(s.en || '')));
    for (const t of tokens) {
      if (t.type === 'text') {
        rtxt.appendChild(document.createTextNode(t.value));
      } else {
        const { wrap, check } = createGapNode(t.value);
        sentenceChecks.push(check);
        gapControllers.push({ check });
        rtxt.appendChild(wrap);
      }
    }

    checkSentenceBtn.addEventListener('click', () => {
      for (const fn of sentenceChecks) fn();
    });

    rhead.appendChild(rt);
    rhead.appendChild(checkSentenceBtn);

    right.appendChild(rhead);
    right.appendChild(rtxt);

    row.appendChild(left);
    row.appendChild(right);
    pairsEl.appendChild(row);
  }

  metaEl.textContent = `句子数：${sentences.length}，挖空数：${gapControllers.length}`;

  document.getElementById('checkAllBtn').addEventListener('click', () => {
    for (const c of gapControllers) c.check();
  });
}

main().catch((err) => {
  const pairsEl = document.getElementById('pairs');
  if (pairsEl) {
    pairsEl.innerHTML = `<div class="small">加载失败：${String(err.message || err)}。如果提示 bilingual 数据缺失，请先运行 e:/雅思/scrape/generate_bilingual_offline.mjs 生成离线中英对照。</div>`;
  }
});
