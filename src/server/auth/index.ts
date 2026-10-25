import { betterAuth } from "better-auth";
import { mongodbAdapter } from "better-auth/adapters/mongodb";
import { nextCookies } from "better-auth/next-js";
import { admin, magicLink, openAPI } from "better-auth/plugins";
import { env } from "@/lib/env";
import db, { client } from "@/server/db";
import { deleteUserCascade } from "@/server/db/helpers/cascade";
import { COLLECTIONS } from "@/server/db/schema";
import { email } from "@/server/email";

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
    admin(),
    magicLink({
      // emails
      sendMagicLink: async ({ email: to, url }) => {
        await email.sendMagicLink(to, { url });
      },
    }),
  ],
  basePath: "/api/auth",
  baseURL: env.NEXT_PUBLIC_BASE_URL,
  secret: env.BETTER_AUTH_SECRET,
  // Passing `client` enables better-auth's multi-document transactions.
  database: mongodbAdapter(db, { client }),
  databaseHooks: {
    user: {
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
