/**
 * Which visitor sign-in methods this deployment can actually offer. The login
 * page shows only these, and says plainly when a method isn't set up, instead
 * of a button that does nothing.
 *
 *  - Google: GOOGLE_CLIENT_ID + GOOGLE_CLIENT_SECRET
 *  - Email link: RESEND_API_KEY (the app's mail provider, src/core/adapters/email.ts)
 */
export interface SignInMethods {
  google: boolean;
  email: boolean;
}

export function signInMethods(env: NodeJS.ProcessEnv = process.env): SignInMethods {
  return {
    google: Boolean(env.GOOGLE_CLIENT_ID?.trim() && env.GOOGLE_CLIENT_SECRET?.trim()),
    email: Boolean(env.RESEND_API_KEY?.trim()),
  };
}
