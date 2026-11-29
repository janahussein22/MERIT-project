import fs from 'node:fs';

export function notFoundHandler(req, res) {
  res.status(404).json({ message: 'Route not found' });
}

export function errorHandler(err, req, res, next) {
  if (req.file?.path) { try { fs.unlinkSync(req.file.path); } catch { /* ignore */ } }
  if (err.code === 'LIMIT_FILE_SIZE') return res.status(400).json({ message: 'The file is too large' });
  if (err.code === 'LIMIT_UNEXPECTED_FILE') return res.status(400).json({ message: 'Unexpected file field' });
  if (err.code === 'P2002') return res.status(409).json({ message: 'This record already exists' });
  if (err.code === 'P2025') return res.status(404).json({ message: 'Not found' });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ message: 'Invalid JSON body' });
  const status = err.status || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ message: status >= 500 ? 'Something went wrong on the server' : err.message });
}
