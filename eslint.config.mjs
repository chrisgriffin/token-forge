import base from "@chrisgriffinio/config/eslint"

export default [
  // Laid over a checkout at runtime by the build loop, never tracked here.
  { ignores: [".agents/", ".specify/", "coverage/"] },
  ...base,
]
