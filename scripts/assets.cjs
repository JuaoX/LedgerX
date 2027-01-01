async function assets(page) {
  await page.route('http://localhost:4107/**', (route) => {
    const p = new URL(route.request().url()).pathname
    if (!/^\/(?:assets\/[a-zA-Z0-9_.-]+|[a-z.]+)?$/.test(p)) return route.abort()
    return route.fulfill({ path: 'web/dist' + (p === '/' ? '/index.html' : p) })
  })
}
module.exports = assets
