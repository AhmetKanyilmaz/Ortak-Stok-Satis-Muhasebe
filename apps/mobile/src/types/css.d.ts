// Ambient declarations for CSS imports used by Expo web/DOM components.
// Native builds strip these; the declarations exist so `tsc --noEmit` stays clean.

declare module '*.module.css' {
  const classes: { readonly [key: string]: string };
  export default classes;
}

declare module '*.css';
