/** For `raidDates`: when a raid was confirmed, and which of its dates changed. */
export const RAID_EXTRAS = `(extract(epoch FROM r.created_at) * 1000)::float8 AS since,
	coalesce((SELECT jsonb_agg(jsonb_build_object('week', c.week::text, 'movedTo', (extract(epoch FROM c.moved_to) * 1000)::bigint)) FROM raid_changes c WHERE c.raid_id = r.id), '[]') AS changes`;
