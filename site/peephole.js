// The page works without this. It lets the ring follow your pointer and fills your clipboard.

for (const stage of document.querySelectorAll('.stage')) {
  const { style } = stage;
  const home = ['--x', '--y'].map((name) => [name, style.getPropertyValue(name)]);
  const follow = (event) => {
    const box = stage.getBoundingClientRect();
    stage.classList.add('held');
    style.setProperty('--x', `${((event.clientX - box.x) / box.width) * 100}%`);
    style.setProperty('--y', `${((event.clientY - box.y) / box.height) * 100}%`);
  };
  stage.addEventListener('pointerdown', follow);
  stage.addEventListener('pointermove', follow);
  stage.addEventListener('pointerleave', () => {
    stage.classList.remove('held');
    for (const [name, value] of home) style.setProperty(name, value);
  });
}

for (const button of document.querySelectorAll('.copy')) {
  button.hidden = false;
  const code = button.previousElementSibling;
  const say = (text) => {
    button.textContent = text || 'Copy';
    button.nextElementSibling.textContent = text;
  };
  button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(code.textContent);
      say('Copied');
    } catch {
      getSelection().selectAllChildren(code);
      say('Selected, now press Ctrl or Cmd + C');
    }
    setTimeout(say, 2500, '');
  });
}
