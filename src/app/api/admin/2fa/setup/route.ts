import { ok, err, parseError } from "@/lib/http";
import { getSession } from "@/core/auth/session";
import { prisma } from "@/lib/prisma";
import { adminForSecondFactor } from "@/core/auth/admin-2fa";
import { decryptTotpSecret, encryptTotpSecret, generateTotpSecret, otpauthUri } from "@/lib/totp";
import { qrSvg } from "@/lib/qr";

/**
 * GET  — whether this admin has an authenticator enrolled.
 * POST — start (or restart) enrolment: returns the secret and its QR code.
 *        Refused once enrolment is complete, so a stolen password cannot
 *        replace a working authenticator; an enrolled admin who lost theirs
 *        is reset by the super admin (see README, Admin two-factor sign-in).
 */
export async function GET() {
  try {
    const admin = await adminForSecondFactor(await getSession());
    if (!admin) return err("Forbidden", 403);
    return ok({ enrolled: !!admin.totpEnabledAt });
  } catch (e) {
    return parseError(e);
  }
}

export async function POST() {
  try {
    const admin = await adminForSecondFactor(await getSession());
    if (!admin) return err("Forbidden", 403);
    if (admin.totpEnabledAt) return err("Two-factor sign-in is already set up", 409);

    // Reuse a pending secret so reloading the page does not invalidate a QR
    // code the admin has already scanned.
    const secret = admin.totpSecretEnc ? decryptTotpSecret(admin.totpSecretEnc) : generateTotpSecret();
    if (!admin.totpSecretEnc) {
      await prisma.user.update({
        where: { id: admin.id },
        data: { totpSecretEnc: encryptTotpSecret(secret), totpEnabledAt: null, totpLastCounter: null },
      });
    }

    const uri = otpauthUri(secret, admin.username ?? admin.email ?? admin.id);
    return ok({ secret, uri, qrSvg: qrSvg(uri, { moduleSize: 5, margin: 4 }) });
  } catch (e) {
    return parseError(e);
  }
}
