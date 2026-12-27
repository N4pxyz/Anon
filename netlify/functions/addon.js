const BASE = "https://kitsu.io/api/edge";

const HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "public, max-age=300"
};

function response(data, statusCode = 200) {
  return {
    statusCode,
    headers: HEADERS,
    body: JSON.stringify(data)
  };
}

function getAnimeMeta(anime) {
  const a = anime.attributes || {};
  const title =
    a.titles?.en ||
    a.titles?.en_jp ||
    a.canonicalTitle ||
    "Unknown";

  const year = a.startDate
    ? a.startDate.slice(0, 4)
    : undefined;

  return {
    id: `kitsu:${anime.id}`,
    type: "series",
    name: title,
    poster:
      a.posterImage?.large ||
      a.posterImage?.original ||
      a.posterImage?.small ||
      null,
    background:
      a.coverImage?.large ||
      a.coverImage?.original ||
      null,
    description: a.synopsis || "",
    releaseInfo: year || "",
    imdbRating: a.averageRating
      ? (Number(a.averageRating) / 10).toFixed(1)
      : undefined,
    genres: [],
    runtime: a.episodeLength
      ? `${a.episodeLength} min/episode`
      : undefined,
    status: a.status || undefined
  };
}

async function getKitsu(path) {
  const res = await fetch(`${BASE}${path}`, {
    headers: {
      Accept: "application/vnd.api+json"
    }
  });

  if (!res.ok) {
    throw new Error(`Kitsu API error: ${res.status}`);
  }

  return res.json();
}

async function getCatalog(catalogId, search) {
  const params = new URLSearchParams();
  params.set("page[limit]", "20");

  if (catalogId === "anime-search") {
    if (!search) return [];
    params.set("filter[text]", search);
    params.set("sort", "popularityRank");
  } else {
    params.set("sort", "popularityRank");
  }

  const result = await getKitsu(`/anime?${params.toString()}`);

  return (result.data || []).map(getAnimeMeta);
}

async function getMeta(id) {
  const match = id.match(/^kitsu:(\d+)$/);
  if (!match) return null;

  const result = await getKitsu(`/anime/${match[1]}`);
  return result.data ? getAnimeMeta(result.data) : null;
}

exports.handler = async (event) => {
  if (event.httpMethod === "OPTIONS") {
    return response({});
  }

  try {
    const path = decodeURIComponent(event.path || "/");

    if (path.endsWith("/manifest.json")) {
      return response({
        id: "com.n4pxyz.anon",
        version: "1.0.0-beta.1",
        name: "Anon",
        description: "Anime catalog powered by Kitsu metadata",
        resources: ["catalog", "meta"],
        types: ["series"],
        idPrefixes: ["kitsu:"],
        catalogs: [
          {
            type: "series",
            id: "anime-popular",
            name: "Anime Popular"
          },
          {
            type: "series",
            id: "anime-search",
            name: "Cari Anime",
            extra: [
              {
                name: "search",
                isRequired: true
              }
            ]
          }
        ],
        behaviorHints: {
          adult: false
        }
      });
    }

    const catalogMatch = path.match(
      /catalog\/series\/([^/]+)\.json$/
    );

    if (catalogMatch) {
      const catalogParts = catalogMatch[1].split("/");
      const catalogId = catalogParts[0];

      let search =
        event.queryStringParameters?.search || "";

      for (const part of catalogParts.slice(1)) {
        if (part.startsWith("search=")) {
          search = decodeURIComponent(
            part.slice("search=".length)
          );
        }
      }

      const metas = await getCatalog(catalogId, search);
      return response({ metas });
    }

    const metaMatch = path.match(
      /meta\/series\/([^/]+)\.json$/
    );

    if (metaMatch) {
      const meta = await getMeta(metaMatch[1]);

      if (!meta) {
        return response({ meta: null }, 404);
      }

      return response({ meta });
    }

    return response({
      error: "Route not found",
      path
    }, 404);

  } catch (error) {
    return response({
      error: "Addon error",
      message: error.message
    }, 500);
  }
};
