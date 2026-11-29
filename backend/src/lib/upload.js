import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import multer from 'multer';
import { HttpError } from './http.js';

export const UPLOAD_DIR = path.resolve(process.env.UPLOAD_DIR || './uploads');
export const CV_DIR = path.join(UPLOAD_DIR, 'cv');
export const LOGO_DIR = path.join(UPLOAD_DIR, 'logos');
fs.mkdirSync(CV_DIR, { recursive: true });
fs.mkdirSync(LOGO_DIR, { recursive: true });

const rand = (file) => crypto.randomUUID() + path.extname(file.originalname).toLowerCase();

export const cvUpload = multer({
  storage: multer.diskStorage({ destination: CV_DIR, filename: (req, file, cb) => cb(null, rand(file)) }),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!['.pdf', '.doc', '.docx'].includes(ext)) return cb(new HttpError(400, 'Only PDF, DOC and DOCX files are allowed'));
    cb(null, true);
  }
}).single('file');

export const logoUpload = multer({
  storage: multer.diskStorage({ destination: LOGO_DIR, filename: (req, file, cb) => cb(null, rand(file)) }),
  limits: { fileSize: 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!['.png', '.jpg', '.jpeg', '.webp'].includes(ext)) return cb(new HttpError(400, 'Logo must be PNG, JPG or WEBP'));
    cb(null, true);
  }
}).single('file');

// Reject files whose real content does not match the extension (e.g. an .exe renamed to .pdf).
export function sniffOk(filePath, ext) {
  const fd = fs.openSync(filePath, 'r');
  const buf = Buffer.alloc(8);
  fs.readSync(fd, buf, 0, 8, 0);
  fs.closeSync(fd);
  const hex = buf.toString('hex');
  if (ext === '.pdf') return buf.toString('latin1', 0, 4) === '%PDF';
  if (ext === '.docx') return hex.startsWith('504b0304');
  if (ext === '.doc') return hex.startsWith('d0cf11e0');
  if (['.jpg', '.jpeg'].includes(ext)) return hex.startsWith('ffd8ff');
  if (ext === '.png') return hex.startsWith('89504e47');
  if (ext === '.webp') return buf.toString('latin1', 0, 4) === 'RIFF';
  return false;
}

export function removeFile(p) { try { fs.unlinkSync(p); } catch { /* ignore */ } }
