const express = require('express');
const app = express();
const PORT = process.env.PORT || 3000;

app.get('/api/hello', (req, res) => {
  res.json({
    message: 'Hello from backend!',
    timestamp: new Date().toISOString(),
    method: req.method,
    path: req.path
  });
});

app.listen(PORT, () => {
  console.log(`Backend server running on port ${PORT}`);
});
