import { getEmDashCollection } from "emdash";

export async function getPostPage(options: {
	page?: string;
	cursor?: string;
	limit: number;
	where?: Record<string, string>;
}) {
	const page = options.page === undefined ? 1 : Number(options.page);
	if (!Number.isSafeInteger(page) || page < 1 || page > 10000) return null;
	let cursor = options.cursor;
	for (let current = 1; current <= page; current++) {
		const result = await getEmDashCollection("posts", {
			status: "published",
			orderBy: { published_at: "desc" },
			limit: options.limit,
			where: options.where,
			cursor,
		});
		if (result.error) throw result.error;
		if (current === page) return { ...result, page };
		if (!result.nextCursor) return null;
		cursor = result.nextCursor;
	}
	return null;
}
