async function loadManifest() {
  const res = await fetch('./data/manifest.json', { cache: 'no-store' });
  if (!res.ok) throw new Error('Failed to load manifest.json');
  return res.json();
}

function renderList(container, manifest) {
  container.innerHTML = '';
  for (const a of manifest.articles) {
    const el = document.createElement('a');
    el.className = 'card';
    el.href = `./article.html?id=${encodeURIComponent(a.id)}`;
    el.innerHTML = `
      <div class="card-title">${a.id}</div>

    `;
    container.appendChild(el);
  }
}

const container = document.getElementById('articleList');

loadManifest()
  .then((manifest) => renderList(container, manifest))
  .catch((err) => {
    container.innerHTML = `<div class="small">加载失败：${String(err.message || err)}</div>`;
  });
