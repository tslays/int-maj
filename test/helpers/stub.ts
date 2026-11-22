/**
 * A partial fixture typed as the whole thing: a pure app module reads only a
 * few fields of a payload or view, so a test builds just those and says so
 * here, in one place, rather than inventing the rest.
 */
export function stub<T>(value: unknown): T {
  return value as T;
}
