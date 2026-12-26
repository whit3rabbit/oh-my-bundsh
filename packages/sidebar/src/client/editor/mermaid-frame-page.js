// Runs in the frame that scripts/build-sidebar.ts makes, where window.mermaid is Mermaid. Answers each render request once.
(function () {
  'use strict';
  var seq = 0;
  var MAX_SOURCE = 500000;
  function configure(theme) {
    window.mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      htmlLabels: false,
      suppressErrorRendering: true,
      theme: theme === 'dark' ? 'dark' : 'default'
    });
  }
  function render(code, theme) {
    configure(theme);
    var id = 'dsh-frame-mermaid-' + (++seq);
    return window.mermaid.render(id, code).then(function (result) {
      return result && typeof result.svg === 'string' ? result.svg : '';
    });
  }
  window.__dshMermaidFrame = { render: render };
  if (window.parent !== window) {
    window.addEventListener('message', function (event) {
      // The parent is the only legitimate sender; the opaque-origin sandbox
      // cannot compare origins, so identity plus a strict payload schema is
      // the boundary (the host document must never be able to drive this
      // renderer with arbitrary content).
      if (event.source !== window.parent) return;
      var data = event.data;
      if (!data || typeof data !== 'object' || data.type !== 'mermaid-render') return;
      if (typeof data.id !== 'number' || !isFinite(data.id)) return;
      if (typeof data.code !== 'string' || data.code.length > MAX_SOURCE) return;
      var theme = data.theme === 'dark' ? 'dark' : 'default';
      render(data.code, theme).then(function (svg) {
        window.parent.postMessage({ type: 'mermaid-result', id: data.id, svg: svg }, '*');
      }).catch(function (error) {
        window.parent.postMessage({ type: 'mermaid-error', id: data.id, message: String((error && error.message) || error) }, '*');
      });
    });
    window.parent.postMessage({ type: 'mermaid-frame-ready' }, '*');
  }
})();
