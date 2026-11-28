import { cloudinary, cloudinaryConfigured } from '../config/cloudinary';
import { AppError } from '../utils/errors';

export const IMAGE_FOLDER = 'lavish-things';

export async function uploadImage(buffer: Buffer, folder: string) {
  if (!cloudinaryConfigured) {
    throw new AppError(503, 'Image storage is not configured. Add the Cloudinary keys to server/.env', 'CLOUDINARY_MISSING');
  }
  return new Promise<{ url: string; publicId: string; width: number; height: number }>((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      { folder: `${IMAGE_FOLDER}/${folder}`, resource_type: 'image', overwrite: false },
      (err, result) => {
        if (err || !result) return reject(err ?? new Error('Upload failed'));
        resolve({ url: result.secure_url, publicId: result.public_id, width: result.width, height: result.height });
      },
    );
    stream.end(buffer);
  });
}

/** Best-effort delete; only touches assets inside our own folder. */
export async function destroyImages(publicIds: (string | null | undefined)[]) {
  if (!cloudinaryConfigured) return;
  for (const id of publicIds) {
    if (!id || !id.startsWith(`${IMAGE_FOLDER}/`)) continue;
    try {
      await cloudinary.uploader.destroy(id, { invalidate: true });
    } catch (e) {
      console.error('Cloudinary delete failed for', id, e);
    }
  }
}
