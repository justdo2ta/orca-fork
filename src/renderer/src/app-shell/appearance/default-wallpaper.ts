import type { PluginThemeBackground } from '../../../../shared/plugins/artifacts/plugin-theme-background'
import defaultWallpaperUrl from '@/assets/default-wallpaper.jpeg'
import { activeWindowMaterial } from './window-material-runtime'

const DEFAULT_WALLPAPER_BACKGROUND: PluginThemeBackground = {
  url: defaultWallpaperUrl,
  size: 'cover',
  position: 'center'
}

/** 앱 테마의 배경이 없는 네이티브 창은 기본 배경화면을 쓴다. 창 재질(블러 등)을 고른 경우는 제외한다. */
export function resolveDefaultWallpaper(
  themeBackground: PluginThemeBackground | null | undefined,
  root: HTMLElement = document.documentElement
): PluginThemeBackground | null {
  if (themeBackground || !root.classList.contains('native-shell')) {
    return null
  }
  return activeWindowMaterial() === 'off' ? DEFAULT_WALLPAPER_BACKGROUND : null
}

/** main.css가 기본 배경화면일 때만 셸 표면을 살짝 비치게 한다. */
export function markDefaultWallpaper(
  active: boolean,
  root: HTMLElement = document.documentElement
): void {
  root.toggleAttribute('data-default-wallpaper', active)
}
