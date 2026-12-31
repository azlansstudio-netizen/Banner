const MAX_BYTES = 750_000; // Safe margin beneath Firestore's 1 MiB document limit (base64 overhead included)

export interface CompressedImageResult {
  dataUrl: string;
  mimeType: string;
  width: number;
  height: number;
  approxBytes: number;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read the selected image file.'));
      }
    };
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('The selected file could not be decoded as an image.'));
    img.src = src;
  });
}

function estimateDataUrlBytes(dataUrl: string): number {
  const comma = dataUrl.indexOf(',');
  const base64Len = comma >= 0 ? dataUrl.length - comma - 1 : dataUrl.length;
  return Math.round((base64Len * 3) / 4);
}

/**
 * Validates and compresses any browser-supported image into a Firestore-safe
 * data URL. Preserves small animated GIFs untouched.
 */
export async function compressBannerImage(file: File): Promise<CompressedImageResult> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please select a valid image file (JPG, PNG, WebP, or GIF).');
  }

  const rawDataUrl = await readFileAsDataUrl(file);
  const rawBytes = estimateDataUrlBytes(rawDataUrl);

  // Preserve small GIFs directly so animations keep working
  if (file.type === 'image/gif' && rawBytes <= MAX_BYTES) {
    const img = await loadImage(rawDataUrl);
    return {
      dataUrl: rawDataUrl,
      mimeType: file.type,
      width: img.naturalWidth,
      height: img.naturalHeight,
      approxBytes: rawBytes,
    };
  }

  const img = await loadImage(rawDataUrl);
  const origW = img.naturalWidth || 1200;
  const origH = img.naturalHeight || 400;

  // Keep already-small safe raster images directly to avoid unnecessary re-encoding
  const safePassthrough = ['image/png', 'image/jpeg', 'image/webp'].includes(file.type);
  if (safePassthrough && rawBytes <= 380_000 && origW <= 1600 && origH <= 900) {
    return {
      dataUrl: rawDataUrl,
      mimeType: file.type,
      width: origW,
      height: origH,
      approxBytes: rawBytes,
    };
  }

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Your browser could not process this image.');
  }

  const maxWidths = [1400, 1200, 1000, 820, 680];
  const qualities = [0.84, 0.74, 0.64, 0.54, 0.45];
  const formats = ['image/webp', 'image/jpeg'];

  for (const maxW of maxWidths) {
    const scale = Math.min(1, maxW / origW);
    const targetW = Math.max(1, Math.round(origW * scale));
    const targetH = Math.max(1, Math.round(origH * scale));
    canvas.width = targetW;
    canvas.height = targetH;

    // Fill white behind transparent PNGs when falling back to JPEG
    ctx.clearRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    for (const mime of formats) {
      for (const q of qualities) {
        if (mime === 'image/jpeg') {
          ctx.globalCompositeOperation = 'destination-over';
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, targetW, targetH);
          ctx.globalCompositeOperation = 'source-over';
        }
        const out = canvas.toDataURL(mime, q);
        if (!out.startsWith(`data:${mime}`)) continue;
        const bytes = estimateDataUrlBytes(out);
        if (bytes <= MAX_BYTES && out.length <= 920_000) {
          return {
            dataUrl: out,
            mimeType: mime,
            width: targetW,
            height: targetH,
            approxBytes: bytes,
          };
        }
      }
    }
  }

  throw new Error('Image is still too large after compression. Please choose a smaller image.');
}

const MAX_DOCTOR_BYTES = 220_000;

/**
 * Validates and resizes a doctor portrait image so clinic directory documents
 * remain fast to load (target <= 220 KB, max 480px dimension).
 */
