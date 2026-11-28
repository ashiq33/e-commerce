import multer from 'multer';
import { AppError } from '../utils/errors';

export const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 10 },
  fileFilter: (_req, file, cb) => {
    if (['image/jpeg', 'image/png', 'image/webp', 'image/avif'].includes(file.mimetype)) cb(null, true);
    else cb(new AppError(400, 'Only JPEG, PNG, WebP or AVIF images up to 5 MB are allowed', 'BAD_FILE'));
  },
});
