import { useEffect } from 'react'

export const usePageTitle = (title: string): void => {
  useEffect(() => {
    document.title = title ? `${title} — DevVista` : 'DevVista — Developer Project Showcase'
  }, [title])
}
