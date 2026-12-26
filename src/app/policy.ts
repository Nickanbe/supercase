/**
 * Does this Content-Security-Policy header let a worker make code and nothing else? Then it can't reach any network, its own site included.
 * A host may send several policies in one header. All of them count, so one that is strict enough will do.
 */
export function onlyMakesCode(header: string | null): boolean {
  return (header ?? "").split(",").some((policy) => {
    const rules = new Map<string, string>();
    for (const part of policy.toLowerCase().split(";")) {
      const [name, ...values] = part.trim().split(/\s+/);
      if (name && !rules.has(name)) rules.set(name, values.join(" ")); // browsers go by the first one too
    }
    // Anything this doesn't know, such as a place to send reports to, is a no.
    return rules.get("default-src") === "'none'" && [...rules].every(([name, value]) => value === "'none'" || (name === "script-src" && value === "'unsafe-eval'"));
  });
}
