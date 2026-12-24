import { betterAuth } from "better-auth";
import { mongodbAdapter } from "better-auth/adapters/mongodb";
import { APIError } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import {
  admin,
  bearer,
  emailOTP,
  magicLink,
  openAPI,
  phoneNumber,
} from "better-auth/plugins";
import {
  SIGN_IN_OTP_EXPIRES_IN_SECONDS,
  SIGN_IN_OTP_LENGTH,
} from "@/lib/auth-otp";
import { env } from "@/lib/env";
import { IMPERSONATION_SESSION_SECONDS } from "@/lib/impersonation";
import {
  getPhonePlaceholderEmail,
  isPhonePlaceholderEmail,
  isValidPhoneNumber,
  PHONE_SIGNUP_PLACEHOLDER_NAME,
} from "@/lib/phone";
import { getAccountDeletionBlocker } from "@/server/account/deletion";
import db, { client } from "@/server/db";
import { deleteUserCascade } from "@/server/db/helpers/cascade";
import { COLLECTIONS } from "@/server/db/schema";
import { email } from "@/server/email";
import { sendWhatsAppOtp } from "@/server/whatsapp/send-otp";

function nameFromEmail(address: string) {
  return (
    (address.split("@")[0] ?? "")
      .replace(/[._-]+/g, " ")
      .replace(/\d+/g, "")
      .trim()
      .replace(/\b\w/g, (c) => c.toUpperCase()) || "Member"
  );
}

/**
 * The site answers on both the bare domain and www (no redirect), so
 * better-auth must trust both or sign-out/sign-in from the other one fails
 * with INVALID_ORIGIN.
 */
function trustedOrigins(baseUrl: string) {
  try {
    const url = new URL(baseUrl);
    const host = url.host.replace(/^www\./, "");
    return [`${url.protocol}//${host}`, `${url.protocol}//www.${host}`];
  } catch {
    return [];
  }
}

