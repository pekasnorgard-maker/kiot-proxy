const { dispatchApi } = require('../routes/apiRouter');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  try {
    const parsed = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    let body = req.body;
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch {
        body = {};
      }
    }

    const result = await dispatchApi({
      method: (req.method || 'GET').toUpperCase(),
      pathname: parsed.pathname,
      query: Object.fromEntries(parsed.searchParams.entries()),
      headers: req.headers || {},
      body: body || {},
    });

    if (result.headers) {
      for (const [k, v] of Object.entries(result.headers)) res.setHeader(k, v);
    }
    res.statusCode = result.status || 200;
    res.end(JSON.stringify(result.data));
  } catch (err) {
    res.statusCode = 500;
    res.end(JSON.stringify({ message: 'Lỗi hệ thống máy chủ.', detail: err?.message || String(err) }));
  }
};
