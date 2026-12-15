import { attachDatabasePool } from "@neon/functions";
import { createRemoteJWKSet, errors, jwtVerify } from "jose";
import { Pool, type QueryResultRow } from "pg";
import { z } from "zod";
import { sanitizeBody } from "../lib/content";
import {
  isAllowedOrigin,
  parseAllowedOrigins,
  parseBearerToken,
} from "./security";

const databaseUrl = process.env.DATABASE_URL;
const authBaseUrl = process.env.NEON_AUTH_BASE_URL;
const authJwksUrl = process.env.NEON_AUTH_JWKS_URL;

if (!databaseUrl || !authBaseUrl || !authJwksUrl) {
  throw new Error("Axis API requires the Neon database and Managed Auth environment.");
}

const pool = new Pool({ connectionString: databaseUrl, max: 5 });
attachDatabasePool(pool);

const jwks = createRemoteJWKSet(new URL(authJwksUrl));
const issuer = new URL(authBaseUrl).origin;
const allowedOrigins = parseAllowedOrigins(process.env.API_ALLOWED_ORIGINS);

type Role = "member" | "admin" | "owner";

type Identity = {
  subject: string;
};

interface ActorRow extends QueryResultRow {
  id: string;
  name: string;
  email: string;
  username: string | null;
  bio: string | null;
  avatarUrl: string | null;
  role: Role;
}

class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

const threadInputSchema = z
  .object({
    category: z.enum(["announcements", "field-notes", "questions", "resources"]),
    title: z.string().trim().min(4).max(140),
    body: z.string().trim().min(1).max(12000),
  })
  .strict();

const replyInputSchema = z
  .object({
    body: z.string().trim().min(1).max(8000),
  })
  .strict();

const uuidSchema = z.string().uuid();

function jsonResponse(
  request: Request,
  data: unknown,
  status = 200,
  extraHeaders?: HeadersInit,
) {
  const headers = corsHeaders(request);
  headers.set("Content-Type", "application/json; charset=utf-8");
  new Headers(extraHeaders).forEach((value, key) => headers.set(key, value));
  return new Response(JSON.stringify(data), { status, headers });
}

function corsHeaders(request: Request) {
  const headers = new Headers({
    "Cache-Control": "no-store",
    Vary: "Origin",
  });
  const origin = request.headers.get("origin");

  if (origin && allowedOrigins.has(origin)) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Access-Control-Allow-Headers", "authorization, content-type");
    headers.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    headers.set("Access-Control-Max-Age", "600");
  }

  return headers;
}

function errorResponse(
  request: Request,
  status: number,
  code: string,
  message: string,
  extraHeaders?: HeadersInit,
) {
  return jsonResponse(request, { error: { code, message } }, status, extraHeaders);
}

async function authenticate(request: Request): Promise<Identity> {
  const token = parseBearerToken(request.headers.get("authorization"));
  if (!token) {
    throw new ApiError(401, "unauthorized", "A valid bearer token is required.");
  }

  try {
    const { payload } = await jwtVerify(token, jwks, { issuer });
    if (typeof payload.sub !== "string" || !payload.sub) {
      throw new ApiError(401, "unauthorized", "The bearer token has no user identity.");
    }

    return {
      subject: payload.sub,
    };
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (
      error instanceof errors.JWKSTimeout ||
      error instanceof errors.JWKSInvalid ||
      error instanceof TypeError
    ) {
      console.error(
        "Axis API could not retrieve the Managed Auth signing keys",
        error instanceof Error ? error.name : "UnknownError",
      );
      throw new ApiError(503, "auth_unavailable", "Auth verification is temporarily unavailable.");
    }
    if (error instanceof errors.JOSEError) {
      throw new ApiError(401, "unauthorized", "The bearer token is invalid or expired.");
    }
    throw error;
  }
}

async function getActor(identity: Identity) {
  const { rows } = await pool.query<ActorRow>(
    `SELECT
       id,
       name,
       email,
       username,
       bio,
       avatar_url AS "avatarUrl",
       role
     FROM users
     WHERE id = $1
     LIMIT 1`,
    [identity.subject],
  );

  if (!rows[0]) {
    throw new ApiError(
      403,
      "profile_not_found",
      "Complete your Axis profile setup before using the API.",
    );
  }

  return rows[0];
}

