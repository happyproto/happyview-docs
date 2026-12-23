declare module 'virtual:starlight/pagefind-config' {
  export const pagefindUserConfig: Record<string, unknown>;
}

declare module 'virtual:starlight/project-context' {
  const project: { trailingSlash: 'always' | 'never' | 'ignore' };
  export default project;
}

declare module 'virtual:starlight/components/MobileMenuToggle' {
  const MobileMenuToggle: typeof import('@astrojs/starlight/components/MobileMenuToggle.astro').default;
  export default MobileMenuToggle;
}
