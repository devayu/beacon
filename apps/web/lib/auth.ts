import { prisma } from "@beacon/db";
import { logger } from "@beacon/logger";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { anonymous } from "better-auth/plugins/anonymous";
import { claimGuestScan } from "./claim-guest-scan";

const env = process.env;

// A provider appears once both of its keys are set.
const google = env.GOOGLE_CLIENT_ID &&
  env.GOOGLE_CLIENT_SECRET && {
    clientId: env.GOOGLE_CLIENT_ID,
    clientSecret: env.GOOGLE_CLIENT_SECRET,
    prompt: "select_account" as const,
  };
const github = env.GITHUB_CLIENT_ID &&
  env.GITHUB_OAUTH_SECRET && {
    clientId: env.GITHUB_CLIENT_ID,
    clientSecret: env.GITHUB_OAUTH_SECRET,
  };

export type Provider = "google" | "github";
export const providers: Provider[] = [
  ...(google ? (["google"] as const) : []),
  ...(github ? (["github"] as const) : []),
];

export const auth = betterAuth({
  database: prismaAdapter(prisma, {
    provider: "postgresql",
  }),
  emailAndPassword: {
    enabled: true,
  },
  socialProviders: {
    ...(google ? { google } : {}),
    ...(github ? { github } : {}),
  },
  // Provider sign-in problems come back to our own form with ?error=.
  onAPIError: { errorURL: "/sign-in" },
  // Visitors' sessions are created by startGuestScan, behind its limits.
  disabledPaths: ["/sign-in/anonymous", "/delete-anonymous-user"],
  plugins: [
    anonymous({
      generateName: () => "Visitor",
      onLinkAccount: async ({ anonymousUser, newUser }) => {
        // Signing in must still work if the report can't be moved.
        try {
          await claimGuestScan(anonymousUser.user.id, newUser.user);
        } catch (error) {
          logger.error("Could not save the visitor's scan", error);
        }
      },
    }),
    // Last, so cookies set by the other plugins reach server actions.
    nextCookies(),
  ],
});
