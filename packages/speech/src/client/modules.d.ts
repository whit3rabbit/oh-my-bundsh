declare module '*.module.css' {
  const classes: Readonly<Record<string, string>>
  export default classes
}
/** `scripts/build-speech.ts` compiles `worker.ts` and puts the result here as text. */
declare module 'bundsh:worker' {
  const code: string
  export default code
}
