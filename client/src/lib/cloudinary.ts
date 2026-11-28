/** Adds Cloudinary's automatic format/quality and a max width so phones download small images. */
export function cloudinaryUrl(url: string, width: number): string {
  if (!url.includes('res.cloudinary.com') || !url.includes('/upload/')) return url;
  return url.replace('/upload/', `/upload/f_auto,q_auto,w_${Math.round(width)},c_limit/`);
}

export function cloudinarySrcSet(url: string, width: number): string | undefined {
  if (!url.includes('res.cloudinary.com')) return undefined;
  return [0.5, 1, 2].map((m) => `${cloudinaryUrl(url, width * m)} ${Math.round(width * m)}w`).join(', ');
}
