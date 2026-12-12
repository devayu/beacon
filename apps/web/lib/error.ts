export type ActionError = { error: string };

export type ServerActionResponse<T> = ActionError | T;

export function isActionError(value: unknown): value is ActionError {
  return (
    typeof value === "object" &&
    value !== null &&
    "error" in value &&
    typeof value.error === "string"
  );
}
