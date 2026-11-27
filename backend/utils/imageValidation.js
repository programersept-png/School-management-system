const MAX_LOGO_IMAGE_BYTES = 700 * 1024;
const MAX_PROFILE_IMAGE_BYTES = 400 * 1024;
const MAX_IMAGE_URL_LENGTH = 2048;
const DATA_URL_PATTERN = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/;

const dataUrlLimit = (maxBytes) => Math.ceil(maxBytes / 3) * 4 + 32;
const MAX_LOGO_DATA_URL_LENGTH = dataUrlLimit(MAX_LOGO_IMAGE_BYTES);
const MAX_PROFILE_DATA_URL_LENGTH = dataUrlLimit(MAX_PROFILE_IMAGE_BYTES);

const isHttpUrl = (value) => {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
};

const hasImageSignature = (mime, bytes) => {
  if (mime === 'png') {
    return bytes.length >= 8
      && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  }
  if (mime === 'jpeg') {
    return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (mime === 'webp') {
    return bytes.length >= 12
      && bytes.subarray(0, 4).toString('ascii') === 'RIFF'
      && bytes.subarray(8, 12).toString('ascii') === 'WEBP';
  }
  return false;
};

const normalizeImageValue = (value, options = {}) => {
  const {
    allowUrl = true,
    label = 'Image',
    maxBytes = MAX_PROFILE_IMAGE_BYTES
  } = options;

  if (typeof value !== 'string') {
    return { value: '', error: `${label} must be an image URL or an uploaded image.` };
  }

  const normalized = value.trim();
  if (!normalized) return { value: '', error: '' };

  if (allowUrl && /^https?:\/\//i.test(normalized)) {
    if (normalized.length > MAX_IMAGE_URL_LENGTH || !isHttpUrl(normalized)) {
      return { value: '', error: `${label} URL must be a valid HTTP(S) URL of at most ${MAX_IMAGE_URL_LENGTH} characters.` };
    }
    return { value: normalized, error: '' };
  }

  const match = normalized.match(DATA_URL_PATTERN);
  if (!match) {
    return { value: '', error: `${label} must be a PNG, JPEG, or WebP image.` };
  }
  if (normalized.length > dataUrlLimit(maxBytes)) {
    return { value: '', error: `${label} must be no larger than ${Math.round(maxBytes / 1024)} KB.` };
  }

  const bytes = Buffer.from(match[2], 'base64');
  if (!bytes.length || bytes.toString('base64') !== match[2]) {
    return { value: '', error: `${label} data is not a valid image.` };
  }
  if (bytes.length > maxBytes || !hasImageSignature(match[1], bytes)) {
    return { value: '', error: `${label} must be a valid PNG, JPEG, or WebP image of at most ${Math.round(maxBytes / 1024)} KB.` };
  }

  return { value: normalized, error: '' };
};

const isValidImageValue = (value, options) => !normalizeImageValue(value, options).error;

module.exports = {
  MAX_LOGO_IMAGE_BYTES,
  MAX_LOGO_DATA_URL_LENGTH,
  MAX_PROFILE_IMAGE_BYTES,
  MAX_PROFILE_DATA_URL_LENGTH,
  isValidImageValue,
  normalizeImageValue
};
