declare module 'claude-code' {
  interface PluginState {
    'usage-status': {
      isMinimized: boolean
      spacing: 'spacious' | 'compact'
      lang: 'auto' | 'de' | 'en'
      isModelOpen: boolean
      isSettingsOpen: boolean
    }
  }
}
