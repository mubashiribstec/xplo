import NextAuth, { type NextAuthConfig } from "next-auth";
import Google from "next-auth/providers/google";
import Credentials from "next-auth/providers/credentials";
import { PrismaAdapter } from "@auth/prisma-adapter";
import { prisma } from "@/lib/prisma";
import { verifyPassword } from "@/lib/password";
import { rateLimit } from "@/lib/rate-limit";
import { clientIp } from "@/lib/client-ip";
import { sessionUserFromToken } from "./session-user";

/** How long after passing /admin/2fa the session may pick the result up. */
const MFA_HANDOFF_SECS = 120;

// Map legacy EMPLOYER* roles to PARTNER so old JWT tokens upgrade transparently.
const LEGACY_EMPLOYER_ROLES = new Set([
  "EMPLOYER",
  "EMPLOYER_RECRUITER",
  "EMPLOYER_HIRING_MANAGER",
  "EMPLOYER_INTERVIEWER",
]);

function normalizeRole(role: string): string {
  return LEGACY_EMPLOYER_ROLES.has(role) ? "PARTNER" : role;
}

const providers: NextAuthConfig["providers"] = [];

// Google provider — only active when credentials are configured
if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) {
  providers.push(
    Google({
      clientId: process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    })
  );
}

// Admin credentials provider — username + password (stored as scrypt hash in DB)
// Only authenticates users with role=ADMIN.
providers.push(
  Credentials({
    id: "admin-credentials",
    name: "Admin",
    credentials: {
      username: { label: "Username", type: "text" },
      password: { label: "Password", type: "password" },
    },
    async authorize(credentials, request) {
      const username = String(credentials?.username ?? "").trim().toLowerCase();
      const password = String(credentials?.password ?? "");
      if (!username || !password) return null;

      // Throttle password attempts to prevent brute-force against admin
      // accounts. Limit per-username and per-IP; on either limit, fail closed.
      const ip = request?.headers ? clientIp(request as { headers: Headers }) : "unknown";
      const [byUser, byIp] = await Promise.all([
        rateLimit(`admin-login:user:${username}`, 8, 600, { failClosed: true }),
        rateLimit(`admin-login:ip:${ip}`, 20, 600, { failClosed: true }),
      ]);
      if (!byUser.allowed || !byIp.allowed) return null;

      const user = await prisma.user.findFirst({
        where: { username, role: "ADMIN" },
        select: { id: true, username: true, passwordHash: true, role: true, name: true, email: true, bannedAt: true, tokenVersion: true },
      });
      if (!user || !user.passwordHash) return null;
      if (user.bannedAt) return null;

      const valid = verifyPassword(password, user.passwordHash);
      if (!valid) return null;

      return {
        id: user.id,
        name: user.name ?? user.username,
        email: user.email,
        role: user.role,
      };
    },
  })
);

const REFRESH_SECS = 300;
const ADMIN_REFRESH_SECS = 30;

const SESSION_MAX_AGE_SECS =
  parseInt(process.env.SESSION_MAX_AGE_DAYS ?? "30") * 24 * 60 * 60;

