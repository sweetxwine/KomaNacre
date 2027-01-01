(() => {
  const meta = (...names) => {
    for (const name of names) {
      const el = Array.from(document.querySelectorAll('meta')).find(
        item => (item.getAttribute('property') || item.getAttribute('name') || '').toLowerCase() === name
      );
      const value = el?.getAttribute('content')?.trim();
      if (value) return value;
    }
    return '';
  };
  let image = meta('og:image:secure_url', 'og:image', 'twitter:image', 'twitter:image:src');
  try {
    image = image ? new URL(image, location.href).href : '';
    if (image && !/^https?:\/\//i.test(image)) image = '';
  } catch { image = ''; }
  return {
    url: location.href,
    title: (meta('og:title', 'twitter:title') || document.title || '').slice(0, 100),
    description: (meta('og:description', 'description', 'twitter:description') || '').slice(0, 1500),
    author: (meta('author', 'article:author') || '').slice(0, 100),
    coverUrl: image
  };
})()
