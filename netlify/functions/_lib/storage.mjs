// Private file storage on any S3-compatible bucket (Cloudflare R2, Backblaze B2, AWS S3).
// Files are never public: buyers get a short-lived signed link after their purchase is checked.
import { S3Client, GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

let client;
function s3() {
  if (!client) {
    for (const k of ['S3_ENDPOINT', 'S3_BUCKET', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY']) {
      if (!process.env[k]) throw new Error(`${k} is not set`);
    }
    client = new S3Client({
      region: process.env.S3_REGION || 'auto',
      endpoint: process.env.S3_ENDPOINT,
      credentials: {
        accessKeyId: process.env.S3_ACCESS_KEY_ID,
        secretAccessKey: process.env.S3_SECRET_ACCESS_KEY,
      },
    });
  }
  return client;
}

const TYPES = { mp3: 'audio/mpeg', wav: 'audio/wav', flac: 'audio/flac', zip: 'application/zip', aiff: 'audio/aiff' };

export async function signedFileUrl(path, { filename, inline = false, expiresIn = 600 } = {}) {
  const ext = path.split('.').pop().toLowerCase();
  const name = filename ? `${filename}.${ext}` : path.split('/').pop();
  const ascii = name.replace(/[^\x20-\x7e]/g, '_').replace(/"/g, "'");
  const command = new GetObjectCommand({
    Bucket: process.env.S3_BUCKET,
    Key: path,
    ResponseContentType: TYPES[ext] || 'application/octet-stream',
    ResponseContentDisposition: inline
      ? 'inline'
      : `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`,
  });
  return getSignedUrl(s3(), command, { expiresIn });
}
