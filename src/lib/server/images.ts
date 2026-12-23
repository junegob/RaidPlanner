import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { query } from './db.ts';

export type ImageKind = 'logo' | 'picture';
const MAX_UPLOAD = 5 * 1024 * 1024;
/** All groups together. The disk is shared with other apps. */
const MAX_TOTAL = 1024 * 1024 * 1024;

sharp.concurrency(1);
sharp.cache(false);

/** Re-encodes the picture, which also drops location and camera data. Throws a message for the user. */
export async function prepareImage(file: File, kind: ImageKind): Promise<Buffer> {
	if (file.size > MAX_UPLOAD) throw new ImageError('Images can be up to 5 MB.');
	const input = Buffer.from(await file.arrayBuffer());
	try {
		const image = sharp(input, { limitInputPixels: 40_000_000 });
		const { format } = await image.metadata();
		if (!['jpeg', 'png', 'webp', 'gif'].includes(format ?? '')) throw new Error(format);
		const size = kind === 'logo' ? { width: 256, height: 256 } : { width: 1200, height: 675 };
		return await image
			.rotate()
			.resize({ ...size, fit: 'inside', withoutEnlargement: true })
			.webp({ quality: 80 })
			.toBuffer();
	} catch {
		throw new ImageError('That file could not be read. Use a JPEG, PNG, WebP or GIF image.');
	}
}

export class ImageError extends Error {}

export async function saveImage(groupId: string, kind: ImageKind, data: Buffer) {
	const [{ total }] = await query<{ total: string }>('SELECT coalesce(sum(bytes), 0) AS total FROM images');
	if (Number(total) + data.length > MAX_TOTAL) throw new ImageError('Image storage is full right now.');
	const version = createHash('sha256').update(data).digest('hex').slice(0, 12);
	await query(
		`INSERT INTO images (group_id, kind, data, bytes, version) VALUES ($1, $2, $3, $4, $5)
		 ON CONFLICT (group_id, kind) DO UPDATE SET data = $3, bytes = $4, version = $5`,
		[groupId, kind, data, data.length, version]
	);
}