export const authConfig: NextAuthConfig = {
  adapter: PrismaAdapter(prisma),
  providers,
  session: { strategy: "jwt", maxAge: SESSION_MAX_AGE_SECS },
  trustHost: true,
  pages: {
    signIn: "/login",
    error: "/login",
  },
  logger: {
    error(err) {
      console.error("[NextAuth] Error:", err instanceof Error ? err.message : String(err));
    },
    warn(code) {
      console.warn("[NextAuth] Warning:", code);
    },
  },
  callbacks: {
    async signIn({ user, account }) {
      if (account && user.id) {
        try {
          await prisma.user.update({
            where: { id: user.id },
            data: { name: user.name ?? user.email?.split("@")[0] ?? "User" },
          });
        } catch {
          // User may not exist yet — adapter creates it first; ignore
        }
      }
      return true;
    },

    async jwt({ token, user, account, trigger }) {
      // A fresh sign-in gets a new session id and has not passed 2FA yet.
      if (user) {
        token.sid = crypto.randomUUID();
        delete token.mfaAt;
      }
      if (!token.sid) token.sid = crypto.randomUUID();

      if (user) {
        token.id = user.id;
        token.role = normalizeRole((user as { role?: string }).role ?? "USER");
        token.phone = (user as { phone?: string }).phone ?? null;
      }

      // On sign-in: hydrate token from DB. Role is database-driven only.
      if (account && token.sub) {
        const dbUser = await prisma.user.findUnique({
          where: { id: token.sub },
          select: { id: true, role: true, phone: true, bannedAt: true, tokenVersion: true },
        });
        if (dbUser) {
          token.role = normalizeRole(dbUser.role);
          token.id = dbUser.id;
          token.phone = dbUser.phone ?? null;
          token.bannedAt = dbUser.bannedAt?.toISOString() ?? null;
          token.tokenVersion = dbUser.tokenVersion;
          token.roleRefreshedAt = Math.floor(Date.now() / 1000);
        }
      }

      // For Credentials provider, token.sub isn't set on the `account` branch.
      // Hydrate from the `user` object instead (returned by authorize()).
      if (!account && user?.id && token.role === undefined) {
        const dbUser = await prisma.user.findUnique({
          where: { id: user.id as string },
          select: { id: true, role: true, phone: true, bannedAt: true, tokenVersion: true },
        });
        if (dbUser) {
          token.role = normalizeRole(dbUser.role);
          token.id = dbUser.id;
          token.phone = dbUser.phone ?? null;
          token.bannedAt = dbUser.bannedAt?.toISOString() ?? null;
          token.tokenVersion = dbUser.tokenVersion;
          token.roleRefreshedAt = Math.floor(Date.now() / 1000);
        }
      }

      // Force immediate role/profile refresh when the client calls session.update()
      if (trigger === "update" && token.id) {
        const dbUser = await prisma.user.findUnique({
          where: { id: token.id as string },
          select: { role: true, name: true, image: true, phone: true, mfaSessionId: true, mfaVerifiedAt: true },
        });
        if (dbUser) {
          // The client cannot mark its own session as two-factor verified:
          // only /api/admin/2fa/verify writes mfaSessionId/mfaVerifiedAt, for
          // this session's sid, moments before the client asks for an update.
          const verifiedAt = dbUser.mfaVerifiedAt ? Math.floor(dbUser.mfaVerifiedAt.getTime() / 1000) : 0;
          const nowSecs = Math.floor(Date.now() / 1000);
          if (
            dbUser.role === "ADMIN" &&
            dbUser.mfaSessionId === token.sid &&
            verifiedAt > 0 &&
            nowSecs - verifiedAt <= MFA_HANDOFF_SECS
          ) {
            token.mfaAt = verifiedAt;
          }
          token.role = normalizeRole(dbUser.role);
          token.name = dbUser.name;
          token.picture = dbUser.image;
          token.phone = dbUser.phone ?? null;
          token.roleRefreshedAt = Math.floor(Date.now() / 1000);
        }
      }

      // Re-fetch role/ban status so changes take effect promptly: every 30 s
      // for an admin, whose token can do the most damage, every 5 min otherwise.
      if (!user && token.id && trigger !== "update") {
        const now = Math.floor(Date.now() / 1000);
        const lastRefresh = (token.roleRefreshedAt as number | undefined) ?? 0;
        const refreshEvery = token.role === "ADMIN" ? ADMIN_REFRESH_SECS : REFRESH_SECS;
        if (now - lastRefresh > refreshEvery) {
          const dbUser = await prisma.user.findUnique({
            where: { id: token.id as string },
            select: { role: true, bannedAt: true, tokenVersion: true },
          });
          // A deleted account must not keep a working session until expiry.
          if (!dbUser) return null as unknown as typeof token;
          if (token.tokenVersion !== undefined && dbUser.tokenVersion !== token.tokenVersion) {
            return null as unknown as typeof token;
          }
          token.role = normalizeRole(dbUser.role);
          token.bannedAt = dbUser.bannedAt?.toISOString() ?? null;
          token.roleRefreshedAt = now;
        }
      }

      return token;
    },

    async session({ session, token }) {
      // Shared with the proxy (auth.edge.ts): id, role (held back for an admin
      // without a fresh second factor), pendingRole, ban state, sid.
      if (token && session.user) Object.assign(session.user, sessionUserFromToken(token));
      return session;
    },
  },
};

export const { handlers, auth, signIn, signOut } = NextAuth(authConfig);
