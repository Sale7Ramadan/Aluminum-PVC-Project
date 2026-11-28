(() => {
  const update = () => {
    const paths = window.ui?.specSelectors?.specJson()?.get('paths');
    if (!paths) return;

    document.querySelectorAll('.opblock').forEach(block => {
      if (block.querySelector('.workshop-operation-description')) return;

      const pathNode = block.querySelector('.opblock-summary-path');
      const path = pathNode?.getAttribute('data-path') ?? pathNode?.textContent.trim();
      const method = block.querySelector('.opblock-summary-method')?.textContent.trim().toLowerCase();
      const description = paths.getIn([path, method, 'description']);
      if (!description) return;

      const line = document.createElement('p');
      line.className = 'workshop-operation-description';
      line.textContent = description;
      block.querySelector('.opblock-summary')?.after(line);
    });
  };

  const observe = () => {
    new MutationObserver(update).observe(document.body, { childList: true, subtree: true });
    update();
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', observe, { once: true });
  } else {
    observe();
  }
})();