export async function compressDoctorPhoto(
  file: File,
  opts?: { maxDim?: number; maxBytes?: number }
): Promise<CompressedImageResult> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please select a valid image file (JPG, PNG, WebP, or GIF).');
  }

  const rawDataUrl = await readFileAsDataUrl(file);
  const img = await loadImage(rawDataUrl);
  const origW = img.naturalWidth || 400;
  const origH = img.naturalHeight || 400;

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Your browser could not process this image.');
  }

  const targetMaxBytes = opts?.maxBytes ?? MAX_DOCTOR_BYTES;
  const targetMaxLength = Math.round(targetMaxBytes * 1.42);
  const topDim = opts?.maxDim ?? 480;
  const maxDims = [topDim, Math.round(topDim * 0.8), Math.round(topDim * 0.62), Math.round(topDim * 0.48)]
    .map((n) => Math.max(120, n));
  const qualities = [0.82, 0.72, 0.6, 0.48, 0.38];
  const formats = ['image/webp', 'image/jpeg'];

  for (const maxDim of maxDims) {
    const scale = Math.min(1, maxDim / Math.max(origW, origH));
    const targetW = Math.max(1, Math.round(origW * scale));
    const targetH = Math.max(1, Math.round(origH * scale));
    canvas.width = targetW;
    canvas.height = targetH;

    for (const mime of formats) {
      for (const q of qualities) {
        ctx.clearRect(0, 0, targetW, targetH);
        if (mime === 'image/jpeg') {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, targetW, targetH);
        }
        ctx.drawImage(img, 0, 0, targetW, targetH);
        const out = canvas.toDataURL(mime, q);
        if (!out.startsWith(`data:${mime}`)) continue;
        const bytes = estimateDataUrlBytes(out);
        if (bytes <= targetMaxBytes && out.length <= targetMaxLength) {
          return {
            dataUrl: out,
            mimeType: mime,
            width: targetW,
            height: targetH,
            approxBytes: bytes,
          };
        }
      }
    }
  }

  throw new Error('Doctor photo is too large. Please pick a smaller image.');
}

const MAX_REPORT_BYTES = 380_000;

/**
 * Validates and compresses a lab report scan/photo (JPG, PNG, WebP) so text
 * remains legible while staying comfortably within Firestore's 1 MiB limit.
 */
export async function compressReportAttachment(file: File): Promise<CompressedImageResult> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please upload an image scan (JPG, PNG, or WebP) of the report.');
  }

  const rawDataUrl = await readFileAsDataUrl(file);
  const img = await loadImage(rawDataUrl);
  const origW = img.naturalWidth || 900;
  const origH = img.naturalHeight || 1200;

  const safePassthrough = ['image/png', 'image/jpeg', 'image/webp'].includes(file.type);
  const rawBytes = estimateDataUrlBytes(rawDataUrl);
  if (safePassthrough && rawBytes <= MAX_REPORT_BYTES && rawDataUrl.length <= 530_000) {
    return {
      dataUrl: rawDataUrl,
      mimeType: file.type,
      width: origW,
      height: origH,
      approxBytes: rawBytes,
    };
  }

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Your browser could not process this report image.');
  }

  const maxDims = [1400, 1150, 960, 800, 680];
  const qualities = [0.84, 0.74, 0.62, 0.5];
  const formats = ['image/webp', 'image/jpeg'];

  for (const maxDim of maxDims) {
    const scale = Math.min(1, maxDim / Math.max(origW, origH));
    const targetW = Math.max(1, Math.round(origW * scale));
    const targetH = Math.max(1, Math.round(origH * scale));
    canvas.width = targetW;
    canvas.height = targetH;

    for (const mime of formats) {
      for (const q of qualities) {
        ctx.clearRect(0, 0, targetW, targetH);
        if (mime === 'image/jpeg') {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, targetW, targetH);
        }
        ctx.drawImage(img, 0, 0, targetW, targetH);
        const out = canvas.toDataURL(mime, q);
        if (!out.startsWith(`data:${mime}`)) continue;
        const bytes = estimateDataUrlBytes(out);
        if (bytes <= MAX_REPORT_BYTES && out.length <= 530_000) {
          return {
            dataUrl: out,
            mimeType: mime,
            width: targetW,
            height: targetH,
            approxBytes: bytes,
          };
        }
      }
    }
  }

  throw new Error('Report scan is too large after compression. Please pick a smaller image.');
}
