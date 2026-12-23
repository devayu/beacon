"use client";

import { Checkbox } from "@/components/ui/checkbox";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { authClient } from "@/lib/auth-client";
import type { Provider } from "@/lib/auth";
import { AuthHeading, AuthSwitch, ProviderButtons, type SaveReport } from "./auth-parts";
import { standardSchemaResolver } from "@hookform/resolvers/standard-schema";
import { useRouter } from "next/navigation";
import * as React from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";

const signInSchema = z.object({
  email: z.email({
    message: "Please enter a valid email address.",
  }),
  password: z.string().min(1, {
    message: "Password is required.",
  }),
  rememberMe: z.boolean(),
});

type SignInFormValues = z.infer<typeof signInSchema>;

const SignInForm = ({
  providers,
  save,
  after = "/overview",
  providerError,
}: {
  providers: Provider[];
  /** Set when the form opens over a visitor's report. */
  save?: SaveReport;
  /** Where to go once signed in. */
  after?: string;
  providerError?: string;
}) => {
  const [isLoading, setIsLoading] = React.useState<boolean>(false);
  const router = useRouter();
  const next = save?.path ?? after;

  const form = useForm<SignInFormValues>({
    resolver: standardSchemaResolver(signInSchema),
    defaultValues: {
      email: "",
      password: "",
      rememberMe: false,
    },
  });
  const rootError = form.formState.errors.root?.message ?? providerError;

  async function handleSubmit({
    email,
    password,
    rememberMe,
  }: SignInFormValues) {
    await authClient.signIn.email(
      {
        email,
        password,
        rememberMe,
        callbackURL: next,
      },
      {
        onRequest: () => {
          setIsLoading(true);
        },
        onSuccess: () => {
          setIsLoading(false);
          if (save) router.refresh();
          else router.push(after);
        },
        onError: (ctx) => {
          setIsLoading(false);
          form.setError("root", {
            type: "manual",
            message: ctx.error.message,
          });
        },
      },
    );
  }

  return (
    <div className="w-full max-w-md">
      <AuthHeading saving={!!save} title="Sign in">
        Welcome back to your Beacon workspace.
      </AuthHeading>

      <ProviderButtons
        providers={providers}
        next={next}
        disabled={isLoading}
        onError={(message) => form.setError("root", { message })}
      />

      <Form {...form}>
        <form onSubmit={form.handleSubmit(handleSubmit)} noValidate>
          <FormField
            control={form.control}
            name="email"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Email</FormLabel>
                <FormControl>
                  <Input
                    placeholder="you@example.com"
                    type="email"
                    autoCapitalize="none"
                    autoComplete="email"
                    disabled={isLoading}
                    {...field}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="password"
            render={({ field }) => (
              <FormItem>
                <div className="flex items-center justify-between">
                  <FormLabel>Password</FormLabel>
                </div>
                <FormControl>
                  <Input
                    type="password"
                    placeholder="Enter your password"
                    autoComplete="current-password"
                    disabled={isLoading}
                    {...field}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="rememberMe"
            render={({ field }) => (
              <FormItem className="flex items-center">
                <FormControl>
                  <Checkbox
                    checked={field.value}
                    onCheckedChange={field.onChange}
                    disabled={isLoading}
                  />
                </FormControl>
                <div className="space-y-1 leading-none">
                  <FormLabel className="text-sm font-normal">
                    Remember me
                  </FormLabel>
                </div>
              </FormItem>
            )}
          />

          {rootError && (
            <p role="alert" className="text-sm text-destructive">
              {rootError}
            </p>
          )}

          <Button type="submit" disabled={isLoading} className="w-full">
            {isLoading ? "Signing in..." : "Sign in"}
          </Button>
        </form>
      </Form>

      <AuthSwitch to="sign-up" after={after} onSwitch={save?.onSwitch} />
    </div>
  );
};

export default SignInForm;
