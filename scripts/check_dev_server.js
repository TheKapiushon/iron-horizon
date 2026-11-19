async function check() {
  try {
    const res = await fetch('http://127.0.0.1:5173');
    console.log('Dev server status:', res.status);
  } catch (e) {
    console.error('Dev server error:', e.message);
  }
}
check();
