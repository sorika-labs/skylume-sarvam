import { create } from 'zustand'

export type RouteType = 'chat'

interface RouterState {
  currentPath: string
  routeType: RouteType
  chatId: string | null
  navigate: (path: string, replace?: boolean) => void
}

const parsePath = (pathname: string): { routeType: RouteType; chatId: string | null } => {
  const clean = pathname.split('?')[0].split('#')[0]
  if (clean.startsWith('/c/')) {
    return { routeType: 'chat', chatId: clean.slice(3) || null }
  }
  if (clean.startsWith('/chat/')) {
    return { routeType: 'chat', chatId: clean.slice(6) || null }
  }
  return { routeType: 'chat', chatId: null }
}

const initialPath = window.location.pathname
const initialParsed = parsePath(initialPath)

export const useRouter = create<RouterState>((set) => ({
  currentPath: initialPath,
  routeType: initialParsed.routeType,
  chatId: initialParsed.chatId,

  navigate: (path: string, replace = false) => {
    if (window.location.pathname !== path) {
      if (replace) {
        window.history.replaceState(null, '', path)
      } else {
        window.history.pushState(null, '', path)
      }
    }
    const parsed = parsePath(path)
    set({
      currentPath: path,
      routeType: parsed.routeType,
      chatId: parsed.chatId,
    })
  },
}))

window.addEventListener('popstate', () => {
  const path = window.location.pathname
  const parsed = parsePath(path)
  useRouter.setState({
    currentPath: path,
    routeType: parsed.routeType,
    chatId: parsed.chatId,
  })
})

export const navigateTo = (path: string, replace = false) => {
  useRouter.getState().navigate(path, replace)
}

export const navigateToChat = (id: string) => {
  navigateTo(`/c/${id}`)
}

export const navigateToNewChat = () => {
  navigateTo('/')
}
