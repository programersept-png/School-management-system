const ALLOWED_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const MAX_SOURCE_IMAGE_BYTES = 8 * 1024 * 1024;
const dataUrlLimit = (maxBytes) => Math.ceil(maxBytes / 3) * 4 + 32;
export const MAX_PROFILE_DATA_URL_LENGTH = dataUrlLimit(400 * 1024);
export const MAX_LOGO_DATA_URL_LENGTH = dataUrlLimit(700 * 1024);

const loadImage = (file) => new Promise((resolve, reject) => {
  const objectUrl = URL.createObjectURL(file);
  const image = new Image();
  image.onload = () => {
    URL.revokeObjectURL(objectUrl);
    resolve(image);
  };
  image.onerror = () => {
    URL.revokeObjectURL(objectUrl);
    reject(new Error('This image could not be read. Choose a different PNG, JPEG, or WebP file.'));
  };
  image.src = objectUrl;
});

export const prepareImageFile = async (file, options = {}) => {
  const {
    maxDimension = 512,
    maxDataUrlLength = 560000,
    shape = 'square'
  } = options;

  if (!ALLOWED_IMAGE_TYPES.has(file?.type)) {
    throw new Error('Choose a PNG, JPEG, or WebP image.');
  }
  if (file.size > MAX_SOURCE_IMAGE_BYTES) {
    throw new Error('Choose an image no larger than 8 MB.');
  }

  const image = await loadImage(file);
  if (!image.naturalWidth || !image.naturalHeight) {
    throw new Error('This image has no readable dimensions.');
  }

  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Image processing is not available in this browser.');

  if (shape === 'square') {
    const side = Math.min(image.naturalWidth, image.naturalHeight, maxDimension);
    canvas.width = side;
    canvas.height = side;
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, side, side);
    context.drawImage(
      image,
      (image.naturalWidth - side) / 2,
      (image.naturalHeight - side) / 2,
      side,
      side,
      0,
      0,
      side,
      side
    );
  } else {
    const scale = Math.min(1, maxDimension / image.naturalWidth, maxDimension / image.naturalHeight);
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
  }

  let dataUrl = canvas.toDataURL('image/webp', 0.88);
  if (!dataUrl.startsWith('data:image/webp;base64,')) {
    dataUrl = canvas.toDataURL('image/png');
  }
  if (dataUrl.length > maxDataUrlLength) {
    throw new Error('The processed image is still too large. Choose a simpler or smaller image.');
  }
  return dataUrl;
};
