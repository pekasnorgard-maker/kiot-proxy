const { handleApiRoute } = require('../lib/homeproxy');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  try {
    const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const query = Object.fromEntries(parsedUrl.searchParams.entries());

    let body = req.body;
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch {
        body = {};
      }
    }

    const result = await handleApiRoute({
      method: (req.method || 'GET').toUpperCase(),
      pathname: parsedUrl.pathname,
      query,
      headers: req.headers || {},
      body,
    });

    res.statusCode = result.status || 200;
    res.end(JSON.stringify(result.data));
  } catch (err) {
    res.statusCode = 502;
    res.end(
      JSON.stringify({
        message: 'Không thể kết nối tới HomeProxy API.',
        detail: err?.message || String(err),
      })
    );
  }
};
