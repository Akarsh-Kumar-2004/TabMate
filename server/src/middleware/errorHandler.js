import multer from 'multer';
import { env } from '../config/env.js';

export function errorHandler(err, _req, res, _next) {
  let status = err.status || 500;
  let message = err.message;
  if (err instanceof multer.MulterError) {
    status = 400;
    message = err.code === 'LIMIT_FILE_SIZE' ? 'The image must be smaller than 8 MB.' : 'That upload was not accepted.';
  } else if (err.name === 'ValidationError' || err.name === 'CastError') {
    status = 400;
    message = 'Some of the information sent was not valid.';
  } else if (err.type === 'entity.parse.failed') {
    message = 'The request was not valid JSON.';
  }
  if (status >= 500 && !err.status) {
    if (!env.isTest) console.error(err);
    message = 'Something went wrong on our side. Please try again.';
  }
  res.status(status).json({ success: false, error: { message, details: err.details } });
}
