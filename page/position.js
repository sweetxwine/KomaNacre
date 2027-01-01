(() => {
  const root = document.scrollingElement || document.documentElement;
  let el = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
  while (el && el !== root && el !== document.body && el !== document.documentElement) {
    if ((el.scrollHeight > el.clientHeight + 4 || el.scrollWidth > el.clientWidth + 4) &&
        (el.scrollTop || el.scrollLeft)) break;
    el = el.parentElement;
  }
  let selector = '';
  if (el && el !== root && el !== document.body && el !== document.documentElement) {
    const parts = [];
    for (let node = el; node && node !== document.documentElement; node = node.parentElement) {
      if (node.id) { parts.unshift('#' + CSS.escape(node.id)); break; }
      const index = Array.prototype.indexOf.call(node.parentElement.children, node) + 1;
      parts.unshift(node.tagName.toLowerCase() + ':nth-child(' + index + ')');
    }
    selector = parts.join(' > ');
  }
  return { x: root.scrollLeft, y: root.scrollTop, selector,
    left: selector ? el.scrollLeft : 0, top: selector ? el.scrollTop : 0 };
})()
