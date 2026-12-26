/** What `scripts/build-ghostty.ts` makes of files that are not TypeScript. */
declare module '*.wasm' {
  const base64: string
  export default base64
}

declare module '*.module.css' {
  const classes: Record<string, string>
  export default classes
}

declare module '*.css'
