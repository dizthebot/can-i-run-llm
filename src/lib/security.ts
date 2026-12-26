/**
 * Security utilities for HTML script serialization, upstream Hugging Face
 * repository identifier validation, and external affiliate URL verification.
 */

const STRICT_HF_REPO_REGEX = /^[A-Za-z0-9_.-]{1,64}\/[A-Za-z0-9_.-]{1,96}$/;

/**
 * Serializes arbitrary data into JSON safe for embedding inside HTML `<script>` tags
 * (`application/json` or `application/ld+json`).
 * Escapes `<`, `>`, `&`, U+2028, and U+2029 so `</script>` or `<!--` in upstream strings
 * can never prematurely terminate the script block or trigger XSS.
 */
export function safeJsonForHtmlScript(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

/**
 * Validates that an upstream Hugging Face repository ID strictly conforms to `owner/repo`
 * without path traversal (`..`), shell metacharacters, or URL control characters.
 */
export function isValidHfRepoId(repoId: string): boolean {
  if (!STRICT_HF_REPO_REGEX.test(repoId)) {
    return false;
  }
  if (repoId.includes("..")) {
    return false;
  }
  const [owner, repo] = repoId.split("/");
  if (!owner || !repo || owner.startsWith(".") || repo.startsWith(".")) {
    return false;
  }
  return true;
}

/**
 * Ensures outbound affiliate / external links strictly use HTTPS.
 */
export function assertHttpsUrl(url: string): string {
  const parsed = new URL(url);
  if (parsed.protocol !== "https:") {
    throw new Error(`Blocked non-HTTPS external URL: ${url}`);
  }
  return parsed.toString();
}
