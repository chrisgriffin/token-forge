/**
 * The one way an option names tokens. `font-size` and `font-size.**` both name
 * the token and everything below it, and `*` stands for one segment.
 *
 * @param {string[]} patterns
 * @returns {(id: string) => boolean}
 */
export function matcher(patterns) {
  const tests = patterns.map(pattern => {
    const body = pattern
      .replace(/[.+?^${}()|[\]\\]/g, "\\$&")
      .replace(/\*\*|\*/g, m => (m === "**" ? ".+" : "[^.]+"))
    return new RegExp(`^${body}(\\..+)?$`)
  })
  return id => tests.some(test => test.test(id))
}
