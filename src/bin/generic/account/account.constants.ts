/** "+234-9068075097": a country code, a dash, then the digits. */
export const PHONE_PATTERN = /^\+\d{1,4}-\d{4,15}$/;
export const PHONE_MESSAGE =
  'Phone must look like +234-9068075097 (country code, a dash, then the digits).';

/** Profile pictures: jpg, png or webp, up to 5 MB. */
export const AVATAR_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp'];
export const AVATAR_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const AVATAR_MAX_BYTES = 5 * 1024 * 1024;