export const auth = betterAuth({
  advanced: {
    database: {
      // Keeps ids as UUID strings in `_id` (the mongodb adapter only coerces
      // ids to ObjectId when no custom generator is set), so ids migrated
      // from Postgres keep working.
      generateId: () => {
        return crypto.randomUUID();
      },
    },
  },
  plugins: [
    nextCookies(),
    openAPI(),
    // The Android app sends `Authorization: Bearer <session token>` (from the
    // `set-auth-token` header after sign-in) instead of the session cookie.
    bearer(),
    admin({
      // Only full admins may "log in as" a user (sales staff can't), and
      // admins can't impersonate other admins (no impersonate-admins grant).
      adminRoles: ["admin"],
      impersonationSessionDuration: IMPERSONATION_SESSION_SECONDS,
    }),
    phoneNumber({
      // Primary sign-in: a 6-digit code sent over WhatsApp. Unknown numbers
      // get an account on the fly (the code proves they own the number).
      otpLength: SIGN_IN_OTP_LENGTH,
      expiresIn: SIGN_IN_OTP_EXPIRES_IN_SECONDS,
      allowedAttempts: 5,
      phoneNumberValidator: (value) => isValidPhoneNumber(value),
      sendOTP: async ({ phoneNumber: to, code }, ctx) => {
        if (
          ctx &&
          env.AUTH_REVIEW_PHONE_NUMBER &&
          env.AUTH_REVIEW_OTP_CODE &&
          to === env.AUTH_REVIEW_PHONE_NUMBER
        ) {
          // Store-review account: swap the random code better-auth just
          // stored for the fixed one, and send nothing. The normal verify
          // route (expiry, attempt limit) still applies.
          const adapter = ctx.context.internalAdapter;
          await adapter.deleteVerificationByIdentifier(to);
          await adapter.createVerificationValue({
            identifier: to,
            value: `${env.AUTH_REVIEW_OTP_CODE}:0`,
            expiresAt: new Date(
              Date.now() + SIGN_IN_OTP_EXPIRES_IN_SECONDS * 1000,
            ),
          });
          return;
        }

        await sendWhatsAppOtp(to, code);
      },
      signUpOnVerification: {
        getTempEmail: getPhonePlaceholderEmail,
        getTempName: () => PHONE_SIGNUP_PLACEHOLDER_NAME,
      },
    }),
    emailOTP({
      // Fallback sign-in ("Use email instead"), mainly for accounts created
      // before phone sign-in existed. Unknown emails get an account on the
      // fly (OTP proves the inbox, so it is created already verified).
      otpLength: 6,
      expiresIn: SIGN_IN_OTP_EXPIRES_IN_SECONDS,
      allowedAttempts: 5,
      storeOTP: "hashed",
      sendVerificationOTP: async ({ email: to, otp, type }) => {
        if (type !== "sign-in") return;
        await email.sendSignInOtp(to, {
          otp,
          expiresInMinutes: SIGN_IN_OTP_EXPIRES_IN_SECONDS / 60,
        });
      },
    }),
    magicLink({
      // emails
      sendMagicLink: async ({ email: to, url }) => {
        await email.sendMagicLink(to, { url });
      },
    }),
  ],
  basePath: "/api/auth",
  baseURL: env.NEXT_PUBLIC_BASE_URL,
  rateLimit: {
    // better-auth's defaults allow 100 requests / 10 s per IP on paths it
    // has no special rule for, which includes the phone OTP routes. Each
    // send is a paid WhatsApp message, so hold those much tighter, but not
    // so tight that users sharing a carrier-NAT IP block each other.
    customRules: {
      "/phone-number/send-otp": { window: 60, max: 10 },
      "/phone-number/verify": { window: 60, max: 20 },
    },
  },
  trustedOrigins: trustedOrigins(env.NEXT_PUBLIC_BASE_URL),
  secret: env.BETTER_AUTH_SECRET,
  // Passing `client` enables better-auth's multi-document transactions.
  database: mongodbAdapter(db, { client }),
  databaseHooks: {
    user: {
      create: {
        // OTP sign-in can create an account from just an email; derive a
        // readable name ("asha.k" -> "Asha K") so it's never blank.
        before: async (user) => ({
          data: {
            ...user,
            name:
              user.name?.trim() ||
              (isPhonePlaceholderEmail(user.email)
                ? PHONE_SIGNUP_PLACEHOLDER_NAME
                : nameFromEmail(user.email)),
          },
        }),
      },
      delete: {
        // Replaces the ON DELETE CASCADE / SET NULL foreign keys that pointed
        // at app_user (photographer subtree, bookmarks, notifications, events).
        after: async (user) => {
          await deleteUserCascade(user.id);
        },
      },
    },
  },
  session: {
    modelName: COLLECTIONS.session,
    // 30 days, renewed at most once a day while used, so a photographer who
    // opens the app weekly stays signed in.
    expiresIn: 60 * 60 * 24 * 30,
    updateAge: 60 * 60 * 24,
  },
  account: {
    modelName: COLLECTIONS.account,
  },
  verification: {
    modelName: COLLECTIONS.verification,
  },
  user: {
    modelName: COLLECTIONS.user,
    additionalFields: {
      role: {
        type: "string",
        required: false,
        input: false,
      },
    },
    deleteUser: {
      // Self-service deletion (required by the app stores). With no password
      // or email step, better-auth only accepts a fresh session, so the
      // client app re-verifies the phone number right before deleting.
      enabled: true,
      beforeDelete: async (user) => {
        const blocker = await getAccountDeletionBlocker(
          user as { id: string; role?: string | null },
        );
        if (blocker) {
          throw new APIError("FORBIDDEN", { message: blocker });
        }
      },
    },
    changeEmail: {
      enabled: true,

      // emails
      sendChangeEmailConfirmation: async ({ user, url, newEmail }) => {
        await email.sendEmailChange(user.email, {
          name: user.name,
          newEmail,
          url,
        });
      },
    },
  },
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: true,

    // emails
    sendResetPassword: async ({ url, user }) => {
      await email.sendPasswordReset(user.email, { name: user.name, url });
    },
    onPasswordReset: async ({ user }) => {
      await email.sendPasswordResetSuccess(user.email, { name: user.name });
    },
  },
  emailVerification: {
    autoSignInAfterVerification: true,
    sendOnSignIn: false,
    sendOnSignUp: false,

    // emails
    sendVerificationEmail: async ({ url, user }) => {
      await email.sendVerifyEmail(user.email, { name: user.name, url });
    },
    afterEmailVerification: async ({ name, email: userEmail }) => {
      await email.sendEmailVerified(userEmail, { name, email: userEmail });
    },
  },
});
