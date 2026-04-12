import { authClient } from "@/lib/auth-client"

export function useSession() {
  const { data: session, isPending, error } = authClient.useSession()

  return {
    session: session ?? null,
    user: session?.user ?? null,
    isLoading: isPending,
    error,
  }
}
