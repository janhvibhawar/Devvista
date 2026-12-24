import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import {
  clearStoredToken,
  getStoredToken,
  setStoredToken,
  setUnauthorizedHandler,
} from '../api/client.ts'
import {
  fetchCurrentUser,
  loginUser,
  registerUser,
} from '../api/endpoints.ts'
import type { AuthUser } from '../types/api.ts'
import { AuthContext, type AuthContextValue } from './useAuth.ts'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(() => getStoredToken())
  const [user, setUser] = useState<AuthUser | null>(null)
  const [isLoading, setIsLoading] = useState<boolean>(() =>
    Boolean(getStoredToken())
  )

  const logout = useCallback(() => {
    clearStoredToken()
    setToken(null)
    setUser(null)
  }, [])

  const refreshUser = useCallback(async () => {
    const activeToken = getStoredToken()
    if (!activeToken) {
      setUser(null)
      setToken(null)
      return
    }
    const res = await fetchCurrentUser()
    setUser(res.user)
  }, [])

  useEffect(() => {
    setUnauthorizedHandler(() => {
      clearStoredToken()
      setToken(null)
      setUser(null)
    })
    return () => {
      setUnauthorizedHandler(null)
    }
  }, [])

  useEffect(() => {
    let active = true

    const bootstrap = async () => {
      const savedToken = getStoredToken()
      if (!savedToken) {
        if (active) setIsLoading(false)
        return
      }
      try {
        const res = await fetchCurrentUser()
        if (active) {
          setToken(savedToken)
          setUser(res.user)
        }
      } catch {
        clearStoredToken()
        if (active) {
          setToken(null)
          setUser(null)
        }
      } finally {
        if (active) setIsLoading(false)
      }
    }

    void bootstrap()
    return () => {
      active = false
    }
  }, [])

  const login = useCallback(async (email: string, password: string) => {
    const res = await loginUser({ email, password })
    setStoredToken(res.token)
    setToken(res.token)
    try {
      const profile = await fetchCurrentUser()
      setUser(profile.user)
    } catch {
      setUser(res.user)
    }
  }, [])

  const register = useCallback(
    async (name: string, email: string, password: string) => {
      await registerUser({ name, email, password })
      // Backend /register does not return a JWT; auto-login into /dashboard
      await login(email, password)
    },
    [login]
  )

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      token,
      isAuthenticated: Boolean(token && user),
      isLoading,
      login,
      register,
      logout,
      refreshUser,
    }),
    [user, token, isLoading, login, register, logout, refreshUser]
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
