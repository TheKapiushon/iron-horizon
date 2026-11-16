Promise.all([
  import('../src/ui/tacticalMap.js'),
  import('../src/ui/directControlHud.js'),
  import('../src/ui/i18n.js'),
  import('../src/ui/menuManager.js'),
  import('../src/render/chaseCamera.js'),
  import('../src/render/directInput.js'),
  import('../src/render/renderer.js'),
  import('../src/core/projectile.js')
]).then(() => {
  console.log('All modules loaded and parsed cleanly!');
}).catch(err => {
  console.error('Module load error:', err);
  process.exit(1);
});