async function readJson(request: Request, maxBytes: number): Promise<unknown> {
  const contentType = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (contentType !== "application/json") {
    throw new ApiError(415, "unsupported_media_type", "Send a JSON request body.");
  }

  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    throw new ApiError(413, "body_too_large", "The request body is too large.");
  }

  if (!request.body) {
    throw new ApiError(400, "invalid_json", "A JSON request body is required.");
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    totalBytes += value.byteLength;
    if (totalBytes > maxBytes) {
      await reader.cancel();
      throw new ApiError(413, "body_too_large", "The request body is too large.");
    }

    chunks.push(value);
  }

  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    return JSON.parse(new TextDecoder().decode(bytes)) as unknown;
  } catch {
    throw new ApiError(400, "invalid_json", "The request body is not valid JSON.");
  }
}

function parseLimit(value: string | null, fallback: number, maximum: number) {
  if (value === null) return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new ApiError(400, "invalid_limit", "The limit must be a positive whole number.");
  }
  return Math.min(parsed, maximum);
}

async function handleRequest(request: Request): Promise<Response> {
  const origin = request.headers.get("origin");
  if (!isAllowedOrigin(origin, allowedOrigins)) {
    return errorResponse(request, 403, "origin_not_allowed", "This origin is not allowed.");
  }

  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: corsHeaders(request),
    });
  }

  const url = new URL(request.url);
  const pathname = url.pathname.replace(/\/+$/, "") || "/";
  const threadRepliesMatch = /^\/v1\/threads\/([^/]+)\/replies$/.exec(pathname);
  const repliesThreadId = threadRepliesMatch
    ? uuidSchema.safeParse(threadRepliesMatch[1])
    : null;

  let route: "me" | "assignments" | "perks" | "threads" | "replies" | null = null;
  let allowedMethods: string[] = [];

  if (pathname === "/v1/me") {
    route = "me";
    allowedMethods = ["GET"];
  } else if (pathname === "/v1/assignments") {
    route = "assignments";
    allowedMethods = ["GET"];
  } else if (pathname === "/v1/perks") {
    route = "perks";
    allowedMethods = ["GET"];
  } else if (pathname === "/v1/threads") {
    route = "threads";
    allowedMethods = ["GET", "POST"];
  } else if (threadRepliesMatch && repliesThreadId?.success) {
    route = "replies";
    allowedMethods = ["GET", "POST"];
  }

  if (!route) {
    return errorResponse(request, 404, "not_found", "The requested API route was not found.");
  }

  if (!allowedMethods.includes(request.method)) {
    return errorResponse(
      request,
      405,
      "method_not_allowed",
      "This method is not supported for the route.",
      { Allow: allowedMethods.join(", ") },
    );
  }

  try {
    const identity = await authenticate(request);
    const actor = await getActor(identity);

    if (route === "me") {
      return jsonResponse(request, { user: actor });
    }

    if (route === "assignments") {
      const limit = parseLimit(url.searchParams.get("limit"), 50, 100);
      const { rows } = await pool.query(
        `SELECT
           id,
           title,
           description,
           start_time AS "startTime",
           end_time AS "endTime",
           status
         FROM assignments
         WHERE assigned_to = $1
         ORDER BY start_time ASC
         LIMIT $2`,
        [actor.id, limit],
      );
      return jsonResponse(request, { assignments: rows });
    }

    if (route === "perks") {
      const { rows } = await pool.query(
        `SELECT
           id,
           title,
           description,
           redeem_code_or_url AS "redeemCodeOrUrl",
           min_role AS "minRole"
         FROM perks
         WHERE is_active = true
           AND min_role <= $1::member_role
         ORDER BY created_at DESC
         LIMIT 100`,
        [actor.role],
      );
      return jsonResponse(request, { perks: rows });
    }

    if (route === "threads" && request.method === "GET") {
      const limit = parseLimit(url.searchParams.get("limit"), 30, 50);
      const { rows } = await pool.query(
        `SELECT
           t.id,
           t.category,
           t.title,
           t.body,
           t.is_pinned AS "isPinned",
           t.created_at AS "createdAt",
           t.updated_at AS "updatedAt",
           u.id AS "authorId",
           u.name AS "authorName",
           u.username AS "authorUsername",
           COUNT(r.id)::int AS "replyCount"
         FROM forum_threads t
         JOIN users u ON u.id = t.author_id
         LEFT JOIN forum_replies r ON r.thread_id = t.id
         GROUP BY t.id, u.id
         ORDER BY t.is_pinned DESC, t.created_at DESC
         LIMIT $1`,
        [limit],
      );
      return jsonResponse(request, { threads: rows });
    }

    if (route === "threads" && request.method === "POST") {
      const parsed = threadInputSchema.safeParse(await readJson(request, 16_384));
      if (!parsed.success) {
        throw new ApiError(
          400,
          "invalid_thread",
          "Provide a supported category, a 4–140 character title, and a message up to 12,000 characters.",
        );
      }

      const body = sanitizeBody(parsed.data.body);
      if (!body) {
        throw new ApiError(400, "empty_thread", "The message is empty after unsafe markup was removed.");
      }

      const { rows } = await pool.query(
        `INSERT INTO forum_threads (id, author_id, category, title, body)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING
           id,
           category,
           title,
           body,
           created_at AS "createdAt"`,
        [crypto.randomUUID(), actor.id, parsed.data.category, parsed.data.title, body],
      );
      return jsonResponse(request, { thread: rows[0] }, 201);
    }

    if (route === "replies") {
      const threadId = repliesThreadId?.success
        ? repliesThreadId.data.toLowerCase()
        : "";

      if (request.method === "GET") {
        const limit = parseLimit(url.searchParams.get("limit"), 50, 100);
        const thread = await pool.query(
          "SELECT id FROM forum_threads WHERE id = $1 LIMIT 1",
          [threadId],
        );
        if (!thread.rows[0]) {
          throw new ApiError(404, "thread_not_found", "That discussion was not found.");
        }

        const { rows } = await pool.query(
          `SELECT
             r.id,
             r.thread_id AS "threadId",
             r.body,
             r.created_at AS "createdAt",
             u.id AS "authorId",
             u.name AS "authorName",
             u.username AS "authorUsername"
           FROM forum_replies r
           JOIN users u ON u.id = r.author_id
           WHERE r.thread_id = $1
           ORDER BY r.created_at ASC
           LIMIT $2`,
          [threadId, limit],
        );
        return jsonResponse(request, { replies: rows });
      }

      const parsed = replyInputSchema.safeParse(await readJson(request, 12_288));
      if (!parsed.success) {
        throw new ApiError(400, "invalid_reply", "Provide a message up to 8,000 characters.");
      }

      const body = sanitizeBody(parsed.data.body);
      if (!body) {
        throw new ApiError(400, "empty_reply", "The reply is empty after unsafe markup was removed.");
      }

      const { rows } = await pool.query(
        `INSERT INTO forum_replies (id, thread_id, author_id, body)
         SELECT $1, thread.id, $3, $4
         FROM forum_threads AS thread
         WHERE thread.id = $2
         RETURNING
           id,
           thread_id AS "threadId",
           body,
           created_at AS "createdAt"`,
        [crypto.randomUUID(), threadId, actor.id, body],
      );
      if (!rows[0]) {
        throw new ApiError(404, "thread_not_found", "That discussion was not found.");
      }
      return jsonResponse(request, { reply: rows[0] }, 201);
    }

    return errorResponse(request, 404, "not_found", "The requested API route was not found.");
  } catch (error) {
    if (error instanceof ApiError) {
      return errorResponse(request, error.status, error.code, error.message);
    }

    console.error(
      "Axis API request failed",
      error instanceof Error ? error.name : "UnknownError",
    );
    return errorResponse(request, 500, "internal_error", "The request could not be completed.");
  }
}

const handler = {
  fetch: handleRequest,
};

export default handler;
