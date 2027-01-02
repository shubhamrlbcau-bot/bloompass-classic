// Toggle the illustration only. Live detection controls belong to app.js.
(() => {
  const button = document.getElementById('labelsToggle');
  const labels = document.getElementById('exampleLabels');
  button.addEventListener('click', () => {
    const visible = button.getAttribute('aria-expanded') !== 'true';
    labels.style.visibility = visible ? 'visible' : 'hidden';
    button.setAttribute('aria-expanded', String(visible));
    button.querySelector('span').textContent = visible ? 'Hide labels' : 'Show labels';
    button.querySelector('use').setAttribute('href', visible ? '#hide' : '#eye');
  });
})();
