const SHIPPED_AUDIO_GLOB: Record<string, string> =
  typeof window !== 'undefined'
    ? (import.meta.glob(['../../assets/sounds/**/*.mp3', '!../../assets/sounds/RAW/**'], {
        eager: true,
        query: '?url',
        import: 'default',
      }) as Record<string, string>)
    : {};

export function resolveShippedAudioUrl(assetFile: string): string | null {
  return SHIPPED_AUDIO_GLOB[`../../assets/sounds/${assetFile}`] ?? null;
}
