// GET /api/play/:trackId  →  redirect to a short-lived streaming link for the track's "stream" file.
// Listening is free (like Bandcamp); the stream file can be the full track or a preview clip.
import { findTrack } from './_lib/catalog.mjs';
import { signedFileUrl } from './_lib/storage.mjs';

export default async (req, context) => {
  const found = findTrack(context.params.trackId);
  if (!found || !found.track.stream) return new Response('Not found', { status: 404 });
  const url = await signedFileUrl(found.track.stream, { inline: true, expiresIn: 60 * 60 * 3 });
  return new Response(null, { status: 302, headers: { Location: url, 'Cache-Control': 'no-store' } });
};

export const config = { path: '/api/play/:trackId' };
